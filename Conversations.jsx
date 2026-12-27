import React, { useEffect, useState, useCallback } from 'react';
import { Send, MessageSquare, Sparkles } from 'lucide-react';
import { apiFetch } from '../api.js';
import { COUNTRY_LIST, formatMoney, relativeTime } from '../lib/format.js';
import { Card, Badge, Button, Field, EmptyState } from '../components/ui.jsx';

export default function Conversations({ notify }) {
  const [convs, setConvs] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [replyText, setReplyText] = useState('');

  // Negotiation simulator state
  const [simCountry, setSimCountry] = useState('IN');
  const [simMsg, setSimMsg] = useState('नमस्ते, कीमत थोड़ी ज़्यादा लग रही है — क्या आप 10% डिस्काउंट दे सकते हैं?');
  const [simRes, setSimRes] = useState(null);
  const [simBusy, setSimBusy] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const res = await apiFetch('/api/conversations');
      setConvs(res.conversations || []);
      if (!activeId && res.conversations?.[0]) {
        setActiveId(res.conversations[0].id);
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [activeId, notify]);

  const loadDetail = useCallback(async (id) => {
    if (!id) return;
    try {
      const res = await apiFetch(`/api/conversations/${id}`);
      setDetail(res);
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [notify]);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadDetail(activeId); }, [activeId, loadDetail]);

  async function sendManualReply(e) {
    e.preventDefault();
    if (!activeId || !replyText.trim()) return;
    try {
      await apiFetch(`/api/conversations/${activeId}/reply`, { method: 'POST', body: { body: replyText } });
      setReplyText('');
      notify('Reply sent.');
      loadDetail(activeId);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function runSimulator(e) {
    e.preventDefault();
    setSimBusy(true);
    try {
      const res = await apiFetch('/api/negotiation/simulate', {
        method: 'POST',
        body: { message: simMsg, country: simCountry }
      });
      setSimRes(res);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSimBusy(false);
    }
  }

  return (
    <div className="stack-3">
      <div>
        <h2>Multilingual Sales & Negotiation</h2>
        <p className="card-subtitle">Live autonomous replies in the prospect's native language with hard floor enforcement.</p>
      </div>

      <Card title="Multilingual Negotiation Simulator" subtitle="Test Hindi, Arabic, Spanish, French, German, or English negotiation and floor refusal without sending external messages">
        <form className="stack-2" onSubmit={runSimulator}>
          <div className="grid-2">
            <Field label="Prospect Market (Sets Currency & Floor)">
              <select className="select" value={simCountry} onChange={(e) => setSimCountry(e.target.value)}>
                {COUNTRY_LIST.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
              </select>
            </Field>
            <Field label="Simulated Prospect Message">
              <input className="input" value={simMsg} onChange={(e) => setSimMsg(e.target.value)} required />
            </Field>
          </div>
          <div className="row-between">
            <div className="row" style={{ gap: 8 }}>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setSimCountry('AE'); setSimMsg('هل يمكن تخفيض السعر بنسبة 25%؟'); }}>Try Arabic 25% off</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setSimCountry('US'); setSimMsg('Looks great, ready to buy — send contract'); }}>Try US Accept</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setSimCountry('ES'); setSimMsg('Hola, ¿cuánto cuesta para nuestra agencia inmobiliaria?'); }}>Try Spanish Quote</Button>
            </div>
            <Button type="submit" variant="primary" size="sm" disabled={simBusy}>
              <Sparkles size={14} strokeWidth={1.75} /> {simBusy ? 'Simulating...' : 'Simulate Reply'}
            </Button>
          </div>
          {simRes && (
            <div className="wf-detail stack-2">
              <div className="row">
                <Badge tone="accent">Lang: {simRes.language.toUpperCase()}</Badge>
                <Badge>Intent: {simRes.intent}</Badge>
                <Badge tone={simRes.action.includes('escalate') ? 'danger' : 'accent'}>Action: {simRes.action}</Badge>
                {simRes.offer && (
                  <Badge>
                    List {formatMoney(simRes.offer.listPrice, simRes.offer.currency)} · Floor {formatMoney(simRes.offer.floorPrice, simRes.offer.currency)} · Offer {formatMoney(simRes.offer.offered, simRes.offer.currency)}
                  </Badge>
                )}
              </div>
              <p style={{ color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{simRes.reply}</p>
            </div>
          )}
        </form>
      </Card>

      <div className="inbox-grid">
        <Card title={`Active Threads (${convs.length})`}>
          {convs.length === 0 ? (
            <EmptyState icon={MessageSquare} title="No live threads yet" description="Inbound email replies, web chat inquiries, and WhatsApp messages appear here." />
          ) : (
            <div className="stack-2">
              {convs.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="kanban-card"
                  style={{ borderColor: c.id === activeId ? 'var(--accent)' : undefined }}
                  onClick={() => setActiveId(c.id)}
                >
                  <div className="row-between">
                    <strong>{c.company}</strong>
                    <Badge tone={c.status === 'escalated' ? 'danger' : 'accent'}>{c.language.toUpperCase()}</Badge>
                  </div>
                  <p className="card-subtitle" style={{ marginTop: 4 }}>{c.lastMessagePreview || 'No messages'}</p>
                  <div className="row-between" style={{ marginTop: 6 }}>
                    <Badge>{c.channel}</Badge>
                    <span className="card-subtitle">{relativeTime(c.lastMessageAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card title={detail ? `${detail.conversation.company} (${detail.conversation.channel})` : 'Conversation Thread'}>
          {!detail ? (
            <EmptyState icon={MessageSquare} title="Select a conversation" description="Inspect detected language, intent classifications, and floor pricing guardrails." />
          ) : (
            <div className="stack-3">
              {detail.negotiation && (
                <div className="wf-detail row-between">
                  <span>List: <strong className="num">{formatMoney(detail.negotiation.listPrice, detail.negotiation.currency)}</strong></span>
                  <span>Hard Floor: <strong className="num">{formatMoney(detail.negotiation.floorPrice, detail.negotiation.currency)}</strong></span>
                  <span>Current Offer: <strong className="num" style={{ color: 'var(--accent)' }}>{formatMoney(detail.negotiation.currentOffer, detail.negotiation.currency)}</strong></span>
                  <Badge tone="accent">Round {detail.negotiation.round} · {detail.negotiation.status}</Badge>
                </div>
              )}

              <div className="stack-2" style={{ maxHeight: 360, overflowY: 'auto', padding: 4 }}>
                {detail.messages.map((m) => (
                  <div key={m.id} className={`msg-bubble ${m.direction}`}>
                    <div className="row-between" style={{ marginBottom: 4, gap: 12 }}>
                      <Badge>{m.direction === 'in' ? 'Prospect' : 'AI Agent'}</Badge>
                      <span className="card-subtitle">{m.language.toUpperCase()} · {m.intent} · {relativeTime(m.createdAt)}</span>
                    </div>
                    <div>{m.body}</div>
                  </div>
                ))}
              </div>

              <form className="row" onSubmit={sendManualReply}>
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="Manual override reply (optional — AI responds autonomously by default)..."
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                />
                <Button type="submit" variant="primary"><Send size={14} /> Send</Button>
              </form>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
