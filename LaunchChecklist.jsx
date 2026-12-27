import React, { useEffect, useState, useCallback } from 'react';
import { CheckCircle2, XCircle, ArrowRight, RefreshCw } from 'lucide-react';
import { apiFetch } from '../api.js';
import { Card, Badge, Button } from '../components/ui.jsx';

export default function LaunchChecklist({ onNavigate, notify }) {
  const [data, setData] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/launch-checklist');
      setData(res);
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  if (!data) return <div className="card">Checking launch readiness...</div>;

  return (
    <div className="stack-3">
      <div className="row-between">
        <div>
          <h2>Go-Live Launch Checklist</h2>
          <p className="card-subtitle">Every required item below must pass before Live Mode can be unlocked.</p>
        </div>
        <div className="row">
          <Button size="sm" onClick={load}><RefreshCw size={14} /> Re-check</Button>
          <Button size="sm" variant="primary" onClick={() => onNavigate('settings')}>
            Open Settings <ArrowRight size={14} />
          </Button>
        </div>
      </div>

      <Card>
        <div className="row-between">
          <div>
            <h3>{data.ready ? 'System Ready for Live Acquisition' : 'Dry-Run Mode Active — Complete Required Items'}</h3>
            <p className="card-subtitle">
              {data.ready
                ? 'All required security, sender reputation, and payment verification checks have passed.'
                : 'Until every required gate turns green, outbound emails and payments remain safely simulated.'}
            </p>
          </div>
          <Badge tone={data.ready ? 'solid' : 'warn'}>{data.ready ? 'READY TO GO LIVE' : 'DRY-RUN ONLY'}</Badge>
        </div>
      </Card>

      <Card title="Verification Gates">
        <div className="stack-2">
          {data.items.map((item) => (
            <div key={item.key} className="wf-detail row-between">
              <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                {item.ok ? (
                  <CheckCircle2 size={18} strokeWidth={1.75} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
                ) : (
                  <XCircle size={18} strokeWidth={1.75} style={{ color: item.required ? 'var(--danger)' : 'var(--warn)', flexShrink: 0, marginTop: 2 }} />
                )}
                <div>
                  <div className="row" style={{ gap: 8 }}>
                    <strong style={{ color: 'var(--text)' }}>{item.label}</strong>
                    <Badge tone={item.required ? 'neutral' : 'accent'}>{item.required ? 'Required' : 'Optional'}</Badge>
                  </div>
                  <div style={{ marginTop: 2 }}>{item.detail}</div>
                </div>
              </div>
              <Badge tone={item.ok ? 'accent' : item.required ? 'danger' : 'warn'}>{item.ok ? 'Pass' : 'Pending'}</Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
