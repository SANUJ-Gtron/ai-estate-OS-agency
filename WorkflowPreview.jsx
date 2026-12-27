import React, { useState } from 'react';
import {
  Globe, Gauge, UserCheck, MessageSquare, FileText, Database, Bell,
  Mail, Calendar, Clock, ArrowRight, CheckCircle2
} from 'lucide-react';
import { Badge } from './ui.jsx';

const WORKFLOWS = [
  {
    id: 'lead-routing',
    title: 'Instant Portal Lead Routing',
    category: 'Buyer & Seller Intake',
    sla: '< 45 sec response',
    nodes: [
      { id: 'n1', icon: Globe, label: 'Portal Inquiry', meta: 'Bayut / Zillow / 99acres', detail: 'Captures property portal webhook or email alert with buyer budget, unit ID, and phone.' },
      { id: 'n2', icon: Gauge, label: 'AI Intent Score', meta: '0–100 qualification', detail: 'Scores purchase timeline, cash vs mortgage readiness, and detects preferred language automatically.' },
      { id: 'n3', icon: UserCheck, label: 'Broker Assign', meta: 'Round-robin by zone', detail: 'Routes lead to the specialist agent covering that neighborhood with SLA timer.' },
      { id: 'n4', icon: MessageSquare, label: 'Instant Ack', meta: 'Opt-in WhatsApp / Email', detail: 'Sends personalized brochure and viewing link in the buyer language within 45 seconds.' }
    ]
  },
  {
    id: 'crm-sync',
    title: 'Zero-Duplicate CRM Sync',
    category: 'Operations Core',
    sla: '100% clean records',
    nodes: [
      { id: 'c1', icon: FileText, label: 'Web Form / Ad', meta: 'Meta / Google / Site', detail: 'Normalizes phone numbers (E.164), strips spam submissions, and validates MX records.' },
      { id: 'c2', icon: CheckCircle2, label: 'Dedupe Engine', meta: 'Email + Phone hash', detail: 'Merges repeat inquiries into existing opportunity timeline instead of creating duplicates.' },
      { id: 'c3', icon: Database, label: 'CRM Upsert', meta: 'HubSpot / Zoho / Sheets', detail: 'Creates or updates contact, deal stage, source attribution, and property interest tags.' },
      { id: 'c4', icon: Bell, label: 'Team Alert', meta: 'Telegram / Slack / Email', detail: 'Notifies the sales director immediately for high-ticket listings or VIP buyers.' }
    ]
  },
  {
    id: 'followup',
    title: 'Multilingual Follow-Up Cadence',
    category: 'Conversion Engine',
    sla: 'Day 0 -> Day 5 auto',
    nodes: [
      { id: 'f1', icon: Mail, label: 'Day 0 Intro', meta: 'Listing match + ROI', detail: 'Delivers tailored shortlist of matching properties with transparent AI disclosure.' },
      { id: 'f2', icon: Clock, label: 'Day 2 Nudge', meta: 'Viewing slots', detail: 'Checks if buyer opened or clicked; offers 2 frictionless site-visit time windows.' },
      { id: 'f3', icon: Calendar, label: 'Day 5 Reminder', meta: 'Calendar sync', detail: 'Books confirmed viewing onto broker calendar and triggers 2-hour pre-visit SMS/WhatsApp.' }
    ]
  }
];

function WorkflowCard({ wf }) {
  const [selectedId, setSelectedId] = useState(wf.nodes[0].id);
  const selected = wf.nodes.find((n) => n.id === selectedId) || wf.nodes[0];

  return (
    <div className="wf-card">
      <div className="row-between">
        <div>
          <h4>{wf.title}</h4>
          <p className="card-subtitle">{wf.category}</p>
        </div>
        <Badge tone="accent">{wf.sla}</Badge>
      </div>

      <div className="wf-track" role="list">
        {wf.nodes.map((node, i) => {
          const Icon = node.icon;
          const isActive = node.id === selected.id;
          return (
            <React.Fragment key={node.id}>
              <button
                type="button"
                className={`wf-node ${isActive ? 'active' : ''}`}
                onClick={() => setSelectedId(node.id)}
                onMouseEnter={() => setSelectedId(node.id)}
              >
                <div className="row" style={{ gap: 6 }}>
                  <Icon size={15} strokeWidth={1.75} style={{ color: 'var(--accent)' }} />
                  <span style={{ fontWeight: 600, fontSize: 'var(--t-xs)', color: 'var(--text)' }}>{node.label}</span>
                </div>
                <span style={{ fontSize: 11, color: 'var(--text-subtle)' }}>{node.meta}</span>
              </button>
              {i < wf.nodes.length - 1 && <ArrowRight size={14} strokeWidth={1.75} className="wf-arrow" />}
            </React.Fragment>
          );
        })}
      </div>

      <div className="wf-detail">
        <strong style={{ color: 'var(--text)' }}>{selected.label}:</strong> {selected.detail}
      </div>
    </div>
  );
}

export default function WorkflowPreviewGrid() {
  return (
    <div className="grid-3">
      {WORKFLOWS.map((wf) => <WorkflowCard key={wf.id} wf={wf} />)}
    </div>
  );
}
