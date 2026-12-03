import { useState, useRef, useEffect, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './lib/api';
import type { PlayerResponse } from './lib/api';
import { AppShell, useModuleAccess } from './components/AppShell';
import { QuickCapture } from './components/QuickCapture';
import { LoginScreen } from './components/LoginScreen';
import { TodayView } from './components/TodayView';
import { HabitsView } from './components/HabitsView';
import { StreetCredView } from './components/StreetCredView';
import { OperationsView } from './components/OperationsView';
import { MediaView } from './components/MediaView';
import { HealthView } from './components/HealthView';
import { NpcsView } from './components/NpcsView';
import { ShopView } from './components/ShopView';
import { BossesView } from './components/BossesView';
import { HandlerView } from './components/HandlerView';
import { CalibrationView } from './components/CalibrationView';
import { SteamView } from './components/SteamView';
import { FocusView } from './components/FocusView';
import type { FocusSeed } from './components/FocusView';
import { LevelUpOverlay } from './components/LevelUpOverlay';
import type { SettingsResponse } from './lib/api';
import { useAuth } from './context/AuthContext';

function App() {
  const { isAuthed, loading } = useAuth();

  // Brief splash while we probe /me on mount. Tiny and themed.
  if (loading) {
    return (
      <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-faint)', letterSpacing: '0.1em' }}>
          BOOTING<span className="cursor-blink">_</span>
        </div>
      </div>
    );
  }
  if (!isAuthed) return <LoginScreen />;

  return <HubApp />;
}

