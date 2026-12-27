import React from 'react';
import { X } from 'lucide-react';

export function Button({ variant = 'default', size = 'md', className = '', children, ...props }) {
  const cls = [
    'btn',
    variant === 'primary' ? 'btn-primary' : '',
    variant === 'danger' ? 'btn-danger' : '',
    variant === 'ghost' ? 'btn-ghost' : '',
    size === 'sm' ? 'btn-sm' : '',
    className
  ].filter(Boolean).join(' ');
  return <button className={cls} {...props}>{children}</button>;
}

export function Card({ title, subtitle, action, className = '', children }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="card-header">
          <div>
            {title && <h4>{title}</h4>}
            {subtitle && <p className="card-subtitle">{subtitle}</p>}
          </div>
          {action && <div>{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Badge({ tone = 'neutral', children }) {
  const map = {
    neutral: 'badge',
    accent: 'badge badge-accent',
    solid: 'badge badge-solid-accent',
    warn: 'badge badge-warn',
    danger: 'badge badge-danger'
  };
  return <span className={map[tone] || 'badge'}>{children}</span>;
}

export function Kpi({ label, value, sub, icon: Icon }) {
  return (
    <div className="card kpi-card">
      <div className="kpi-label">
        <span>{label}</span>
        {Icon && <Icon size={16} strokeWidth={1.75} style={{ color: 'var(--accent)' }} />}
      </div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`toggle ${checked ? 'on' : ''}`}
    >
      <span className="toggle-knob" />
    </button>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="card-subtitle">{hint}</span>}
    </label>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="empty-state">
      {Icon && (
        <div className="empty-icon">
          <Icon size={22} strokeWidth={1.75} />
        </div>
      )}
      <div className="stack-2" style={{ gap: '4px' }}>
        <h4>{title}</h4>
        <p style={{ fontSize: 'var(--t-sm)', maxWidth: 420 }}>{description}</p>
      </div>
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children }) {
  if (!open) return null;
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="row-between">
          <h3>{title}</h3>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close modal">
            <X size={16} strokeWidth={1.75} />
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ToastStack({ toasts, onDismiss }) {
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone || ''}`}>
          <span>{t.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            style={{ background: 'none', border: 'none', color: 'var(--text-subtle)', cursor: 'pointer', padding: 0 }}
            aria-label="Dismiss notification"
          >
            <X size={14} strokeWidth={1.75} />
          </button>
        </div>
      ))}
    </div>
  );
}
