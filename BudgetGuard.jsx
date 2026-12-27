import React, { useEffect, useState, useCallback } from 'react';
import { Wallet, Trash2, Plus, Cpu, Database, Mail } from 'lucide-react';
import { apiFetch } from '../api.js';
import { formatInr, relativeTime } from '../lib/format.js';
import { Card, Kpi, Badge, Button, Field } from '../components/ui.jsx';

export default function BudgetGuard({ notify }) {
  const [data, setData] = useState(null);
  const [item, setItem] = useState('');
  const [category, setCategory] = useState('domain');
  const [amountInr, setAmountInr] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/budget');
      setData(res);
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  async function addExpense(e) {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/budget/ledger', {
        method: 'POST',
        body: { item, category, amountInr: Number(amountInr), note }
      });
      setData(res);
      setItem('');
      setAmountInr('');
      setNote('');
      notify('Expense logged within ₹1,000 cap.');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function removeExpense(id) {
    try {
      const res = await apiFetch(`/api/budget/ledger/${id}`, { method: 'DELETE' });
      setData(res);
      notify('Expense removed.');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  if (!data) return <div className="card">Loading Budget Guard...</div>;

  const pct = Math.min(100, Math.round((data.spentInr / Math.max(1, data.capInr)) * 100));
  const tone = pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : '';

  return (
    <div className="stack-3">
      <div>
        <h2>Budget Guard (Strict ₹1,000 Setup Cap)</h2>
        <p className="card-subtitle">Hard-enforced setup budget tracker — backend rejects any logged expense that would exceed {formatInr(data.capInr)}.</p>
      </div>

      <Card>
        <div className="stack-2">
          <div className="row-between">
            <div className="row" style={{ gap: 10 }}>
              <Wallet size={20} strokeWidth={1.75} style={{ color: 'var(--accent)' }} />
              <div>
                <div className="card-subtitle">Total Setup Spend Logged</div>
                <div className="kpi-value">{formatInr(data.spentInr)} <span style={{ fontSize: 'var(--t-md)', color: 'var(--text-subtle)', fontWeight: 500 }}>/ {formatInr(data.capInr)}</span></div>
              </div>
            </div>
            <Badge tone={data.blocked ? 'danger' : pct >= 80 ? 'warn' : 'accent'}>
              {data.blocked ? 'Cap Reached (Blocked)' : `${formatInr(data.remainingInr)} Remaining`}
            </Badge>
          </div>
          <div className="meter" style={{ height: 12 }}>
            <div className={`meter-fill ${tone}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
      </Card>

      <div className="grid-3">
        <Kpi label="LLM API Calls Today" value={data.usage.llmCallsToday} sub="Gemini / Groq / OpenRouter free tiers" icon={Cpu} />
        <Kpi label="LLM Cache Hits Today" value={data.usage.llmCacheHitsToday} sub="Served from Postgres llm_cache at ₹0" icon={Database} />
        <Kpi label="Emails Sent Today" value={data.usage.emailsToday} sub="Own-domain SMTP warm-up" icon={Mail} />
      </div>

      <div className="grid-2">
        <Card title="Log Setup Expense" subtitle="Server blocks any entry pushing total past ₹1,000">
          <form className="stack-2" onSubmit={addExpense}>
            <Field label="Item Name">
              <input className="input" required placeholder="e.g. .in domain (1 year)" value={item} onChange={(e) => setItem(e.target.value)} />
            </Field>
            <div className="grid-2">
              <Field label="Category">
                <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="domain">Domain</option>
                  <option value="email">Email Mailbox</option>
                  <option value="hosting">Hosting</option>
                  <option value="api">API / Credits</option>
                  <option value="other">Other</option>
                </select>
              </Field>
              <Field label="Amount (INR)">
                <input className="input num" type="number" min={0} max={data.capInr} required value={amountInr} onChange={(e) => setAmountInr(e.target.value)} />
              </Field>
            </div>
            <Field label="Note (Optional)">
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <Button type="submit" variant="primary"><Plus size={14} /> Record Expense</Button>
          </form>
        </Card>

        <Card title="Recommended Under-₹1,000 Stack" subtitle="Estimated India pricing — verify current registrar/Zoho rates">
          <div className="stack-2">
            {data.recommended.map((rec) => (
              <div key={rec.item} className="wf-detail row-between">
                <div>
                  <strong style={{ color: 'var(--text)' }}>{rec.item}</strong>
                  <div style={{ marginTop: 2 }}>{rec.note}</div>
                </div>
                <Badge tone={rec.estInr === 0 ? 'accent' : 'neutral'}>{formatInr(rec.estInr)}</Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card title={`Expense Ledger (${data.ledger.length})`}>
        {data.ledger.length === 0 ? (
          <p className="card-subtitle">No expenses logged yet (₹0 spent).</p>
        ) : (
          <table className="table">
            <thead><tr><th>Item</th><th>Category</th><th>Amount</th><th>Note</th><th>Logged</th><th></th></tr></thead>
            <tbody>
              {data.ledger.map((row) => (
                <tr key={row.id}>
                  <td><strong>{row.item}</strong></td>
                  <td><Badge>{row.category}</Badge></td>
                  <td className="num"><strong>{formatInr(row.amountInr)}</strong></td>
                  <td className="card-subtitle">{row.note || '—'}</td>
                  <td className="card-subtitle">{relativeTime(row.createdAt)}</td>
                  <td>
                    <Button size="sm" variant="ghost" onClick={() => removeExpense(row.id)} aria-label="Delete expense">
                      <Trash2 size={14} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
