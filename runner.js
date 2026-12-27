import { query } from '../db/pool.js';
import { writeAudit } from '../middleware/auth.js';
import { leadHunterAgent } from './leadHunter.js';
import { marketingAgent } from './marketing.js';
import { negotiationAgent } from './negotiation.js';
import { closingAgent } from './closing.js';
import { pricingAgent, complianceAgent } from './pricingAndCompliance.js';

export const AGENT_REGISTRY = {
  lead_hunter: leadHunterAgent,
  marketing: marketingAgent,
  negotiation: negotiationAgent,
  closing: closingAgent,
  pricing: pricingAgent,
  compliance: complianceAgent
};

export function formatRunRow(r) {
  return {
    id: r.id,
    agent: r.agent_key,
    status: r.status,
    trigger: r.trigger_type,
    summary: r.summary || '',
    input: r.input || {},
    output: r.output || {},
    error: r.error || '',
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    durationMs: Number(r.duration_ms || 0)
  };
}

export async function runAgent(agentKey, { trigger = 'manual', actor = 'system', ip = '', params = {} } = {}) {
  const impl = AGENT_REGISTRY[agentKey];
  if (!impl) {
    const err = new Error(`Unknown agent: ${agentKey}`);
    err.status = 404;
    throw err;
  }

  const { rows: stateRows } = await query(`SELECT * FROM agent_state WHERE agent_key = $1`, [agentKey]);
  const state = stateRows[0];
  if (!state) {
    const err = new Error(`Agent state missing for ${agentKey}`);
    err.status = 404;
    throw err;
  }

  const startedAt = Date.now();
  if (!state.enabled) {
    const { rows } = await query(
      `INSERT INTO agent_runs (agent_key, status, trigger_type, summary, input, output, finished_at, duration_ms)
       VALUES ($1, 'skipped', $2, $3, $4::jsonb, $5::jsonb, NOW(), 0)
       RETURNING *`,
      [agentKey, trigger, 'Agent is disabled', JSON.stringify(params || {}), JSON.stringify({ skipped: true })]
    );
    return formatRunRow(rows[0]);
  }

  const { rows: inserted } = await query(
    `INSERT INTO agent_runs (agent_key, status, trigger_type, input)
     VALUES ($1, 'running', $2, $3::jsonb)
     RETURNING *`,
    [agentKey, trigger, JSON.stringify(params || {})]
  );
  const runId = inserted[0].id;

  try {
    const result = await impl({ trigger, actor, params });
    const durationMs = Date.now() - startedAt;
    const summary = String(result?.summary || 'Completed');
    const output = result?.output || {};

    const { rows: updated } = await query(
      `UPDATE agent_runs
       SET status = 'success', summary = $1, output = $2::jsonb, finished_at = NOW(), duration_ms = $3
       WHERE id = $4
       RETURNING *`,
      [summary, JSON.stringify(output), durationMs, runId]
    );
    await query(
      `UPDATE agent_state SET last_run_at = NOW(), last_status = 'success', updated_at = NOW() WHERE agent_key = $1`,
      [agentKey]
    );
    await writeAudit({ actor, action: `agent.${agentKey}.run`, entity: 'agent_run', entityId: runId, detail: { trigger, summary }, ip });
    return formatRunRow(updated[0]);
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const { rows: updated } = await query(
      `UPDATE agent_runs
       SET status = 'error', summary = $1, error = $2, finished_at = NOW(), duration_ms = $3
       WHERE id = $4
       RETURNING *`,
      [`Failed: ${err.message}`, err.message, durationMs, runId]
    );
    await query(
      `UPDATE agent_state SET last_run_at = NOW(), last_status = 'error', updated_at = NOW() WHERE agent_key = $1`,
      [agentKey]
    );
    await writeAudit({ actor, action: `agent.${agentKey}.error`, entity: 'agent_run', entityId: runId, detail: { error: err.message }, ip });
    return formatRunRow(updated[0]);
  }
}