function HubApp() {
  const [activeTab, setActiveTab] = useState('today');
  // Module access (server-enforced by requireModule; this trims the chrome and
  // guards the tab so a hidden one cannot be reached by any setActiveTab path).
  const access = useModuleAccess();
  const guardTab = useCallback(
    (id: string) => (access.ready && !access.visibleTabIds.has(id) ? 'today' : id),
    [access],
  );
  // Render-time guard: whatever the state holds, a hidden tab renders as Today.
  const tab = guardTab(activeTab);
  // Setter-time guard for the nav, the bell and TodayView's onNavigate.
  const navigate = useCallback((id: string) => setActiveTab(guardTab(id)), [guardTab]);

  // FOCUS CHAMBER (JACK IN): when open, FocusView replaces the whole shell
  // (distraction-free). A run left active in localStorage (reload mid-run)
  // re-opens the chamber on mount; FocusView resumes the clock from it.
  const [focusOpen, setFocusOpen] = useState(() => localStorage.getItem('qm-focus-active') != null);
  const [focusSeed, setFocusSeed] = useState<FocusSeed | null>(null);
  const openFocus = (seed: FocusSeed | null = null) => {
    setFocusSeed(seed);
    setFocusOpen(true);
  };

  // Quick-capture (one-off chore) — topbar "+" or the global "C" hotkey.
  const [quickOpen, setQuickOpen] = useState(false);
  useEffect(() => {
    const isEditable = (el: EventTarget | null) => {
      const node = el as HTMLElement | null;
      if (!node || !node.tagName) return false;
      return node.tagName === 'INPUT' || node.tagName === 'TEXTAREA'
        || node.tagName === 'SELECT' || node.isContentEditable;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== 'c' && e.key !== 'C') return;
      if (isEditable(e.target)) return;
      if (!access.quickAdd) return;
      e.preventDefault();
      setQuickOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [access.quickAdd]);

  // Player snapshot (shared via react-query cache with TodayView/Shop/etc.).
  // We read it here only to apply the equipped cosmetic theme to the whole
  // app: setting data-theme on <html> swaps the neon palette in index.css.
  const playerQuery = useQuery({
    queryKey: ['player'],
    queryFn: () => api.get<PlayerResponse>('/api/player').then(r => r.player),
  });
  const equippedTheme = playerQuery.data?.equippedTheme ?? null;
  // OS shell (Night Market v2): a deep interface rewire applied as
  // <html data-shell>. Shells LOCK the palette (index.css puts their var
  // blocks after every [data-theme]), so the equipped skin is ignored
  // while a non-default shell is booted — per the design handoff.
  const equippedShell = playerQuery.data?.equippedShell ?? null;
  const energyTier = playerQuery.data?.energy?.tier ?? null;
  const themeInitRef = useRef(false);
  useEffect(() => {
    const el = document.documentElement;
    if (equippedTheme) el.dataset.theme = equippedTheme;
    else delete el.dataset.theme;
    if (equippedShell) el.dataset.shell = equippedShell;
    else delete el.dataset.shell;
    // Theme/shell-equip pulse (design handoff): a ~450ms global color
    // transition so the reskin sweeps rather than snaps. Skipped on mount.
    if (themeInitRef.current) {
      el.classList.add('theming');
      const t = setTimeout(() => el.classList.remove('theming'), 450);
      return () => { clearTimeout(t); el.classList.remove('theming'); };
    }
    themeInitRef.current = true;
  }, [equippedTheme, equippedShell]);
  useEffect(() => {
    const el = document.documentElement;
    // World mechanics: a low battery visibly dims the UI (index.css).
    if (energyTier) el.dataset.energy = energyTier;
    else delete el.dataset.energy;
  }, [energyTier]);

  // Night Market display-font pack applies as a data attribute (index.css
  // ships a [data-font] block per pack). Visual FX are no longer a data-fx
  // attribute: the v2 system is STACKABLE component overlays rendered by
  // AppShell (FxOverlays.tsx) from PlayerSnapshot.fxActive.
  const equippedFont = playerQuery.data?.equippedFont ?? null;
  useEffect(() => {
    const el = document.documentElement;
    if (equippedFont) el.dataset.font = equippedFont;
    else delete el.dataset.font;
    // One-time cleanup: drop any stale data-fx left by the legacy system.
    delete el.dataset.fx;
  }, [equippedFont]);

  // Night City display calibration: apply the per-user CRT knobs as CSS vars
  // on the root. CRT % fans out to the scanline/sweep alphas (handoff formula).
  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<SettingsResponse>('/api/settings').then(r => r.settings),
    staleTime: 5 * 60_000,
  });
  useEffect(() => {
    const s = settingsQuery.data;
    if (!s) return;
    const el = document.documentElement;
    el.style.setProperty('--cut', `${s.displayCut}px`);
    el.style.setProperty('--cut-sm', `${Math.round(s.displayCut * 0.56)}px`);
    el.style.setProperty('--chroma', `${s.displayChroma}px`);
    el.style.setProperty('--scan-a', String((s.displayCrt / 100) * 0.035));
    el.style.setProperty('--sweep-a', String((s.displayCrt / 100) * 0.14));
  }, [settingsQuery.data]);

  const renderTabContent = () => {
    switch (tab) {
      // --- Life-hub tabs ---
      case 'today':
        return <TodayView onJackIn={openFocus} onNavigate={navigate} />;

      case 'habits':
        return <HabitsView />;

      case 'health':
        return <HealthView />;

      case 'operations':
        return <OperationsView />;

      case 'media':
        return <MediaView onJackIn={openFocus} />;

      case 'social':
        return <NpcsView />;

      case 'steam':
        return <SteamView />;

      case 'progress':
        return <StreetCredView />;

      case 'shop':
        return <ShopView />;

      case 'bosses':
        return <BossesView />;

      case 'handler':
        return <HandlerView />;

      case 'calibration':
        return <CalibrationView restricted={access.restricted} />;

      default:
        return null;
    }
  };

  // Distraction-free deep work: the chamber replaces the entire shell.
  if (focusOpen) {
    return (
      <FocusView
        seed={focusSeed}
        onExit={() => { setFocusOpen(false); setFocusSeed(null); }}
      />
    );
  }

  return (
    <AppShell
      activeTab={tab}
      access={access}
      onTabChange={navigate}
      onJackIn={() => openFocus(null)}
      onQuickAdd={() => setQuickOpen(true)}
    >
      {/* Keyed by screen so the entrance stagger re-runs on every nav. */}
      <div key={tab} className="qm-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {renderTabContent()}
      </div>

      <LevelUpOverlay />

      <QuickCapture
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        onAdded={() => setActiveTab('today')}
      />

    </AppShell>
  );
}

export default App;
