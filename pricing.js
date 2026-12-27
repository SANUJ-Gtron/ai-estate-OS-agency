import { query, withTransaction } from '../db/pool.js';

function roundNice(value, currency) {
  if (currency === 'INR') {
    return Math.ceil(value / 500) * 500;
  }
  if (value >= 1000) return Math.ceil(value / 50) * 50;
  return Math.ceil(value / 10) * 10;
}

export function computeCountryPrices(currentBaseInr, countryRow, maxDiscountPct) {
  // Clamp multiplier >= 1.0 so NO market can ever drop below India baseline INR equivalent
  const multiplier = Math.max(1.0, Number(countryRow.multiplier || 1.0));
  const fx = Number(countryRow.fx_inr_per_unit || 1.0);
  const targetInr = Math.max(currentBaseInr, currentBaseInr * multiplier);
  const rawLocal = targetInr / fx;
  const listPrice = roundNice(rawLocal, countryRow.currency);
  const inrEquivalent = Math.round(listPrice * fx);
  const floorRaw = listPrice * (1 - Number(maxDiscountPct) / 100);
  const floorPrice = countryRow.currency === 'INR'
    ? Math.ceil(floorRaw / 100) * 100
    : Math.ceil(floorRaw);

  return {
    code: countryRow.code,
    name: countryRow.name,
    currency: countryRow.currency,
    multiplier,
    fxInrPerUnit: fx,
    listPrice,
    floorPrice,
    inrEquivalent
  };
}

export async function getPricingState() {
  const [{ rows: cfgRows }, { rows: countryRows }, { rows: histRows }] = await Promise.all([
    query(`SELECT * FROM pricing_config WHERE id = 1`),
    query(`SELECT * FROM country_pricing ORDER BY CASE WHEN code = 'IN' THEN 0 ELSE 1 END, name ASC`),
    query(`SELECT id, old_base_inr, new_base_inr, reason, created_at FROM price_history ORDER BY created_at DESC LIMIT 30`)
  ]);

  const c = cfgRows[0];
  const nextEsc = new Date(new Date(c.last_escalated_at).getTime() + Number(c.escalate_every_days) * 86400000);
  const currentBaseInr = Number(c.current_base_inr);
  const maxDiscountPct = Number(c.max_discount_pct);

  return {
    config: {
      baseInr: Number(c.base_inr),
      currentBaseInr,
      maxDiscountPct,
      escalationPct: Number(c.escalation_pct),
      escalateEveryDays: Number(c.escalate_every_days),
      escalateEveryClients: Number(c.escalate_every_clients),
      lastEscalatedAt: c.last_escalated_at,
      closedSinceEscalation: Number(c.closed_since_escalation),
      nextEscalationAt: nextEsc.toISOString()
    },
    countries: countryRows.map((row) => computeCountryPrices(currentBaseInr, row, maxDiscountPct)),
    history: histRows.map((h) => ({
      id: h.id,
      oldBaseInr: Number(h.old_base_inr),
      newBaseInr: Number(h.new_base_inr),
      reason: h.reason,
      createdAt: h.created_at
    }))
  };
}

