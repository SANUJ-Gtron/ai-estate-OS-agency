import React, { useEffect, useState, useCallback } from 'react';
import { FileCheck2, ExternalLink, RefreshCw, CheckCircle2, Clock } from 'lucide-react';
import { apiFetch } from '../api.js';
import { formatMoney, formatInr, relativeTime } from '../lib/format.js';
import { Card, Badge, Button, EmptyState } from '../components/ui.jsx';

export default function Deals({ notify }) {
  const [deals, setDeals] = useState([]);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/deals');
      setDeals(res.deals || []);
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="stack-3">
      <div className="row-between">
        <div>
          <h2>Deals, Contracts & Onboarding</h2>
          <p className="card-subtitle">Deals close autonomously ONLY when both click-to-accept SHA-256 signature AND HMAC-verified payment settle.</p>
        </div>
        <Button size="sm" onClick={load}><RefreshCw size={14} strokeWidth={1.75} /> Refresh</Button>
      </div>

      <Card>
        {deals.length === 0 ? (
          <EmptyState
            icon={FileCheck2}
            title="No deals initiated yet"
            description="When a prospect accepts terms at or above your hard floor, the Closing Agent automatically creates a contract and payment link here."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>E-Signature</th>
                  <th>Payment</th>
                  <th>Links</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {deals.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <strong>{d.company}</strong>
                      <div className="card-subtitle">{d.country} · {d.paymentProvider || 'gateway'}</div>
                    </td>
                    <td>
                      <div className="num"><strong>{formatMoney(d.amount, d.currency)}</strong></div>
                      <div className="card-subtitle num">{formatInr(d.amountInr)}</div>
                    </td>
                    <td>
                      <Badge tone={d.status === 'onboarded' || d.status === 'closed_won' ? 'accent' : d.status === 'cancelled' ? 'danger' : 'warn'}>
                        {d.status}
                      </Badge>
                    </td>
                    <td>
                      {d.signedAt ? (
                        <Badge tone="accent"><CheckCircle2 size={12} /> Signed</Badge>
                      ) : (
                        <Badge><Clock size={12} /> Pending</Badge>
                      )}
                    </td>
                    <td>
                      {d.paidAt ? (
                        <Badge tone="accent"><CheckCircle2 size={12} /> Verified</Badge>
                      ) : (
                        <Badge><Clock size={12} /> Awaiting Webhook</Badge>
                      )}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 8 }}>
                        {d.contractUrl && (
                          <a href={d.contractUrl} target="_blank" rel="noreferrer" className="row" style={{ gap: 4, fontSize: 'var(--t-xs)' }}>
                            Contract <ExternalLink size={12} />
                          </a>
                        )}
                        {d.paymentLinkUrl && (
                          <a href={d.paymentLinkUrl} target="_blank" rel="noreferrer" className="row" style={{ gap: 4, fontSize: 'var(--t-xs)' }}>
                            Pay Link <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="card-subtitle">{relativeTime(d.createdAt)}</td>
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
