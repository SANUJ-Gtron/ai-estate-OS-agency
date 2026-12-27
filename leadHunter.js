import dns from 'node:dns/promises';
import { query } from '../db/pool.js';
import { assertSafePublicUrl, sanitizeText } from '../lib/security.js';
import { isOptedOut } from '../services/compliance.js';

const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];

const COUNTRY_DEFAULT_LANG = {
  IN: 'en', US: 'en', GB: 'en', AU: 'en', CA: 'en', SG: 'en', NZ: 'en', ZA: 'en', IE: 'en', PH: 'en', MY: 'en',
  AE: 'en', SA: 'ar', DE: 'de', CH: 'de', FR: 'fr', ES: 'es', MX: 'es', BR: 'pt', NL: 'en'
};

export async function checkEmailMx(emailOrDomain) {
  const domain = String(emailOrDomain || '').includes('@')
    ? String(emailOrDomain).split('@')[1]
    : String(emailOrDomain || '').replace(/^https?:\/\//, '').split('/')[0];
  if (!domain || !domain.includes('.')) return false;
  try {
    const mx = await dns.resolveMx(domain);
    return Array.isArray(mx) && mx.length > 0;
  } catch {
    return false;
  }
}

export async function inspectWebsite(websiteUrl) {
  if (!websiteUrl) {
    return { reachable: false, techStack: [], techGaps: ['no_website'], extractedEmail: '', sizeSignal: 'small', bonus: 20 };
  }
  try {
    const safeUrl = await assertSafePublicUrl(websiteUrl);
    const res = await fetch(safeUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'User-Agent': 'RealEstateAcquisitionOS/4.0 (+public-audit)' },
      signal: AbortSignal.timeout(7000)
    });
    const rawHtml = (await res.text()).slice(0, 120000);
    const html = rawHtml.toLowerCase();

    const techStack = [];
    const techGaps = [];

    if (/hubspot|salesforce|zoho|pipedrive|followupboss|kvcore|chime|bitrix24/i.test(html)) techStack.push('crm');
    else techGaps.push('no_crm');

    if (/intercom|tawk\.to|tidio|drift|crisp|livechat|zendesk|freshchat/i.test(html)) techStack.push('live_chat');
    else techGaps.push('no_chat');

    if (/wa\.me|api\.whatsapp\.com|whatsapp/i.test(html)) techStack.push('whatsapp_widget');
    else techGaps.push('no_whatsapp');

    if (/calendly|cal\.com|acuity|schedule a viewing|book a call/i.test(html)) techStack.push('booking');
    else techGaps.push('no_booking');

    if (/wp-content|wordpress/i.test(html)) techStack.push('wordpress');
    if (/shopify|webflow|wix\.com|squarespace|next\/static/i.test(html)) techStack.push('modern_web');

    // Public email extraction (ignore image/asset matches)
    const emailMatch = rawHtml.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
    const extractedEmail = emailMatch.find((e) => !/\.(png|jpg|jpeg|svg|webp|gif|css|js)$/i.test(e) && !/example\.com|wixpress|sentry/i.test(e)) || '';

    // Estimated size signal from listing/office keywords
    const listingHits = (html.match(/listing|property|villa|apartment|penthouse|commercial|broker|agent/g) || []).length;
    const sizeSignal = listingHits >= 25 ? 'large' : listingHits >= 8 ? 'mid' : 'small';

    return {
      reachable: res.ok,
      techStack,
      techGaps,
      extractedEmail: extractedEmail.toLowerCase(),
      sizeSignal,
      bonus: Math.min(35, techGaps.length * 9)
    };
  } catch {
    return { reachable: false, techStack: [], techGaps: ['website_unreachable'], extractedEmail: '', sizeSignal: null, bonus: 10 };
  }
}

export function computeLeadScore({ email, phone, website, mxValid, techGaps = [], sizeSignal }) {
  let score = 25;
  if (email) score += 15;
  if (phone) score += 10;
  if (website) score += 5;
  if (mxValid) score += 10;
  score += Math.min(25, techGaps.length * 7);
  if (sizeSignal === 'large') score += 10;
  else if (sizeSignal === 'mid') score += 5;
  return Math.min(100, Math.max(0, score));
}

