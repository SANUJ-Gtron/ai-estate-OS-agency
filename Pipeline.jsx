import React, { useEffect, useState, useCallback, memo } from 'react';
import { RefreshCw, Columns3, Globe, Mail, Phone } from 'lucide-react';
import { apiFetch } from '../api.js';
import { Card, Badge, Button, Modal, Field, EmptyState } from '../components/ui.jsx';

const ALL_STAGES = [
  'discovered', 'enriched', 'enrolled', 'contacted', 'replied',
  'negotiating', 'contract_sent', 'closed_won', 'onboarded', 'opted_out', 'disqualified', 'exception'
];

const LeadCard = memo(function LeadCard({ lead, onSelect }) {
  return (
    <button type="button" className="kanban-card" onClick={() => onSelect(lead)}>
      <div className="row-between" style={{ marginBottom: 4 }}>
        <strong style={{ fontSize: 'var(--t-sm)', color: 'var(--text)' }}>{lead.company}</strong>
        <Badge tone={lead.score >= 70 ? 'accent' : 'neutral'}>{lead.score}</Badge>
      </div>
      <div className="card-subtitle" style={{ marginBottom: 8 }}>
        {lead.city ? `${lead.city}, ` : ''}{lead.country}
      </div>
      <div className="row" style={{ gap: 4 }}>
        {(lead.techGaps || []).slice(0, 2).map((g) => (
          <Badge key={g} tone="warn">{g.replace(/_/g, ' ')}</Badge>
        ))}
        {lead.email && <Badge>email</Badge>}
      </div>
    </button>
  );
});

export default function Pipeline({ notify }) {
  const [stages, setStages] = useState([]);
  const [selected, setSelected] = useState(null);
  const [editStage, setEditStage] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/pipeline');
      setStages(res.stages || []);
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  const openLead = useCallback((lead) => {
    setSelected(lead);
    setEditStage(lead.stage);
    setEditNotes(lead.notes || '');
  }, []);

  async function saveLead(e) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      await apiFetch(`/api/leads/${selected.id}`, {
        method: 'PATCH',
        body: { stage: editStage, notes: editNotes }
      });
      notify('Lead updated.');
      setSelected(null);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  const totalLeads = stages.reduce((acc, s) => acc + s.count, 0);

  return (
    <div className="stack-3">
      <div className="row-between">
        <div>
          <h2>Acquisition Pipeline</h2>
          <p className="card-subtitle">9-stage autonomous progression from global discovery to Closed-Won & Onboarded.</p>
        </div>
        <Button size="sm" onClick={load}><RefreshCw size={14} strokeWidth={1.75} /> Refresh</Button>
      </div>

      {totalLeads === 0 ? (
        <Card>
          <EmptyState
            icon={Columns3}
            title="Pipeline is empty"
            description="Run the Lead Hunter Agent or add a real estate prospect manually to populate the kanban board."
          />
        </Card>
      ) : (
        <div className="kanban">
          {stages.map((col) => (
            <div key={col.key} className="kanban-col">
              <div className="row-between" style={{ padding: '0 4px 8px' }}>
                <span style={{ fontWeight: 600, fontSize: 'var(--t-xs)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  {col.label}
                </span>
                <Badge tone={col.key === 'closed_won' || col.key === 'onboarded' ? 'accent' : 'neutral'}>{col.count}</Badge>
              </div>
              {col.leads.map((lead) => (
                <LeadCard key={lead.id} lead={lead} onSelect={openLead} />
              ))}
              {col.leads.length === 0 && (
                <p className="card-subtitle" style={{ textAlign: 'center', padding: '16px 8px' }}>No leads</p>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.company || 'Lead Details'}>
        {selected && (
          <form className="stack-2" onSubmit={saveLead}>
            <div className="row" style={{ gap: 12, color: 'var(--text-muted)', fontSize: 'var(--t-xs)' }}>
              {selected.email && <span className="row" style={{ gap: 4 }}><Mail size={13} /> {selected.email}</span>}
              {selected.phone && <span className="row" style={{ gap: 4 }}><Phone size={13} /> {selected.phone}</span>}
              {selected.website && <span className="row" style={{ gap: 4 }}><Globe size={13} /> {selected.website}</span>}
            </div>
            <Field label="Pipeline Stage">
              <select className="select" value={editStage} onChange={(e) => setEditStage(e.target.value)}>
                {ALL_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
            </Field>
            <Field label="Operator Notes">
              <textarea className="textarea" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
            </Field>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" onClick={() => setSelected(null)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
