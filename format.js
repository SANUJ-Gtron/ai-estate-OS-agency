export function formatInr(amount) {
  const n = Number(amount || 0);
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n)}`;
}

export function formatMoney(amount, currency = 'INR') {
  const cur = String(currency || 'INR').toUpperCase();
  if (cur === 'INR') return formatInr(amount);
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(Number(amount || 0));
  } catch {
    return `${cur} ${Number(amount || 0).toLocaleString('en-US')}`;
  }
}

export function relativeTime(iso) {
  if (!iso) return 'Never';
  const diffSec = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function absoluteTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString();
}

export function exportLeadsCsv(leads) {
  const sanitizeCell = (v) => {
    const s = String(v ?? '').replace(/\r?\n/g, ' ');
    // Neutralize CSV formula injection (= + - @ \t \r)
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const headers = ['Company', 'Contact', 'Email', 'Phone', 'Website', 'Country', 'City', 'Score', 'Stage', 'Tech Gaps'];
  const lines = [headers.join(',')];
  for (const l of leads) {
    lines.push([
      l.company, l.name, l.email, l.phone, l.website, l.country, l.city, l.score, l.stage, (l.techGaps || []).join(';')
    ].map(sanitizeCell).join(','));
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `realestate-leads-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export const COUNTRY_LIST = [
  { code: 'IN', name: 'India', defaultCity: 'Mumbai' },
  { code: 'AE', name: 'United Arab Emirates', defaultCity: 'Dubai' },
  { code: 'US', name: 'United States', defaultCity: 'Austin' },
  { code: 'GB', name: 'United Kingdom', defaultCity: 'London' },
  { code: 'AU', name: 'Australia', defaultCity: 'Sydney' },
  { code: 'CA', name: 'Canada', defaultCity: 'Toronto' },
  { code: 'DE', name: 'Germany', defaultCity: 'Berlin' },
  { code: 'FR', name: 'France', defaultCity: 'Paris' },
  { code: 'ES', name: 'Spain', defaultCity: 'Madrid' },
  { code: 'SG', name: 'Singapore', defaultCity: 'Singapore' },
  { code: 'SA', name: 'Saudi Arabia', defaultCity: 'Riyadh' },
  { code: 'NL', name: 'Netherlands', defaultCity: 'Amsterdam' },
  { code: 'CH', name: 'Switzerland', defaultCity: 'Zurich' },
  { code: 'NZ', name: 'New Zealand', defaultCity: 'Auckland' },
  { code: 'IE', name: 'Ireland', defaultCity: 'Dublin' },
  { code: 'MX', name: 'Mexico', defaultCity: 'Mexico City' },
  { code: 'BR', name: 'Brazil', defaultCity: 'Sao Paulo' },
  { code: 'ZA', name: 'South Africa', defaultCity: 'Cape Town' },
  { code: 'MY', name: 'Malaysia', defaultCity: 'Kuala Lumpur' },
  { code: 'PH', name: 'Philippines', defaultCity: 'Manila' }
];