export async function discoverFromOsm({ city = 'Mumbai', country = 'IN', limit = 15 }) {
  const safeLimit = Math.min(Math.max(1, Number(limit) || 15), 50);
  const cleanCity = sanitizeText(city, 80).replace(/["\\]/g, '');
  const queryText = `
    [out:json][timeout:20];
    area["name"="${cleanCity}"]->.searchArea;
    (
      node["office"="estate_agent"](area.searchArea);
      way["office"="estate_agent"](area.searchArea);
    );
    out center ${safeLimit};
  `;

  let lastError = null;
  for (const endpoint of OVERPASS_MIRRORS) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'RealEstateAcquisitionOS/4.0 (free-discovery)'
        },
        body: `data=${encodeURIComponent(queryText)}`,
        signal: AbortSignal.timeout(18000)
      });
      if (!res.ok) {
        lastError = new Error(`${endpoint} returned HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      const elements = Array.isArray(data.elements) ? data.elements : [];
      return elements
        .filter((el) => el.tags && el.tags.name)
        .map((el) => ({
          company: sanitizeText(el.tags.name, 160),
          name: sanitizeText(el.tags['contact:person'] || '', 120),
          email: sanitizeText(el.tags['contact:email'] || el.tags.email || '', 180).toLowerCase(),
          phone: sanitizeText(el.tags['contact:phone'] || el.tags.phone || '', 60),
          website: sanitizeText(el.tags['contact:website'] || el.tags.website || '', 240),
          city: cleanCity,
          country: String(country || 'IN').toUpperCase().slice(0, 2),
          source: 'osm_overpass'
        }));
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(`OpenStreetMap discovery failed across mirrors: ${lastError?.message || 'network unavailable'}`);
}

export async function leadHunterAgent({ params = {} }) {
  const country = String(params.country || 'IN').toUpperCase().slice(0, 2);
  const city = sanitizeText(params.city || (country === 'IN' ? 'Mumbai' : country === 'AE' ? 'Dubai' : country === 'GB' ? 'London' : 'Austin'), 80);
  const limit = Math.min(50, Math.max(1, Number(params.limit) || 15));
  const minScore = Math.min(100, Math.max(0, Number(params.minScore) || 0));
  const requireEmail = Boolean(params.requireEmail);
  const techFilter = params.techFilter || 'any'; // 'any' | 'no_crm' | 'no_chat'
  const enrich = params.enrich !== false;

  const discovered = await discoverFromOsm({ city, country, limit });
  let inserted = 0;
  let duplicates = 0;
  let filteredOut = 0;
  let enrichedCount = 0;

  for (const item of discovered) {
    let email = item.email;
    let techStack = [];
    let techGaps = [];
    let sizeSignal = null;
    let mxValid = null;

    if (enrich && item.website) {
      const audit = await inspectWebsite(item.website);
      techStack = audit.techStack;
      techGaps = audit.techGaps;
      sizeSignal = audit.sizeSignal;
      if (!email && audit.extractedEmail) email = audit.extractedEmail;
      enrichedCount += 1;
    } else if (!item.website) {
      techGaps = ['no_website'];
    }

    if (email) {
      mxValid = await checkEmailMx(email);
    }

    if (requireEmail && !email) {
      filteredOut += 1;
      continue;
    }
    if (techFilter === 'no_crm' && techStack.includes('crm')) {
      filteredOut += 1;
      continue;
    }
    if (techFilter === 'no_chat' && techStack.includes('live_chat')) {
      filteredOut += 1;
      continue;
    }

    const score = computeLeadScore({ email, phone: item.phone, website: item.website, mxValid, techGaps, sizeSignal });
    if (score < minScore) {
      filteredOut += 1;
      continue;
    }

    const optedOut = await isOptedOut({ email, phone: item.phone });
    const stage = optedOut ? 'opted_out' : enrich ? 'enriched' : 'discovered';
    const dedupeKey = `${country}:${city.toLowerCase()}:${item.company.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
    const language = COUNTRY_DEFAULT_LANG[country] || 'en';

    const { rowCount } = await query(
      `INSERT INTO leads (company, name, email, phone, website, country, city, source, score, stage, tech_stack, tech_gaps, size_signal, language, mx_valid, dedupe_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       ON CONFLICT (dedupe_key) DO NOTHING`,
      [item.company, item.name, email, item.phone, item.website, country, city, item.source, score, stage, techStack, techGaps, sizeSignal, language, mxValid, dedupeKey]
    );
    if (rowCount > 0) inserted += 1;
    else duplicates += 1;
  }

  return {
    summary: `Scanned ${discovered.length} agencies in ${city}, ${country}: ${inserted} added, ${duplicates} duplicates, ${filteredOut} filtered.`,
    output: { country, city, scanned: discovered.length, inserted, duplicates, filteredOut, enrichedCount }
  };
}
