import { query } from '../db/pool.js';
import { loadEnv } from '../config/env.js';

const RECOMMENDED_ITEMS = [
  { item: '.in Custom Domain (1 year)', estInr: 599, note: 'Dedicated outreach domain (Cloudflare / Porkbun / Namecheap) for SPF/DKIM/DMARC reputation.' },
  { item: 'Zoho Mail Lite (1–2 months)', estInr: 140, note: 'Approx. ₹69/user/mo with SMTP + IMAP access (Zoho Free has no SMTP).' },
  { item: 'Vercel Hobby + Supabase Free + GitHub Actions', estInr: 0, note: 'Frontend, serverless API, Postgres with RLS, and hourly cron at ₹0.' },
  { item: 'Gemini / Groq / OpenRouter Free Tier + OSM Overpass', estInr: 0, note: 'LLM inference with DB cache + free global real estate discovery.' },
  { item: 'Razorpay Payment Links + Built-in Click-to-Accept E-Sign', estInr: 0, note: '₹0 upfront; transaction fee only when a client pays.' }
];

export async function incrementUsage(metric, delta = 1) {
  await query(
    `INSERT INTO usage_counters (day, metric, count)
     VALUES (CURRENT_DATE, $1, $2)
     ON CONFLICT (day, metric)
     DO UPDATE SET count = usage_counters.count + EXCLUDED.count`,
    [metric, delta]
  );
}

export async function getTodayUsage() {
  const { rows } = await query(
    `SELECT metric, count FROM usage_counters WHERE day = CURRENT_DATE`
  );
  const map = Object.fromEntries(rows.map((r) => [r.metric, Number(r.count)]));
  return {
    llmCallsToday: map.llm_calls || 0,
    llmCacheHitsToday: map.llm_cache_hits || 0,
    emailsToday: map.emails_sent || 0
  };
}

export async function getBudgetSummary() {
  const env = loadEnv();
  const capInr = env.BUDGET_CAP_INR;
  const [{ rows: ledgerRows }, usage] = await Promise.all([
    query(`SELECT id, item, category, amount_inr, note, created_at FROM budget_ledger ORDER BY created_at DESC`),
    getTodayUsage()
  ]);

  const spentInr = ledgerRows.reduce((sum, r) => sum + Number(r.amount_inr || 0), 0);
  const remainingInr = Math.max(0, capInr - spentInr);

  return {
    capInr,
    spentInr,
    remainingInr,
    blocked: spentInr >= capInr,
    ledger: ledgerRows.map((r) => ({
      id: r.id,
      item: r.item,
      category: r.category,
      amountInr: Number(r.amount_inr),
      note: r.note,
      createdAt: r.created_at
    })),
    usage,
    recommended: RECOMMENDED_ITEMS
  };
}

export async function addBudgetExpense({ item, category = 'infrastructure', amountInr, note = '' }) {
  const env = loadEnv();
  const capInr = env.BUDGET_CAP_INR;
  const amount = Math.round(Number(amountInr));
  if (!Number.isFinite(amount) || amount < 0) {
    const err = new Error('amountInr must be a non-negative number');
    err.status = 400;
    throw err;
  }

  const { rows } = await query(`SELECT COALESCE(SUM(amount_inr), 0) AS total FROM budget_ledger`);
  const currentTotal = Number(rows[0].total);
  if (currentTotal + amount > capInr) {
    const err = new Error(
      `Budget Guard blocked expense: ₹${currentTotal} + ₹${amount} exceeds hard ₹${capInr} cap (₹${Math.max(0, capInr - currentTotal)} remaining).`
    );
    err.status = 409;
    throw err;
  }

  await query(
    `INSERT INTO budget_ledger (item, category, amount_inr, note) VALUES ($1, $2, $3, $4)`,
    [item, category, amount, note]
  );
  return getBudgetSummary();
}

export async function deleteBudgetExpense(id) {
  await query(`DELETE FROM budget_ledger WHERE id = $1`, [id]);
  return getBudgetSummary();
}
