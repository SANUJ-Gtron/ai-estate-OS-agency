import { query } from '../db/pool.js';
import { loadEnv } from '../config/env.js';

const SPAM_TRIGGERS = [
  { re: /\bfree money\b|\b100% guaranteed\b|\bact now\b|\blimited time only\b|\burgent response\b/i, weight: 20, label: 'High-pressure spam phrase' },
  { re: /\bclick here\b|\bbuy now\b|\bno obligation\b|\brisk[- ]free\b/i, weight: 15, label: 'Promotional trigger words' },
  { re: /!{2,}|\${2,}/, weight: 15, label: 'Excessive punctuation/symbols' },
  { re: /[A-Z]{6,}/, weight: 12, label: 'ALL CAPS words in copy' },
  { re: /https?:\/\/\S+.*https?:\/\/\S+.*https?:\/\/\S+/s, weight: 18, label: 'Too many links (3+ URLs)' },
  { re: /\bbit\.ly\b|\btinyurl\b|\bgoo\.gl\b/i, weight: 25, label: 'URL shortener detected' }
];

export function scoreSpam({ subject = '', body = '' }) {
  const combined = `${subject}\n${body}`;
  let score = 0;
  const issues = [];

  for (const rule of SPAM_TRIGGERS) {
    if (rule.re.test(combined)) {
      score += rule.weight;
      issues.push(rule.label);
    }
  }
  if (subject.length > 90) {
    score += 10;
    issues.push('Subject line longer than 90 characters');
  }
  if (body.length > 2200) {
    score += 10;
    issues.push('Email body too long for cold outreach');
  }
  if (!/unsubscribe|opt[- ]?out|stop/i.test(body)) {
    // Informational note; footer appends unsubscribe automatically on send
    issues.push('Ensure opt-out footer is appended (handled automatically on send)');
  }

  const clamped = Math.min(100, score);
  const verdict = clamped >= 60 ? 'blocked' : clamped >= 30 ? 'risky' : 'good';
  return { score: clamped, verdict, issues };
}

export async function getSettingsRow() {
  const { rows } = await query(`SELECT * FROM settings WHERE id = 1`);
  return rows[0];
}

export function formatSettings(row) {
  return {
    mode: row.mode,
    liveSince: row.live_since,
    companyName: row.company_name,
    senderName: row.sender_name,
    senderEmail: row.sender_email,
    physicalAddress: row.physical_address,
    warmupStart: Number(row.warmup_start),
    warmupIncrement: Number(row.warmup_increment),
    warmupMaxCap: Number(row.warmup_max_cap),
    minLeadScore: Number(row.min_lead_score),
    blockedCountries: row.blocked_countries || [],
    consentRequiredCountries: row.consent_required_countries || ['CA'],
    aiDisclosure: Boolean(row.ai_disclosure),
    autoReply: Boolean(row.auto_reply),
    onboardingDeliveryUrl: row.onboarding_delivery_url || '',
    calendarUrl: row.calendar_url || ''
  };
}

export async function getWarmupStatus(settingsRow = null) {
  const s = settingsRow || await getSettingsRow();
  const startDate = s.live_since ? new Date(s.live_since) : new Date();
  const day = Math.max(1, Math.floor((Date.now() - startDate.getTime()) / 86400000) + 1);
  // Warm-up ramp: days 1-7 hold at warmup_start (10/day), then +warmup_increment/day up to warmup_max_cap (50/day)
  const rampDays = Math.max(0, day - 7);
  const capToday = Math.min(
    Number(s.warmup_max_cap),
    Number(s.warmup_start) + rampDays * Number(s.warmup_increment)
  );
  const { rows } = await query(
    `SELECT COUNT(*)::int AS cnt
     FROM outreach_messages
     WHERE channel = 'email'
       AND status IN ('sent', 'simulated')
       AND created_at >= CURRENT_DATE`
  );
  return {
    day,
    capToday,
    sentToday: rows[0]?.cnt || 0,
    maxCap: Number(s.warmup_max_cap)
  };
}

export async function isOptedOut({ email = '', phone = '' }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').replace(/[^\d+]/g, '');
  if (!cleanEmail && !cleanPhone) return false;
  const { rows } = await query(
    `SELECT id FROM opt_outs
     WHERE ($1 <> '' AND LOWER(email) = $1)
        OR ($2 <> '' AND phone = $2)
     LIMIT 1`,
    [cleanEmail, cleanPhone]
  );
  return rows.length > 0;
}

export async function addOptOut({ email = '', phone = '', reason = 'user_request', source = 'manual' }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').replace(/[^\d+]/g, '');
  if (!cleanEmail && !cleanPhone) {
    const err = new Error('Either email or phone is required');
    err.status = 400;
    throw err;
  }
  const { rows } = await query(
    `INSERT INTO opt_outs (email, phone, reason, source)
     VALUES ($1, $2, $3, $4)
     RETURNING id, email, phone, reason, source, created_at`,
    [cleanEmail, cleanPhone, reason, source]
  );
  // Also transition matching leads to opted_out
  await query(
    `UPDATE leads SET stage = 'opted_out', updated_at = NOW()
     WHERE ($1 <> '' AND LOWER(email) = $1)
        OR ($2 <> '' AND REGEXP_REPLACE(phone, '[^0-9+]', '', 'g') = $2)`,
    [cleanEmail, cleanPhone]
  );
  return {
    id: rows[0].id,
    email: rows[0].email,
    phone: rows[0].phone,
    reason: rows[0].reason,
    source: rows[0].source,
    createdAt: rows[0].created_at
  };
}

