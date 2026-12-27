import { query, withTransaction } from '../db/pool.js';
import { loadEnv } from '../config/env.js';
import { randomToken, sha256 } from '../lib/security.js';
import { getSettingsRow } from '../services/compliance.js';
import { createPaymentLink, sendEmail, notifyOwnerTelegram } from '../services/channels.js';
import { calculateQuote, recordClosedWonForPricing } from '../services/pricing.js';

export function buildAgreementText({ companyName, clientCompany, clientEmail, country, currency, amount, dateIso }) {
  return [
    `SERVICE & WORKFLOW LICENSE AGREEMENT`,
    `Date: ${dateIso}`,
    `Provider: ${companyName}`,
    `Client: ${clientCompany} (${clientEmail || 'Authorized Representative'})`,
    `Jurisdiction / Market: ${country}`,
    ``,
    `1. SCOPE OF DELIVERY`,
    `Provider grants Client a perpetual, non-exclusive license to deploy the Real Estate Automation Workflow Suite (Lead Routing, CRM Sync, and Multilingual Follow-Up Templates) into Client's own accounts.`,
    ``,
    `2. ONE-TIME FEE & PAYMENT`,
    `Total agreed one-time license fee: ${currency} ${Number(amount).toLocaleString('en-US')}.`,
    `Access credentials and workflow package delivery are triggered automatically upon verified signature AND verified gateway payment settlement.`,
    ``,
    `3. COMPLIANCE & DATA RESPONSIBILITY`,
    `Client agrees to comply with applicable marketing and privacy regulations (including GDPR, CAN-SPAM, CASL, DPDP, and Meta opt-in rules) when operating the workflows.`,
    ``,
    `4. ELECTRONIC ACCEPTANCE`,
    `By clicking Accept below, Client records a timestamped, IP-audited electronic acceptance bound to the SHA-256 hash of this agreement.`
  ].join('\n');
}

export async function initiateAutonomousClosing({ lead, country = 'IN', currency, amount }) {
  const env = loadEnv();
  const settings = await getSettingsRow();
  const dryRun = settings.mode !== 'live';

  // Verify amount is still strictly >= configured floor
  const quote = await calculateQuote(country, 0);
  if (Number(amount) < Number(quote.floorPrice)) {
    throw new Error(`Closing blocked: ${currency} ${amount} is below hard floor ${quote.currency} ${quote.floorPrice}`);
  }

  const fx = quote.listPrice > 0 ? quote.inrEquivalent / quote.listPrice : 1;
  const amountInr = Math.round(Number(amount) * fx);
  const contractToken = randomToken(24);

  const { rows: dealRows } = await query(
    `INSERT INTO deals (lead_id, country, currency, amount, amount_inr, status, contract_token)
     VALUES ($1, $2, $3, $4, $5, 'terms_accepted', $6)
     RETURNING *`,
    [lead.id, country, currency, amount, amountInr, contractToken]
  );
  const deal = dealRows[0];

  const agreementText = buildAgreementText({
    companyName: settings.company_name,
    clientCompany: lead.company,
    clientEmail: lead.email,
    country,
    currency,
    amount,
    dateIso: new Date().toISOString().slice(0, 10)
  });
  const agreementHash = sha256(agreementText);

  await query(
    `INSERT INTO contracts (deal_id, token, agreement_text, agreement_sha256)
     VALUES ($1, $2, $3, $4)`,
    [deal.id, contractToken, agreementText, agreementHash]
  );

  const pay = await createPaymentLink({
    dealId: deal.id,
    amount,
    currency,
    customerName: lead.name || lead.company,
    customerEmail: lead.email,
    description: `Real Estate Automation Workflow Suite — ${lead.company}`,
    dryRun
  });

  await query(
    `UPDATE deals
     SET status = 'contract_sent', payment_provider = $2, payment_link_url = $3, payment_reference = $4
     WHERE id = $1`,
    [deal.id, pay.provider, pay.url, pay.reference]
  );
  await query(`UPDATE leads SET stage = 'contract_sent', updated_at = NOW() WHERE id = $1`, [lead.id]);

  const contractUrl = `${env.APP_BASE_URL}/contract/${contractToken}`;
  if (lead.email) {
    await sendEmail({
      to: lead.email,
      subject: `Service Agreement & Payment Link — ${lead.company}`,
      text: `Hi ${lead.name || lead.company},\n\nHere are your two quick steps to activate your Real Estate Automation Suite (${currency} ${amount}):\n\n1. Review & e-sign agreement: ${contractUrl}\n2. Complete secure payment: ${pay.url}\n\nAs soon as both signature and verified payment clear, your onboarding package unlocks automatically.\n\nBest,\n${settings.sender_name}`,
      fromName: settings.sender_name,
      fromEmail: settings.sender_email,
      dryRun
    });
  }

  return { ...deal, contractUrl, paymentLinkUrl: pay.url };
}

