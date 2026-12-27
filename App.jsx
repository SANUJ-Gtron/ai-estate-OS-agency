import React, { useEffect, useState, useCallback, lazy, Suspense } from 'react';
import {
  LayoutDashboard, Columns3, Radar, Send, MessageSquare, IndianRupee,
  FileCheck2, ShieldAlert, Bot, Wallet, ClipboardCheck, Settings as SettingsIcon,
  Sun, Moon, LogOut, Menu, Building2
} from 'lucide-react';
import { apiFetch } from './api.js';
import { Button, Badge, Field, ToastStack } from './components/ui.jsx';

const CommandCenter = lazy(() => import('./views/CommandCenter.jsx'));
const Pipeline = lazy(() => import('./views/Pipeline.jsx'));
const LeadHunter = lazy(() => import('./views/LeadHunter.jsx'));
const Marketing = lazy(() => import('./views/Marketing.jsx'));
const Conversations = lazy(() => import('./views/Conversations.jsx'));
const Pricing = lazy(() => import('./views/Pricing.jsx'));
const Deals = lazy(() => import('./views/Deals.jsx'));
const Exceptions = lazy(() => import('./views/Exceptions.jsx'));
const Agents = lazy(() => import('./views/Agents.jsx'));
const BudgetGuard = lazy(() => import('./views/BudgetGuard.jsx'));
const LaunchChecklist = lazy(() => import('./views/LaunchChecklist.jsx'));
const Settings = lazy(() => import('./views/Settings.jsx'));

const NAV_GROUPS = [
  {
    label: 'Acquisition',
    items: [
      { id: 'overview', label: 'Command Center', icon: LayoutDashboard },
      { id: 'pipeline', label: 'Pipeline', icon: Columns3 },
      { id: 'lead_hunter', label: 'Lead Hunter', icon: Radar },
      { id: 'marketing', label: 'Marketing', icon: Send },
      { id: 'conversations', label: 'Conversations', icon: MessageSquare }
    ]
  },
  {
    label: 'Revenue & Closing',
    items: [
      { id: 'pricing', label: 'Pricing Control', icon: IndianRupee },
      { id: 'deals', label: 'Deals & Contracts', icon: FileCheck2 },
      { id: 'exceptions', label: 'Exceptions', icon: ShieldAlert }
    ]
  },
  {
    label: 'Operations',
    items: [
      { id: 'agents', label: 'Agents & Logs', icon: Bot },
      { id: 'budget', label: 'Budget Guard', icon: Wallet },
      { id: 'launch', label: 'Launch Checklist', icon: ClipboardCheck },
      { id: 'settings', label: 'Settings', icon: SettingsIcon }
    ]
  }
];

function AuthGate({ setupRequired, onAuthenticated }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const path = setupRequired ? '/api/auth/setup' : '/api/auth/login';
      const payload = setupRequired ? { name, email, password } : { email, password };
      const res = await apiFetch(path, { method: 'POST', body: payload });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand" style={{ padding: 0 }}>
          <div className="brand-mark"><Building2 size={18} strokeWidth={1.75} /></div>
          <div>
            <div className="brand-title">Real Estate Acquisition OS</div>
            <div className="brand-sub">{setupRequired ? 'First-Run Owner Setup' : 'Operator Sign In'}</div>
          </div>
        </div>
        {error && (
          <div className="wf-detail" style={{ borderColor: 'var(--danger-border)', background: 'var(--danger-soft)', color: 'var(--danger)' }}>
            {error}
          </div>
        )}
        {setupRequired && (
          <Field label="Owner Full Name">
            <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Founder Name" />
          </Field>
        )}
        <Field label="Email Address">
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="founder@yourdomain.in" />
        </Field>
        <Field label={setupRequired ? 'Password (min 12 characters)' : 'Password'}>
          <input className="input" type="password" required minLength={setupRequired ? 12 : 1} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Please wait...' : setupRequired ? 'Create Owner Account' : 'Sign In'}
        </Button>
      </form>
    </div>
  );
}

