import React, { useEffect, useState, useCallback } from 'react';
import { ShieldAlert, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../api.js';
import { relativeTime } from '../lib/format.js';
import { Card, Badge, Button, Modal, Field, EmptyState } from '../components/ui.jsx';

export default function Exceptions({ notify }) {
  const [status, setStatus] = useState('open');
  const [items, setItems] = useState([]);
  const [active, setActive] = useState(null);
  const [resolution, setResolution] = useState('');
  const [action, setAction] = useState('approve');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/exceptions?status=${status}`);
      setItems(res.exceptions || []);
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [status, notify]);

  useEffect(() => { load(); }, [load]);

  async function resolve(e) {
    e.preventDefault();
    if (!active) return;
    try {
      await apiFetch(`/api/exceptions/${active.id}/resolve`, {
        method: 'POST',
        body: { resolution, action }
      });
      notify('Exception resolved.');
      setActive(null);
      setResolution('');
      load();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  return (
    <div className="stack-3">
      <div className="row-between">
        <div>
          <h2>Human Exception Queue</h2>
          <p className="card-subtitle">Your only manual touchpoint: below-floor discount requests, legal flags, and deliverability alerts.</p>
        </div>
        <div className="segmented">
          {['open', 'resolved', 'all'].map((s) => (
            <button key={s} type="button" className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <Card>
        {items.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="Zero exceptions requiring attention"
            description="Autonomous pipelines are running cleanly within your configured price floors and compliance limits."
          />
        ) : (
          <div className="stack-2">
            {items.map((ex) => (
              <div key={ex.id} className="wf-detail row-between">
                <div className="stack-2" style={{ gap: 6 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <Badge tone={ex.severity === 'high' ? 'danger' : ex.severity === 'medium' ? 'warn' : 'neutral'}>{ex.severity}</Badge>
                    <Badge>{ex.type}</Badge>
                    <strong style={{ color: 'var(--text)' }}>{ex.title}</strong>
                  </div>
                  <pre className="mono" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{JSON.stringify(ex.detail, null, 2)}</pre>
                  {ex.resolution && <div style={{ color: 'var(--accent)' }}>Resolution: {ex.resolution}</div>}
                </div>
                <div className="stack-2" style={{ alignItems: 'flex-end' }}>
                  <span className="card-subtitle">{relativeTime(ex.createdAt)}</span>
                  {ex.status === 'open' ? (
                    <Button size="sm" variant="primary" onClick={() => { setActive(ex); setResolution(''); setAction('reject'); }}>
                      <ShieldAlert size={13} /> Resolve
                    </Button>
                  ) : (
                    <Badge tone="accent">Resolved</Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={Boolean(active)} onClose={() => setActive(null)} title="Resolve Exception">
        {active && (
          <form className="stack-2" onSubmit={resolve}>
            <p><strong>{active.title}</strong></p>
            <Field label="Decision">
              <select className="select" value={action} onChange={(e) => setAction(e.target.value)}>
                <option value="approve">Approve Exception</option>
                <option value="reject">Reject (Hold Floor / Policy)</option>
                <option value="dismiss">Dismiss Alert</option>
              </select>
            </Field>
            <Field label="Resolution Note">
              <textarea className="textarea" required value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="Record decision for the audit log..." />
            </Field>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" onClick={() => setActive(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Decision</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
