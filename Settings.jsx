import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, Plus } from 'lucide-react';
import { apiFetch } from '../api.js';
import { relativeTime } from '../lib/format.js';
import { Card, Badge, Button, Field, Toggle, Modal } from '../components/ui.jsx';

export default function Settings({ onModeSync, notify }) {
  const [form, setForm] = useState(null);
  const [integrations, setIntegrations] = useState([]);
  const [optOuts, setOptOuts] = useState([]);
  const [blockedText, setBlockedText] = useState('');
  const [consentText, setConsentText] = useState('');
  const [failingModal, setFailingModal] = useState([]);

  const [newOptEmail, setNewOptEmail] = useState('');
  const [newOptPhone, setNewOptPhone] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, o] = await Promise.all([
        apiFetch('/api/settings'),
        apiFetch('/api/compliance/opt-outs')
      ]);
      setForm(s.settings);
      setBlockedText((s.settings.blockedCountries || []).join(', '));
      setConsentText((s.settings.consentRequiredCountries || []).join(', '));
      setIntegrations(s.integrations || []);
      setOptOuts(o.optOuts || []);
      if (onModeSync) onModeSync(s.settings.mode);
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [onModeSync, notify]);

  useEffect(() => { load(); }, [load]);

  async function switchMode(mode) {
    try {
      const res = await apiFetch('/api/settings', { method: 'PUT', body: { mode } });
      setForm(res.settings);
      if (onModeSync) onModeSync(res.settings.mode);
      notify(`Execution mode switched to ${mode.toUpperCase()}.`);
    } catch (err) {
      if (err.status === 412 && Array.isArray(err.data?.failing)) {
        setFailingModal(err.data.failing);
      } else {
        notify(err.message, 'error');
      }
    }
  }

  async function saveSettings(e) {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        blockedCountries: blockedText.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean),
        consentRequiredCountries: consentText.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
      };
      const res = await apiFetch('/api/settings', { method: 'PUT', body: payload });
      setForm(res.settings);
      notify('Settings saved.');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function addSuppression(e) {
    e.preventDefault();
    try {
      await apiFetch('/api/compliance/opt-outs', {
        method: 'POST',
        body: { email: newOptEmail, phone: newOptPhone, reason: 'manual_suppression' }
      });
      setNewOptEmail('');
      setNewOptPhone('');
      notify('Contact added to permanent opt-out suppression list.');
      load();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  if (!form) return <div className="card">Loading settings...</div>;

  return (
    <div className="stack-3">
      <div className="row-between">
        <div>
          <h2>Settings & Execution Mode</h2>
          <p className="card-subtitle">Control Live vs Dry-Run autonomy, sender identity, warm-up caps, and global compliance.</p>
        </div>
        <div className="segmented" role="group" aria-label="Execution Mode">
          <button type="button" className={form.mode === 'dry_run' ? 'active' : ''} onClick={() => switchMode('dry_run')}>
            Dry-Run Mode
          </button>
          <button type="button" className={form.mode === 'live' ? 'active live' : ''} onClick={() => switchMode('live')}>
            Live Autonomous
          </button>
        </div>
      </div>

      <div className="grid-2">
        <Card title="Agency Identity & Outreach Guardrails">
          <form className="stack-2" onSubmit={saveSettings}>
            <Field label="Company / Studio Name">
              <input className="input" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
            </Field>
            <div className="grid-2">
              <Field label="Sender Name">
                <input className="input" value={form.senderName} onChange={(e) => setForm({ ...form, senderName: e.target.value })} />
              </Field>
              <Field label="Sender Email (Own Domain)">
                <input className="input" type="email" value={form.senderEmail} onChange={(e) => setForm({ ...form, senderEmail: e.target.value })} />
              </Field>
            </div>
            <Field label="Physical Business Mailing Address (Required for CAN-SPAM / GDPR)">
              <input className="input" value={form.physicalAddress} onChange={(e) => setForm({ ...form, physicalAddress: e.target.value })} placeholder="Street, City, State, Postal Code, India" />
            </Field>
            <div className="grid-3">
              <Field label="Warm-up Start/Day">
                <input className="input num" type="number" min={1} max={50} value={form.warmupStart} onChange={(e) => setForm({ ...form, warmupStart: Number(e.target.value) })} />
              </Field>
              <Field label="Daily Ramp (+)">
                <input className="input num" type="number" min={1} max={25} value={form.warmupIncrement} onChange={(e) => setForm({ ...form, warmupIncrement: Number(e.target.value) })} />
              </Field>
              <Field label="Max Daily Cap">
                <input className="input num" type="number" min={5} max={200} value={form.warmupMaxCap} onChange={(e) => setForm({ ...form, warmupMaxCap: Number(e.target.value) })} />
              </Field>
            </div>
            <div className="grid-2">
              <Field label="Min Score to Auto-Enroll">
                <input className="input num" type="number" min={0} max={100} value={form.minLeadScore} onChange={(e) => setForm({ ...form, minLeadScore: Number(e.target.value) })} />
              </Field>
              <Field label="Consent-Required Countries (e.g. CA)">
                <input className="input" value={consentText} onChange={(e) => setConsentText(e.target.value)} />
              </Field>
            </div>
            <div className="grid-2">
              <Field label="Blocked Countries (ISO-2 comma list)">
                <input className="input" value={blockedText} onChange={(e) => setBlockedText(e.target.value)} placeholder="e.g. KP, IR" />
              </Field>
              <Field label="Onboarding Template Delivery URL">
                <input className="input" value={form.onboardingDeliveryUrl} onChange={(e) => setForm({ ...form, onboardingDeliveryUrl: e.target.value })} placeholder="https://..." />
              </Field>
            </div>
            <Field label="Optional Kickoff Calendar URL">
              <input className="input" value={form.calendarUrl} onChange={(e) => setForm({ ...form, calendarUrl: e.target.value })} placeholder="https://cal.com/..." />
            </Field>
            <div className="row" style={{ gap: 24 }}>
              <label className="row" style={{ gap: 8 }}>
                <Toggle checked={form.aiDisclosure} onChange={(v) => setForm({ ...form, aiDisclosure: v })} label="AI Disclosure" />
                <span>Include AI Identity Disclosure</span>
              </label>
              <label className="row" style={{ gap: 8 }}>
                <Toggle checked={form.autoReply} onChange={(v) => setForm({ ...form, autoReply: v })} label="Direct Auto-Reply" />
                <span>Send Autonomous Direct Replies</span>
              </label>
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button type="submit" variant="primary"><ShieldCheck size={14} /> Save Settings</Button>
            </div>
          </form>
        </Card>

        <div className="stack-3">
          <Card title="Connected Environment Integrations" subtitle="Configured via .env / Vercel Environment Variables (never stored in browser)">
            <div className="stack-2">
              {integrations.map((intg) => (
                <div key={intg.key} className="wf-detail row-between">
                  <div>
                    <strong style={{ color: 'var(--text)' }}>{intg.label}</strong>
                    <div className="card-subtitle">{intg.detail}</div>
                  </div>
                  <Badge tone={intg.configured ? 'accent' : 'neutral'}>{intg.configured ? 'Configured' : 'Not Set'}</Badge>
                </div>
              ))}
            </div>
          </Card>

          <Card title={`Opt-Out Suppression List (${optOuts.length})`} subtitle="Contacts here are permanently blocked across every agent">
            <form className="row" onSubmit={addSuppression} style={{ marginBottom: 16 }}>
              <input className="input" style={{ flex: 1 }} placeholder="Email to suppress" value={newOptEmail} onChange={(e) => setNewOptEmail(e.target.value)} />
              <input className="input" style={{ width: 140 }} placeholder="Or phone" value={newOptPhone} onChange={(e) => setNewOptPhone(e.target.value)} />
              <Button type="submit" size="sm"><Plus size={13} /> Add</Button>
            </form>
            {optOuts.length === 0 ? (
              <p className="card-subtitle">No suppressed contacts yet.</p>
            ) : (
              <div className="stack-2" style={{ maxHeight: 220, overflowY: 'auto' }}>
                {optOuts.map((o) => (
                  <div key={o.id} className="row-between" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 6 }}>
                    <span>{o.email || o.phone} <span className="card-subtitle">({o.source})</span></span>
                    <span className="card-subtitle">{relativeTime(o.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      <Modal open={failingModal.length > 0} onClose={() => setFailingModal([])} title="Launch Checklist Incomplete">
        <div className="stack-2">
          <p>Live Mode is locked until these required items pass:</p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {failingModal.map((item) => <li key={item} style={{ marginBottom: 6 }}>{item}</li>)}
          </ul>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Button variant="primary" onClick={() => setFailingModal([])}>Got It</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