export default function App() {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('reaos_theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [authState, setAuthState] = useState({ loading: true, setupRequired: false, user: null, error: '' });
  const [view, setView] = useState('overview');
  const [mode, setMode] = useState('dry_run');
  const [menuOpen, setMenuOpen] = useState(false);
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('reaos_theme', theme);
  }, [theme]);

  const notify = useCallback((message, tone = 'ok') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const checkAuth = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/status');
      setAuthState({ loading: false, setupRequired: res.setupRequired, user: res.user, error: '' });
    } catch (err) {
      setAuthState({ loading: false, setupRequired: false, user: null, error: err.message });
    }
  }, []);

  useEffect(() => { checkAuth(); }, [checkAuth]);

  async function logout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', body: {} });
    } finally {
      setAuthState((s) => ({ ...s, user: null }));
    }
  }

  if (authState.loading) {
    return <div className="auth-page"><div className="card">Initializing Acquisition OS...</div></div>;
  }

  if (authState.error) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <h3>Backend Unavailable</h3>
          <p className="card-subtitle">{authState.error}</p>
          <Button variant="primary" onClick={checkAuth}>Retry Connection</Button>
        </div>
      </div>
    );
  }

  if (!authState.user) {
    return (
      <AuthGate
        setupRequired={authState.setupRequired}
        onAuthenticated={(user) => setAuthState({ loading: false, setupRequired: false, user, error: '' })}
      />
    );
  }

  const allNavItems = NAV_GROUPS.flatMap((g) => g.items);
  const currentTitle = allNavItems.find((i) => i.id === view)?.label || 'Command Center';

  return (
    <div className="shell">
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Building2 size={18} strokeWidth={1.75} /></div>
          <div>
            <div className="brand-title">Acquisition OS</div>
            <div className="brand-sub">Global Real Estate v4</div>
          </div>
        </div>

        {NAV_GROUPS.map((group) => (
          <nav key={group.label} className="nav-group" aria-label={group.label}>
            <div className="nav-group-label">{group.label}</div>
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${view === item.id ? 'active' : ''}`}
                  onClick={() => { setView(item.id); setMenuOpen(false); }}
                >
                  <Icon size={16} strokeWidth={1.75} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        ))}
      </aside>

      <div className="main-col">
        <header className="topbar">
          <div className="topbar-left">
            <Button variant="ghost" size="sm" className="mobile-menu-btn" onClick={() => setMenuOpen((o) => !o)} aria-label="Toggle navigation">
              <Menu size={18} strokeWidth={1.75} />
            </Button>
            <h4>{currentTitle}</h4>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              onClick={() => setView('settings')}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
              title="Click to configure Live / Dry-Run execution mode"
            >
              <Badge tone={mode === 'live' ? 'solid' : 'warn'}>
                {mode === 'live' ? 'LIVE AUTONOMOUS' : 'DRY-RUN MODE'}
              </Badge>
            </button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun size={16} strokeWidth={1.75} /> : <Moon size={16} strokeWidth={1.75} />}
            </Button>

            <span className="card-subtitle" style={{ display: 'inline-block' }}>{authState.user.email}</span>

            <Button variant="ghost" size="sm" onClick={logout} aria-label="Sign out">
              <LogOut size={16} strokeWidth={1.75} />
            </Button>
          </div>
        </header>

        <main className="page" key={view}>
          <Suspense fallback={<div className="card">Loading view...</div>}>
            {view === 'overview' && <CommandCenter onNavigate={setView} onModeSync={setMode} notify={notify} />}
            {view === 'pipeline' && <Pipeline notify={notify} />}
            {view === 'lead_hunter' && <LeadHunter notify={notify} />}
            {view === 'marketing' && <Marketing notify={notify} />}
            {view === 'conversations' && <Conversations notify={notify} />}
            {view === 'pricing' && <Pricing notify={notify} />}
            {view === 'deals' && <Deals notify={notify} />}
            {view === 'exceptions' && <Exceptions notify={notify} />}
            {view === 'agents' && <Agents notify={notify} />}
            {view === 'budget' && <BudgetGuard notify={notify} />}
            {view === 'launch' && <LaunchChecklist onNavigate={setView} notify={notify} />}
            {view === 'settings' && <Settings onModeSync={setMode} notify={notify} />}
          </Suspense>
        </main>
      </div>

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </div>
  );
}