export function canOutreachLead(lead, settingsRow, channel = 'email') {
  const country = String(lead.country || '').toUpperCase();
  if (lead.stage === 'opted_out') {
    return { allowed: false, reason: 'Lead has opted out' };
  }
  if ((settingsRow.blocked_countries || []).includes(country)) {
    return { allowed: false, reason: `Country ${country} is on blocked list` };
  }
  if (channel === 'whatsapp' && !lead.consent_whatsapp) {
    return { allowed: false, reason: 'Meta WhatsApp policy requires explicit recipient opt-in before business-initiated messaging' };
  }
  if (channel === 'email' && (settingsRow.consent_required_countries || []).includes(country)) {
    return { allowed: false, reason: `Country ${country} requires prior express consent (e.g. CASL) before cold email` };
  }
  return { allowed: true, reason: 'ok' };
}

export async function evaluateLaunchChecklist() {
  const env = loadEnv();
  const s = await getSettingsRow();
  const { rows: userRows } = await query(`SELECT COUNT(*)::int AS cnt FROM users`);
  const { rows: budgetRows } = await query(`SELECT COALESCE(SUM(amount_inr), 0)::int AS total FROM budget_ledger`);
  const spentInr = Number(budgetRows[0]?.total || 0);

  const hasPaymentWebhook = Boolean(
    env.RAZORPAY_WEBHOOK_SECRET || env.STRIPE_WEBHOOK_SECRET || env.PAYPAL_WEBHOOK_ID
  );
  const hasSmtp = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
  const hasLlm = Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY || env.OPENROUTER_API_KEY);
  const hasStrongCron = Boolean(env.CRON_SECRET && !env.CRON_SECRET.startsWith('dev-only-'));

  const items = [
    {
      key: 'owner_account',
      label: 'Owner account created',
      ok: (userRows[0]?.cnt || 0) > 0,
      detail: 'At least one authenticated owner account exists.',
      required: true
    },
    {
      key: 'sender_identity',
      label: 'Sender email & physical address set (CAN-SPAM / GDPR)',
      ok: Boolean(s.sender_email && s.sender_email.includes('@') && s.physical_address && s.physical_address.trim().length >= 10),
      detail: s.physical_address ? 'Sender identity and physical mailing address configured.' : 'Add sender email and physical business address in Settings.',
      required: true
    },
    {
      key: 'smtp_configured',
      label: 'Outbound SMTP mailbox configured (own domain)',
      ok: hasSmtp,
      detail: hasSmtp ? `SMTP ready via ${env.SMTP_HOST}. Ensure SPF, DKIM, and DMARC DNS records are published.` : 'Set SMTP_HOST, SMTP_USER, SMTP_PASS in environment variables.',
      required: true
    },
    {
      key: 'payment_webhook',
      label: 'Payment gateway webhook secret configured',
      ok: hasPaymentWebhook,
      detail: hasPaymentWebhook ? 'HMAC-verified payment webhook active.' : 'Configure RAZORPAY_WEBHOOK_SECRET (or Stripe/PayPal) so deals auto-close only on verified payment.',
      required: true
    },
    {
      key: 'cron_secret',
      label: 'Production CRON_SECRET configured',
      ok: hasStrongCron || env.NODE_ENV !== 'production',
      detail: hasStrongCron ? 'Custom CRON_SECRET set for GitHub Actions.' : 'Set a random 32+ char CRON_SECRET before production launch.',
      required: true
    },
    {
      key: 'budget_cap',
      label: `Setup spend within ₹${env.BUDGET_CAP_INR} hard cap`,
      ok: spentInr <= env.BUDGET_CAP_INR,
      detail: `Logged ₹${spentInr} of ₹${env.BUDGET_CAP_INR} cap.`,
      required: true
    },
    {
      key: 'llm_provider',
      label: 'Free-tier LLM API key configured (optional)',
      ok: hasLlm,
      detail: hasLlm ? 'Live LLM active with Postgres response cache.' : 'Optional: add GEMINI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY (otherwise built-in multilingual templates run).',
      required: false
    },
    {
      key: 'imap_configured',
      label: 'Inbound IMAP reply reader configured (optional)',
      ok: Boolean(env.IMAP_HOST && env.IMAP_USER && env.IMAP_PASS),
      detail: env.IMAP_HOST ? `Polling replies from ${env.IMAP_HOST}.` : 'Optional: add IMAP_* env vars so email replies trigger autonomous negotiation.',
      required: false
    }
  ];

  const failing = items.filter((i) => i.required && !i.ok);
  return {
    ready: failing.length === 0,
    failing: failing.map((i) => i.label),
    items
  };
}
