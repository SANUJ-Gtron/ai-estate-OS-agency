import React, { useEffect, useState, useCallback } from 'react';
import {
  Users, Send, MessageSquare, TrendingUp, AlertTriangle, IndianRupee,
  RefreshCw, ArrowUpRight, Wallet
} from 'lucide-react';
import { apiFetch } from '../api.js';
import { formatInr, relativeTime, absoluteTime } from '../lib/format.js';
import { Card, Kpi, Badge, Button } from '../components/ui.jsx';
import WorkflowPreviewGrid from '../components/WorkflowPreview.jsx';

export default function CommandCenter({ onNavigate, onModeSync, notify }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/dashboard');
      setData(res);
      setError('');
      if (onModeSync) onModeSync(res.mode);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [onModeSync]);

  useEffect(() => {
    load();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 30000);
    return () => clearInterval(id);
  }, [load]);

  if (loading && !data) {
    return <div className="card">Loading command center metrics...</div>;
  }
  if (error && !data) {
    return (
      <Card title="Unable to reach dashboard API" action={<Button onClick={load}>Retry</Button>}>
        <p style={{ color: 'var(--danger)' }}>{error}</p>
      </Card>
    );
  }

  const k = data.kpis;
  const maxFunnel = Math.max(1, ...data.funnel.map((f) => f.count));
  const budgetPct = Math.min(100, Math.round((data.budget.spentInr / Math.max(1, data.budget.capInr)) * 100));

  return (
    <div className="stack-3">
      <div className="row-between">
        <div>
          <h2>Acquisition Command Center</h2>
          <p className="card-subtitle">Closed-loop real estate client discovery, outreach, negotiation, and verified closing.</p>
        </div>
        <div className="row">
          <Button size="sm" onClick={load}>
            <RefreshCw size={14} strokeWidth={1.75} /> Refresh
          </Button>
          <Button variant="primary" size="sm" onClick={() => onNavigate('lead_hunter')}>
            Hunt Leads <ArrowUpRight size={14} strokeWidth={1.75} />
          </Button>
        </div>
      </div>

      <div className="grid-4">
        <Kpi label="Total Leads" value={k.leadsTotal} sub={`+${k.leadsToday} discovered today`} icon={Users} />
        <Kpi label="Sent Today / Cap" value={`${k.sentToday} / ${k.dailySendCap}`} sub={`${k.enrolled} active in sequence`} icon={Send} />
        <Kpi label="Negotiating & Won" value={`${k.negotiating} / ${k.closedWon}`} sub={`${k.replied} newly replied`} icon={MessageSquare} />
        <Kpi label="Closed-Won Revenue" value={formatInr(k.revenueInr)} sub={`Current base: ${formatInr(data.currentBaseInr)}`} icon={IndianRupee} />
      </div>

      <div className="grid-2">
        <Card title="Autonomous Conversion Funnel" subtitle="Real-time stage counts across all discovered real estate prospects">
          <div className="stack-2">
            {data.funnel.map((stage) => (
              <div key={stage.stage} style={{ display: 'grid', gridTemplateColumns: '112px 1fr 40px', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 'var(--t-xs)', color: 'var(--text-muted)' }}>{stage.label}</span>
                <div className="meter">
                  <div className="meter-fill" style={{ width: `${Math.round((stage.count / maxFunnel) * 100)}%` }} />
                </div>
                <span className="num" style={{ textAlign: 'right', fontWeight: 600, fontSize: 'var(--t-xs)' }}>{stage.count}</span>
              </div>
            ))}
          </div>
        </Card>

        <div className="stack-3">
          <Card
            title="Budget Guard & Pricing Anchor"
            subtitle="Strict ₹1,000 setup cap and monotonic India baseline"
            action={<Button size="sm" variant="ghost" onClick={() => onNavigate('budget')}>Details</Button>}
          >
            <div className="stack-2">
              <div className="row-between">
                <span className="row" style={{ gap: 8 }}>
                  <Wallet size={16} strokeWidth={1.75} style={{ color: 'var(--accent)' }} />
                  <span style={{ fontWeight: 600 }}>Setup Spend</span>
                </span>
                <span className="num" style={{ fontWeight: 700 }}>
                  {formatInr(data.budget.spentInr)} / {formatInr(data.budget.capInr)}
                </span>
              </div>
              <div className="meter">
                <div className={`meter-fill ${budgetPct >= 100 ? 'danger' : budgetPct >= 80 ? 'warn' : ''}`} style={{ width: `${budgetPct}%` }} />
              </div>
              <div className="row-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <span className="row" style={{ gap: 8 }}>
                  <TrendingUp size={16} strokeWidth={1.75} style={{ color: 'var(--accent)' }} />
                  <span>Scheduled India Base Price</span>
                </span>
                <Badge tone="accent">{formatInr(data.currentBaseInr)}</Badge>
              </div>
              <div className="row-between">
                <span className="row" style={{ gap: 8 }}>
                  <AlertTriangle size={16} strokeWidth={1.75} style={{ color: k.openExceptions > 0 ? 'var(--warn)' : 'var(--text-subtle)' }} />
                  <span>Human Exceptions Open</span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => onNavigate('exceptions')}>
                  <Badge tone={k.openExceptions > 0 ? 'warn' : 'neutral'}>{k.openExceptions}</Badge>
                </Button>
              </div>
            </div>
          </Card>

          <Card
            title="Recent Agent Executions"
            action={<Button size="sm" variant="ghost" onClick={() => onNavigate('agents')}>All Logs</Button>}
          >
            {data.recentRuns.length === 0 ? (
              <p className="card-subtitle">No agent runs recorded yet. Launch Lead Hunter or Marketing Agent to begin.</p>
            ) : (
              <div className="stack-2">
                {data.recentRuns.slice(0, 5).map((r) => (
                  <div key={r.id} className="row-between" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
                    <div>
                      <div className="row" style={{ gap: 8 }}>
                        <strong style={{ fontSize: 'var(--t-xs)' }}>{r.agent}</strong>
                        <Badge tone={r.status === 'success' ? 'accent' : r.status === 'error' ? 'danger' : 'neutral'}>{r.status}</Badge>
                      </div>
                      <p className="card-subtitle">{r.summary}</p>
                    </div>
                    <span className="card-subtitle" title={absoluteTime(r.startedAt)}>{relativeTime(r.startedAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      <div className="stack-2">
        <div className="row-between">
          <div>
            <h3>Workflow Templates You Sell</h3>
            <p className="card-subtitle">Interactive pipeline specs embedded in proposals and live negotiation demos — hover or click any step.</p>
          </div>
          <Button size="sm" onClick={() => { notify('Workflow specs are included automatically in outbound proposals.'); }}>
            Included in Pitch
          </Button>
        </div>
        <WorkflowPreviewGrid />
      </div>
    </div>
  );
}