export async function updatePricingConfig(patch) {
  const { rows } = await query(`SELECT * FROM pricing_config WHERE id = 1`);
  const cur = rows[0];

  const nextBaseInr = patch.baseInr != null ? Math.round(Number(patch.baseInr)) : Number(cur.current_base_inr);
  if (nextBaseInr < 1000) {
    const err = new Error('Base price must be at least ₹1,000');
    err.status = 400;
    throw err;
  }

  // Monotonic guard: prevent accidental price decreases unless explicitly confirmed
  if (nextBaseInr < Number(cur.current_base_inr) && !patch.confirmDecrease) {
    const err = new Error(
      `Base price cannot automatically decrease from ₹${cur.current_base_inr} to ₹${nextBaseInr}. Pass confirmDecrease: true to manually override.`
    );
    err.status = 409;
    throw err;
  }

  const maxDiscountPct = patch.maxDiscountPct != null ? Number(patch.maxDiscountPct) : Number(cur.max_discount_pct);
  if (maxDiscountPct < 0 || maxDiscountPct > 30) {
    const err = new Error('maxDiscountPct must be between 0 and 30');
    err.status = 400;
    throw err;
  }
  const escalationPct = patch.escalationPct != null ? Number(patch.escalationPct) : Number(cur.escalation_pct);
  if (escalationPct <= 0 || escalationPct > 100) {
    const err = new Error('escalationPct must be between 1 and 100');
    err.status = 400;
    throw err;
  }
  const escalateEveryDays = patch.escalateEveryDays != null ? Math.round(Number(patch.escalateEveryDays)) : Number(cur.escalate_every_days);
  const escalateEveryClients = patch.escalateEveryClients != null ? Math.round(Number(patch.escalate_every_clients)) : Number(cur.escalate_every_clients);

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE pricing_config
       SET base_inr = $1,
           current_base_inr = $2,
           max_discount_pct = $3,
           escalation_pct = $4,
           escalate_every_days = $5,
           escalate_every_clients = $6,
           updated_at = NOW()
       WHERE id = 1`,
      [
        patch.baseInr != null ? nextBaseInr : Number(cur.base_inr),
        nextBaseInr,
        maxDiscountPct,
        escalationPct,
        Math.max(1, escalateEveryDays),
        Math.max(1, escalateEveryClients)
      ]
    );
    if (nextBaseInr !== Number(cur.current_base_inr)) {
      await client.query(
        `INSERT INTO price_history (old_base_inr, new_base_inr, reason) VALUES ($1, $2, $3)`,
        [Number(cur.current_base_inr), nextBaseInr, nextBaseInr > Number(cur.current_base_inr) ? 'manual_increase' : 'manual_confirmed_override']
      );
    }
  });

  return getPricingState();
}

export async function updateCountryPricing(code, { multiplier, fxInrPerUnit }) {
  const iso = String(code || '').toUpperCase().trim();
  const { rows } = await query(`SELECT * FROM country_pricing WHERE code = $1`, [iso]);
  if (!rows[0]) {
    const err = new Error(`Unknown country code: ${iso}`);
    err.status = 404;
    throw err;
  }
  const safeMultiplier = multiplier != null ? Math.max(1.0, Number(multiplier)) : Number(rows[0].multiplier);
  const safeFx = fxInrPerUnit != null ? Math.max(0.01, Number(fxInrPerUnit)) : Number(rows[0].fx_inr_per_unit);

  await query(
    `UPDATE country_pricing SET multiplier = $1, fx_inr_per_unit = $2, updated_at = NOW() WHERE code = $3`,
    [safeMultiplier, safeFx, iso]
  );
  return getPricingState();
}

export async function calculateQuote(countryCode, discountPct = 0) {
  const state = await getPricingState();
  const iso = String(countryCode || 'IN').toUpperCase().trim();
  const market = state.countries.find((c) => c.code === iso) || state.countries.find((c) => c.code === 'US') || state.countries[0];
  const reqDisc = Math.max(0, Number(discountPct || 0));
  const requestedPrice = Math.round(market.listPrice * (1 - reqDisc / 100));
  const allowed = reqDisc <= state.config.maxDiscountPct && requestedPrice >= market.floorPrice;

  return {
    country: market.code,
    currency: market.currency,
    listPrice: market.listPrice,
    floorPrice: market.floorPrice,
    requestedPrice,
    inrEquivalent: Math.round(requestedPrice * market.fxInrPerUnit),
    allowed,
    reason: allowed
      ? reqDisc === 0
        ? 'Standard scheduled market rate.'
        : `Approved within configured ${state.config.maxDiscountPct}% max discount cap.`
      : `Hard-refused: ${reqDisc.toFixed(1)}% discount (price ${market.currency} ${requestedPrice}) breaches the ${state.config.maxDiscountPct}% floor (${market.currency} ${market.floorPrice}). Escalate to human owner.`
  };
}

export async function evaluateAndEscalatePrice({ force = false } = {}) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(`SELECT * FROM pricing_config WHERE id = 1 FOR UPDATE`);
    const cur = rows[0];
    const now = Date.now();
    const daysElapsed = (now - new Date(cur.last_escalated_at).getTime()) / 86400000;
    const dueByTime = daysElapsed >= Number(cur.escalate_every_days);
    const dueByClients = Number(cur.closed_since_escalation) >= Number(cur.escalate_every_clients);

    if (!force && !dueByTime && !dueByClients) {
      return { escalated: false, oldBaseInr: Number(cur.current_base_inr), newBaseInr: Number(cur.current_base_inr), reason: 'not_due' };
    }

    const oldBase = Number(cur.current_base_inr);
    const pct = Number(cur.escalation_pct);
    // Strictly monotonic increase: always strictly greater than oldBase
    const rawNew = oldBase * (1 + pct / 100);
    const newBase = Math.max(oldBase + 500, Math.ceil(rawNew / 500) * 500);
    const reason = force
      ? `manual_escalation (+${pct}%)`
      : dueByClients
        ? `client_milestone (${cur.closed_since_escalation} closed-won deals, +${pct}%)`
        : `scheduled_calendar (${Math.floor(daysElapsed)} days elapsed, +${pct}%)`;

    await client.query(
      `UPDATE pricing_config
       SET current_base_inr = $1,
           last_escalated_at = NOW(),
           closed_since_escalation = 0,
           updated_at = NOW()
       WHERE id = 1`,
      [newBase]
    );
    await client.query(
      `INSERT INTO price_history (old_base_inr, new_base_inr, reason) VALUES ($1, $2, $3)`,
      [oldBase, newBase, reason]
    );
    return { escalated: true, oldBaseInr: oldBase, newBaseInr: newBase, reason };
  });
}

export async function recordClosedWonForPricing() {
  await query(`UPDATE pricing_config SET closed_since_escalation = closed_since_escalation + 1, updated_at = NOW() WHERE id = 1`);
  return evaluateAndEscalatePrice({ force: false });
}