export async function finalizeDealIfReady(dealId) {
  const settings = await getSettingsRow();
  const dryRun = settings.mode !== 'live';

  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT d.*, l.company, l.name AS lead_name, l.email AS lead_email
       FROM deals d
       JOIN leads l ON l.id = d.lead_id
       WHERE d.id = $1 FOR UPDATE`,
      [dealId]
    );
    const deal = rows[0];
    if (!deal) return null;

    // Hard gate: BOTH verified signature AND verified gateway payment required
    if (!deal.signed_at || !deal.paid_at) {
      return { deal, transitioned: false };
    }
    if (deal.status === 'closed_won' || deal.status === 'onboarded') {
      return { deal, transitioned: false };
    }

    await client.query(
      `UPDATE deals SET status = 'closed_won', closed_at = NOW() WHERE id = $1`,
      [dealId]
    );
    await client.query(
      `UPDATE leads SET stage = 'closed_won', updated_at = NOW() WHERE id = $1`,
      [deal.lead_id]
    );
    return { deal, transitioned: true };
  });

  if (!result || !result.transitioned) return result;

  // Increment client milestone for monotonic price escalation
  const escalation = await recordClosedWonForPricing();

  // Trigger autonomous onboarding delivery immediately
  const deliveryUrl = settings.onboarding_delivery_url || `${loadEnv().APP_BASE_URL}/onboarding-ready`;
  if (result.deal.lead_email) {
    await sendEmail({
      to: result.deal.lead_email,
      subject: `Welcome! Your Real Estate Automation Suite is Ready — ${result.deal.company}`,
      text: `Hi ${result.deal.lead_name || result.deal.company},\n\nYour agreement and payment are verified! Your workflow template suite is now unlocked:\n\nDownload & Setup Pack: ${deliveryUrl}\n${settings.calendar_url ? `Optional Kickoff Call: ${settings.calendar_url}\n` : ''}\nWelcome aboard!\n${settings.sender_name}`,
      fromName: settings.sender_name,
      fromEmail: settings.sender_email,
      dryRun
    });
  }

  await query(`UPDATE deals SET status = 'onboarded', onboarded_at = NOW() WHERE id = $1`, [dealId]);
  await query(`UPDATE leads SET stage = 'onboarded', updated_at = NOW() WHERE id = $1`, [result.deal.lead_id]);
  await notifyOwnerTelegram(
    `CLOSED-WON & ONBOARDED: ${result.deal.company} (${result.deal.currency} ${result.deal.amount} / ₹${result.deal.amount_inr}).${escalation.escalated ? ` Price auto-escalated to ₹${escalation.newBaseInr}!` : ''}`
  );

  return { dealId, transitioned: true, onboarded: true, escalation };
}

export async function recordContractAcceptance({ token, signerName, signerEmail, ip, userAgent }) {
  const { rows } = await query(`SELECT * FROM contracts WHERE token = $1`, [token]);
  const contract = rows[0];
  if (!contract) {
    const err = new Error('Contract not found');
    err.status = 404;
    throw err;
  }
  if (!contract.signed_at) {
    await query(
      `UPDATE contracts
       SET signer_name = $2, signer_email = $3, signer_ip = $4, signer_ua = $5, signed_at = NOW()
       WHERE id = $1`,
      [contract.id, signerName, signerEmail, ip, userAgent]
    );
    await query(`UPDATE deals SET signed_at = NOW() WHERE id = $1`, [contract.deal_id]);
  }
  const finalized = await finalizeDealIfReady(contract.deal_id);
  return { dealId: contract.deal_id, sha256: contract.agreement_sha256, finalized };
}

export async function recordVerifiedPayment({ dealId, provider, externalId, currency, amount, verifiedVia, rawPayload }) {
  await query(
    `INSERT INTO payments (deal_id, provider, external_id, currency, amount, verified_via, raw_payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
     ON CONFLICT (external_id) DO NOTHING`,
    [dealId, provider, externalId, currency, amount, verifiedVia, JSON.stringify(rawPayload || {})]
  );
  await query(
    `UPDATE deals SET paid_at = COALESCE(paid_at, NOW()), payment_provider = $2 WHERE id = $1`,
    [dealId, provider]
  );
  return finalizeDealIfReady(dealId);
}

export async function closingAgent() {
  // Check any deals that have both signed_at & paid_at not yet finalized
  const { rows } = await query(
    `SELECT id FROM deals WHERE signed_at IS NOT NULL AND paid_at IS NOT NULL AND status IN ('terms_accepted', 'contract_sent')`
  );
  let finalized = 0;
  for (const row of rows) {
    const r = await finalizeDealIfReady(row.id);
    if (r?.transitioned) finalized += 1;
  }
  return {
    summary: `Checked pending closes; finalized and onboarded ${finalized} verified deals.`,
    output: { checked: rows.length, finalized }
  };
}
