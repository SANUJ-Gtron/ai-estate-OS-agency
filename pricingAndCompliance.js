import { query } from '../db/pool.js';
import { evaluateAndEscalatePrice } from '../services/pricing.js';
import { getSettingsRow, getWarmupStatus, evaluateLaunchChecklist } from '../services/compliance.js';

export async function pricingAgent() {
  const res = await evaluateAndEscalatePrice({ force: false });
  return {
    summary: res.escalated
      ? `Escalated base price from ₹${res.oldBaseInr} to ₹${res.newBaseInr} (${res.reason}).`
      : `Price check complete: base remains ₹${res.oldBaseInr} (next milestone not yet reached).`,
    output: res
  };
}

export async function complianceAgent() {
  const settings = await getSettingsRow();
  const warmup = await getWarmupStatus(settings);
  const checklist = await evaluateLaunchChecklist();

  // Check failure / block rate over last 24h
  const { rows } = await query(
    `SELECT
       COUNT(*) FILTER (WHERE status IN ('sent', 'simulated'))::int AS sent_cnt,
       COUNT(*) FILTER (WHERE status = 'failed')::int AS fail_cnt,
       COUNT(*) FILTER (WHERE status = 'blocked')::int AS block_cnt
     FROM outreach_messages
     WHERE created_at >= NOW() - INTERVAL '24 hours'`
  );
  const stats = rows[0] || { sent_cnt: 0, fail_cnt: 0, block_cnt: 0 };
  const total = stats.sent_cnt + stats.fail_cnt;
  const failRate = total > 0 ? stats.fail_cnt / total : 0;

  let alertCreated = false;
  if (total >= 5 && failRate > 0.15) {
    await query(
      `INSERT INTO exceptions (type, severity, title, detail)
       VALUES ('deliverability', 'high', 'Elevated email send failure rate (>15%)', $1::jsonb)`,
      [JSON.stringify({ stats, failRate })]
    );
    alertCreated = true;
  }

  return {
    summary: `Compliance audit OK: warmup day ${warmup.day} (${warmup.sentToday}/${warmup.capToday}), checklist ${checklist.ready ? 'ready' : `${checklist.failing.length} items pending`}${alertCreated ? ', deliverability alert raised' : ''}.`,
    output: { warmup, checklistReady: checklist.ready, stats24h: stats, alertCreated }
  };
}
