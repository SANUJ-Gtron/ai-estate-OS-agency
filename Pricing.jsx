import React, { useEffect, useState, useCallback } from 'react';
import { TrendingUp, Calculator, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../api.js';
import { formatInr, formatMoney, absoluteTime } from '../lib/format.js';
import { Card, Badge, Button, Field, Modal } from '../components/ui.jsx';

export default function Pricing({ notify }) {
  const [data, setData] = useState(null);
  const [cfg, setCfg] = useState({ baseInr: 60000, maxDiscountPct: 12, escalationPct: 10, escalateEveryDays: 30, escalateEveryClients: 5 });
  const [confirmDecreaseOpen, setConfirmDecreaseOpen] = useState(false);
  const [escalateModalOpen, setEscalateModalOpen] = useState(false);

  // Live calculator
  const [calcCountry, setCalcCountry] = useState('US');
  const [calcDiscount, setCalcDiscount] = useState(10);
  const [quote, setQuote] = useState(null);

  // Inline country editing
  const [editingCode, setEditingCode] = useState(null);
  const [editMult, setEditMult] = useState('');
  const [editFx, setEditFx] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/pricing');
      setData(res);
      setCfg({
        baseInr: res.config.currentBaseInr,
        maxDiscountPct: res.config.maxDiscountPct,
        escalationPct: res.config.escalationPct,
        escalateEveryDays: res.config.escalateEveryDays,
        escalateEveryClients: res.config.escalateEveryClients
      });
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  // Debounced live calculator
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch('/api/pricing/quote', {
          method: 'POST',
          body: { country: calcCountry, discountPct: calcDiscount }
        });
        setQuote(res);
      } catch {
        // ignore transient errors
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [calcCountry, calcDiscount, data]);

  async function saveConfig(confirmDecrease = false) {
    try {
      const res = await apiFetch('/api/pricing/config', {
        method: 'PUT',
        body: { ...cfg, confirmDecrease }
      });
      setData(res);
      setConfirmDecreaseOpen(false);
      notify('Pricing rules saved.');
    } catch (err) {
      if (err.status === 409) {
        setConfirmDecreaseOpen(true);
      } else {
        notify(err.message, 'error');
      }
    }
  }

  async function triggerEscalateNow() {
    try {
      const res = await apiFetch('/api/pricing/escalate-now', { method: 'POST', body: {} });
      setData(res);
      setEscalateModalOpen(false);
      notify(`Base price escalated to ${formatInr(res.config.currentBaseInr)}.`);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function saveCountry(code) {
    try {
      const res = await apiFetch(`/api/pricing/countries/${code}`, {
        method: 'PUT',
        body: { multiplier: Number(editMult), fxInrPerUnit: Number(editFx) }
      });
      setData(res);
      setEditingCode(null);
      notify(`Updated ${code} pricing multiplier.`);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  if (!data) return <div className="card">Loading pricing engine...</div>;

  return (
    <div className="stack-3">
      <div className="row-between">
        <div>
          <h2>Dynamic Global Pricing & Floor Control</h2>
          <p className="card-subtitle">India ₹60,000 anchor · PPP market scaling · Monotonic schedule-based increases only.</p>
        </div>
        <Button variant="primary" onClick={() => setEscalateModalOpen(true)}>
          <TrendingUp size={14} strokeWidth={1.75} /> Escalate Price Now
        </Button>
      </div>

      <div className="grid-2">
        <Card title="Pricing & Escalation Rules" subtitle="Automated schedule only increases base price — never decreases automatically">
          <form className="stack-2" onSubmit={(e) => { e.preventDefault(); saveConfig(false); }}>
            <div className="grid-2">
              <Field label="Current Base Price (INR)">
                <input className="input num" type="number" min={1000} step={500} value={cfg.baseInr} onChange={(e) => setCfg({ ...cfg, baseInr: Number(e.target.value) })} />
              </Field>
              <Field label={`Hard Discount Cap: ${cfg.maxDiscountPct}%`}>
                <input type="range" min={0} max={30} value={cfg.maxDiscountPct} onChange={(e) => setCfg({ ...cfg, maxDiscountPct: Number(e.target.value) })} />
              </Field>
            </div>
            <div className="grid-3">
              <Field label="Escalation Increase (%)">
                <input className="input num" type="number" min={1} max={100} value={cfg.escalationPct} onChange={(e) => setCfg({ ...cfg, escalationPct: Number(e.target.value) })} />
              </Field>
              <Field label="Every X Days">
                <input className="input num" type="number" min={1} value={cfg.escalateEveryDays} onChange={(e) => setCfg({ ...cfg, escalateEveryDays: Number(e.target.value) })} />
              </Field>
              <Field label="Or Every Y Clients">
                <input className="input num" type="number" min={1} value={cfg.escalateEveryClients} onChange={(e) => setCfg({ ...cfg, escalateEveryClients: Number(e.target.value) })} />
              </Field>
            </div>
            <div className="wf-detail row-between">
              <span>Closed since last bump: <strong className="num">{data.config.closedSinceEscalation} / {data.config.escalateEveryClients}</strong></span>
              <span>Next calendar bump: <strong>{new Date(data.config.nextEscalationAt).toLocaleDateString()}</strong></span>
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button type="submit" variant="primary">Save Pricing Rules</Button>
            </div>
          </form>
        </Card>

        <Card title="Live Negotiation Floor Calculator" subtitle="Verify exact AI authorization limits per country and discount %">
          <div className="stack-2">
            <div className="grid-2">
              <Field label="Client Country">
                <select className="select" value={calcCountry} onChange={(e) => setCalcCountry(e.target.value)}>
                  {data.countries.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.currency})</option>)}
                </select>
              </Field>
              <Field label={`Requested Discount: ${calcDiscount}%`}>
                <input type="range" min={0} max={35} value={calcDiscount} onChange={(e) => setCalcDiscount(Number(e.target.value))} />
              </Field>
            </div>
            {quote && (
              <div className="wf-detail stack-2">
                <div className="grid-3">
                  <div>
                    <div className="card-subtitle">Scheduled List</div>
                    <div className="num" style={{ fontSize: 'var(--t-lg)', fontWeight: 700, color: 'var(--text)' }}>
                      {formatMoney(quote.listPrice, quote.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="card-subtitle">Hard Floor</div>
                    <div className="num" style={{ fontSize: 'var(--t-lg)', fontWeight: 700, color: 'var(--text)' }}>
                      {formatMoney(quote.floorPrice, quote.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="card-subtitle">Requested</div>
                    <div className="num" style={{ fontSize: 'var(--t-lg)', fontWeight: 700, color: quote.allowed ? 'var(--accent)' : 'var(--danger)' }}>
                      {formatMoney(quote.requestedPrice, quote.currency)}
                    </div>
                  </div>
                </div>
                <div className="row-between">
                  <Badge tone={quote.allowed ? 'accent' : 'danger'}>
                    <Calculator size={12} /> {quote.allowed ? 'AI Authorized' : 'Hard Refused — Escalate'}
                  </Badge>
                  <span className="card-subtitle">≈ {formatInr(quote.inrEquivalent)}</span>
                </div>
                <p style={{ color: 'var(--text)' }}>{quote.reason}</p>
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card title="Global Country PPP Matrix" subtitle="Multipliers are clamped >= 1.0x so international pricing never falls below the India INR baseline">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Country</th><th>Currency</th><th>PPP Mult</th><th>FX (INR/unit)</th><th>List Price</th><th>Hard Floor</th><th>INR Equiv</th><th></th></tr>
            </thead>
            <tbody>
              {data.countries.map((c) => (
                <tr key={c.code}>
                  <td><strong>{c.name}</strong> <span className="card-subtitle">({c.code})</span></td>
                  <td>{c.currency}</td>
                  <td className="num">
                    {editingCode === c.code ? (
                      <input className="input" style={{ width: 76 }} type="number" step="0.1" min="1" value={editMult} onChange={(e) => setEditMult(e.target.value)} />
                    ) : `${c.multiplier}x`}
                  </td>
                  <td className="num">
                    {editingCode === c.code ? (
                      <input className="input" style={{ width: 84 }} type="number" step="0.5" min="0.1" value={editFx} onChange={(e) => setEditFx(e.target.value)} />
                    ) : c.fxInrPerUnit}
                  </td>
                  <td className="num"><strong>{formatMoney(c.listPrice, c.currency)}</strong></td>
                  <td className="num">{formatMoney(c.floorPrice, c.currency)}</td>
                  <td className="num">{formatInr(c.inrEquivalent)}</td>
                  <td>
                    {editingCode === c.code ? (
                      <div className="row" style={{ gap: 4 }}>
                        <Button size="sm" variant="primary" onClick={() => saveCountry(c.code)}>Save</Button>
                        <Button size="sm" onClick={() => setEditingCode(null)}>Cancel</Button>
                      </div>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => { setEditingCode(c.code); setEditMult(String(c.multiplier)); setEditFx(String(c.fxInrPerUnit)); }}>
                        Edit
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {data.history.length > 0 && (
        <Card title="Monotonic Price Escalation History">
          <table className="table">
            <thead><tr><th>Previous Base</th><th>New Base</th><th>Reason</th><th>Timestamp</th></tr></thead>
            <tbody>
              {data.history.map((h) => (
                <tr key={h.id}>
                  <td className="num">{formatInr(h.oldBaseInr)}</td>
                  <td className="num"><strong style={{ color: 'var(--accent)' }}>{formatInr(h.newBaseInr)}</strong></td>
                  <td>{h.reason}</td>
                  <td className="card-subtitle">{absoluteTime(h.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={confirmDecreaseOpen} onClose={() => setConfirmDecreaseOpen(false)} title="Confirm Manual Price Decrease">
        <div className="stack-2">
          <div className="row" style={{ color: 'var(--warn)' }}>
            <ShieldAlert size={18} />
            <strong>Monotonic Pricing Guard Triggered</strong>
          </div>
          <p>Automated rules never drop your base price. Confirm only if you intentionally want to lower the base price to {formatInr(cfg.baseInr)}.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Button onClick={() => setConfirmDecreaseOpen(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => saveConfig(true)}>Confirm Decrease</Button>
          </div>
        </div>
      </Modal>

      <Modal open={escalateModalOpen} onClose={() => setEscalateModalOpen(false)} title="Trigger Scheduled Price Increase">
        <div className="stack-2">
          <p>This will permanently increase your base price from <strong>{formatInr(data.config.currentBaseInr)}</strong> by <strong>+{data.config.escalationPct}%</strong> and update all international country rates immediately.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Button onClick={() => setEscalateModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={triggerEscalateNow}>Escalate Base Price</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
