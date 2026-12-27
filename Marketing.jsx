import React, { useEffect, useState, useCallback } from 'react';
import { Play, Copy, Check, ShieldCheck, Mail } from 'lucide-react';
import { apiFetch } from '../api.js';
import { relativeTime } from '../lib/format.js';
import { Card, Badge, Button, Field, EmptyState } from '../components/ui.jsx';

export default function Marketing({ notify }) {
  const [seqData, setSeqData] = useState(null);
  const [outreach, setOutreach] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [running, setRunning] = useState(false);

  const [spamSubj, setSpamSubj] = useState('Quick automation audit for Skyline Realty');
  const [spamBody, setSpamBody] = useState('Hi team, noticed your site has no instant lead routing widget. Open to a 3-min walkthrough?');
  const [spamResult, setSpamResult] = useState(null);

  const load = useCallback(async () => {
    try {
      const [s, o] = await Promise.all([
        apiFetch('/api/sequences'),
        apiFetch(`/api/outreach${statusFilter ? `?status=${statusFilter}` : ''}`)
      ]);
      setSeqData(s);
      setOutreach(o.messages || []);
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [statusFilter, notify]);

  useEffect(() => { load(); }, [load]);

  async function runMarketing() {
    setRunning(true);
    try {
      const res = await apiFetch('/api/agents/marketing/run', { method: 'POST', body: {} });
      notify(res.run.summary);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setRunning(false);
    }
  }

  async function completeTask(id) {
    try {
      await apiFetch(`/api/outreach/${id}/complete`, { method: 'POST', body: {} });
      notify('LinkedIn task marked done.');
      load();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function runSpamCheck(e) {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/compliance/spam-check', {
        method: 'POST',
        body: { subject: spamSubj, body: spamBody }
      });
      setSpamResult(res);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  const warmup = seqData?.warmup || { day: 1, capToday: 10, sentToday: 0, maxCap: 50 };
  const warmupPct = Math.min(100, Math.round((warmup.sentToday / Math.max(1, warmup.capToday)) * 100));
  const linkedinTasks = outreach.filter((m) => m.channel === 'linkedin_task' && m.status === 'manual_task');

  return (
    <div className="stack-3">
      <div className="row-between">
        <div>
          <h2>Marketing & Adaptive Outreach</h2>
          <p className="card-subtitle">Automated 4-step sequences with sender warm-up protection, adaptive copy testing, and compliant LinkedIn tasks.</p>
        </div>
        <Button variant="primary" onClick={runMarketing} disabled={running}>
          <Play size={14} strokeWidth={1.75} /> {running ? 'Running...' : 'Run Marketing Agent'}
        </Button>
      </div>

      <div className="grid-2">
        <Card title="Sender Reputation Warm-Up Meter" subtitle={`Warm-up Day ${warmup.day} · Ramps gradually up to ${warmup.maxCap}/day`}>
          <div className="stack-2">
            <div className="row-between">
              <span>Sent / Simulated Today</span>
              <strong className="num">{warmup.sentToday} / {warmup.capToday}</strong>
            </div>
            <div className="meter">
              <div className={`meter-fill ${warmupPct >= 95 ? 'warn' : ''}`} style={{ width: `${warmupPct}%` }} />
            </div>
            <p className="card-subtitle">
              Days 1–7 hold at initial warm-up cap to build inbox placement, then increase automatically each day.
            </p>
          </div>
        </Card>

        <Card title="Adaptive Subject Variant Performance" subtitle="Epsilon-greedy bandit shifts volume toward highest-replying subjects">
          {(seqData?.variantStats || []).length === 0 ? (
            <p className="card-subtitle">No variant stats recorded yet. Run the Marketing Agent to start tracking.</p>
          ) : (
            <table className="table">
              <thead><tr><th>Variant</th><th>Sent</th><th>Replies</th><th>Reply Rate</th></tr></thead>
              <tbody>
                {seqData.variantStats.map((v) => (
                  <tr key={v.variant}>
                    <td><Badge tone="accent">Variant {v.variant}</Badge></td>
                    <td className="num">{v.sent}</td>
                    <td className="num">{v.replies}</td>
                    <td className="num">{v.replyRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <div className="grid-2">
        <Card title="Active Email Sequence Timeline" subtitle={seqData?.sequences?.[0]?.name || '4-step value-first cadence'}>
          <div className="stack-2">
            {(seqData?.sequences?.[0]?.steps || []).map((st) => (
              <div key={st.step} className="wf-detail">
                <div className="row-between" style={{ marginBottom: 4 }}>
                  <strong style={{ color: 'var(--text)' }}>Step {st.step}</strong>
                  <Badge>Day {st.delayDays}</Badge>
                </div>
                <div>Subjects: {(st.subjectVariants || []).join(' · ')}</div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Pre-Send Spam Score Checker" subtitle="Heuristic deliverability gate run automatically before every email">
          <form className="stack-2" onSubmit={runSpamCheck}>
            <Field label="Subject Line">
              <input className="input" value={spamSubj} onChange={(e) => setSpamSubj(e.target.value)} />
            </Field>
            <Field label="Email Body">
              <textarea className="textarea" value={spamBody} onChange={(e) => setSpamBody(e.target.value)} />
            </Field>
            <div className="row-between">
              <Button type="submit" size="sm"><ShieldCheck size={14} strokeWidth={1.75} /> Check Copy</Button>
              {spamResult && (
                <Badge tone={spamResult.verdict === 'good' ? 'accent' : spamResult.verdict === 'risky' ? 'warn' : 'danger'}>
                  Score {spamResult.score}/100 ({spamResult.verdict})
                </Badge>
              )}
            </div>
            {spamResult && spamResult.issues.length > 0 && (
              <div className="wf-detail">{spamResult.issues.join(' · ')}</div>
            )}
          </form>
        </Card>
      </div>

      {linkedinTasks.length > 0 && (
        <Card title={`LinkedIn 1-Click Manual Queue (${linkedinTasks.length})`} subtitle="Compliant alternative to ToS-violating LinkedIn DM bots: copy personalized message and mark done">
          <div className="stack-2">
            {linkedinTasks.map((t) => (
              <div key={t.id} className="wf-detail row-between">
                <div style={{ maxWidth: 720 }}>
                  <strong style={{ color: 'var(--text)' }}>{t.company}</strong>
                  <p style={{ marginTop: 4 }}>{t.body}</p>
                </div>
                <div className="row">
                  <Button size="sm" onClick={() => { navigator.clipboard?.writeText(t.body); notify('Message copied.'); }}>
                    <Copy size={13} /> Copy
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => completeTask(t.id)}>
                    <Check size={13} /> Mark Done
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card
        title="Outreach Dispatch Log"
        action={
          <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ width: 160 }}>
            <option value="">All statuses</option>
            <option value="sent">Sent</option>
            <option value="simulated">Simulated (Dry-Run)</option>
            <option value="blocked">Blocked</option>
            <option value="manual_task">LinkedIn Manual</option>
            <option value="done">Done</option>
          </select>
        }
      >
        {outreach.length === 0 ? (
          <EmptyState icon={Mail} title="No outreach messages yet" description="Run the Marketing Agent to enroll qualified leads and queue personalized outreach." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Company</th><th>Channel</th><th>Step / Var</th><th>Subject</th><th>Spam</th><th>Status</th><th>Time</th></tr></thead>
              <tbody>
                {outreach.map((m) => (
                  <tr key={m.id}>
                    <td><strong>{m.company}</strong></td>
                    <td>{m.channel}</td>
                    <td className="num">S{m.step} / {m.variant}</td>
                    <td>
                      <div>{m.subject || '—'}</div>
                      {m.blockReason && <div className="card-subtitle" style={{ color: 'var(--danger)' }}>{m.blockReason}</div>}
                    </td>
                    <td className="num">{m.spamScore}</td>
                    <td>
                      <Badge tone={m.status === 'sent' || m.status === 'done' ? 'accent' : m.status === 'blocked' || m.status === 'failed' ? 'danger' : 'warn'}>
                        {m.status}
                      </Badge>
                    </td>
                    <td className="card-subtitle">{relativeTime(m.sentAt || m.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
