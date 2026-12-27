import React, { useEffect, useState, useCallback } from 'react';
import { Play, ChevronDown, ChevronRight, Bot } from 'lucide-react';
import { apiFetch } from '../api.js';
import { relativeTime, absoluteTime } from '../lib/format.js';
import { Card, Badge, Button, Toggle } from '../components/ui.jsx';

export default function Agents({ notify }) {
  const [tab, setTab] = useState('runs');
  const [agents, setAgents] = useState([]);
  const [runs, setRuns] = useState([]);
  const [audit, setAudit] = useState([]);
  const [agentFilter, setAgentFilter] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [busyKey, setBusyKey] = useState('');

  const load = useCallback(async () => {
    try {
      const [a, r, au] = await Promise.all([
        apiFetch('/api/agents'),
        apiFetch(`/api/agents/runs${agentFilter ? `?agent=${agentFilter}` : ''}`),
        apiFetch('/api/audit?limit=100')
      ]);
      setAgents(a.agents || []);
      setRuns(r.runs || []);
      setAudit(au.logs || []);
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [agentFilter, notify]);

  useEffect(() => { load(); }, [load]);

  async function toggleAgent(key, enabled) {
    try {
      await apiFetch(`/api/agents/${key}`, { method: 'PATCH', body: { enabled } });
      notify(`${key} ${enabled ? 'enabled' : 'paused'}.`);
      load();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function runNow(key) {
    setBusyKey(key);
    try {
      const res = await apiFetch(`/api/agents/${key}/run`, { method: 'POST', body: {} });
      notify(res.run.summary, res.run.status === 'error' ? 'error' : 'ok');
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyKey('');
    }
  }

  return (
    <div className="stack-3">
      <div className="row-between">
        <div>
          <h2>AI Agents & Audit Trail</h2>
          <p className="card-subtitle">6 isolated autonomous agents with individual enable switches, run metrics, and immutable audit logs.</p>
        </div>
        <div className="segmented">
          <button type="button" className={tab === 'runs' ? 'active' : ''} onClick={() => setTab('runs')}>Agent Runs</button>
          <button type="button" className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>Audit Log</button>
        </div>
      </div>

      <div className="grid-3">
        {agents.map((a) => (
          <Card key={a.key}>
            <div className="stack-2">
              <div className="row-between">
                <div className="row" style={{ gap: 8 }}>
                  <Bot size={16} strokeWidth={1.75} style={{ color: 'var(--accent)' }} />
                  <h4>{a.name}</h4>
                </div>
                <Toggle checked={a.enabled} onChange={(val) => toggleAgent(a.key, val)} label={`Enable ${a.name}`} />
              </div>
              <p className="card-subtitle">{a.description}</p>
              <div className="row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <div className="row" style={{ gap: 6 }}>
                  <Badge tone={a.lastStatus === 'success' ? 'accent' : a.lastStatus === 'error' ? 'danger' : 'neutral'}>{a.lastStatus}</Badge>
                  <span className="card-subtitle num">24h: {a.runs24h} ({a.errors24h} err)</span>
                </div>
                <Button size="sm" onClick={() => runNow(a.key)} disabled={busyKey === a.key || !a.enabled}>
                  <Play size={12} /> {busyKey === a.key ? 'Running...' : 'Run'}
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {tab === 'runs' ? (
        <Card
          title="Execution History"
          action={
            <select className="select" value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} style={{ width: 180 }}>
              <option value="">All agents</option>
              {agents.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
            </select>
          }
        >
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th></th><th>Agent</th><th>Trigger</th><th>Status</th><th>Summary</th><th>Duration</th><th>Started</th></tr></thead>
              <tbody>
                {runs.map((r) => (
                  <React.Fragment key={r.id}>
                    <tr onClick={() => setExpandedId(expandedId === r.id ? null : r.id)} style={{ cursor: 'pointer' }}>
                      <td>{expandedId === r.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                      <td><strong>{r.agent}</strong></td>
                      <td><Badge>{r.trigger}</Badge></td>
                      <td><Badge tone={r.status === 'success' ? 'accent' : r.status === 'error' ? 'danger' : 'neutral'}>{r.status}</Badge></td>
                      <td>{r.summary}</td>
                      <td className="num">{r.durationMs}ms</td>
                      <td className="card-subtitle" title={absoluteTime(r.startedAt)}>{relativeTime(r.startedAt)}</td>
                    </tr>
                    {expandedId === r.id && (
                      <tr>
                        <td colSpan={7}>
                          <pre className="mono wf-detail" style={{ margin: 0, overflowX: 'auto' }}>
                            {JSON.stringify({ input: r.input, output: r.output, error: r.error || undefined }, null, 2)}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card title="Immutable Security & Action Audit Log">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Actor</th><th>Action</th><th>Entity</th><th>IP</th><th>Time</th></tr></thead>
              <tbody>
                {audit.map((l) => (
                  <tr key={l.id}>
                    <td><strong>{l.actor}</strong></td>
                    <td className="mono">{l.action}</td>
                    <td className="card-subtitle">{l.entity} {l.entityId ? `(${l.entityId.slice(0, 8)})` : ''}</td>
                    <td className="mono">{l.ip || '—'}</td>
                    <td className="card-subtitle" title={absoluteTime(l.createdAt)}>{relativeTime(l.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
