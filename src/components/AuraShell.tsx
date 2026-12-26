'use client';

import { authHeaders, getClientAuthSession } from '@/lib/client-auth';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  Bot,
  BrainCircuit,
  CheckCheck,
  FlaskConical,
  Home,
  LayoutDashboard,
  MessageSquare,
  Mic,
  ScanLine,
  Search,
  Settings,
  ShieldAlert,
  Wrench,
  Hand,
} from 'lucide-react';
import AuraBrandLogo from './AuraBrandLogo';
import { DEFAULT_SETTINGS, type AuraSettings, type NotificationItem, type SmartDevice } from '@/lib/types';
import HomeView, { type AuraStats } from './views/HomeView';
import ChatView from './views/ChatView';
import VoiceView from './views/VoiceView';
import MemoryView from './views/MemoryView';
import KnowledgeView from './views/KnowledgeView';
import DigitalisationView from './views/DigitalisationView';
import VisualisationView from './views/VisualisationView';
import ToolsView from './views/ToolsView';
import AgentsTasksView from './views/AgentsTasksView';
import SecurityView from './views/SecurityView';
import SettingsView from './views/SettingsView';
import DashboardView from './views/DashboardView';
import ModelLabView from './views/ModelLabView';
import CommandPalette from './CommandPalette';
import SystemControlView from './views/SystemControlView';
import GestureControlView from './views/GestureControlView';
import { GestureRuntimeProvider } from './GestureRuntimeProvider';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'voice', label: 'Voice & Vault', icon: Mic },
  { id: 'digitalisation', label: 'Digitalisation', icon: ScanLine },
  { id: 'visualisation', label: 'Visualisation', icon: Activity },
  { id: 'memory', label: 'Memory', icon: BrainCircuit },
  { id: 'knowledge', label: 'Knowledge', icon: BookOpen },
  { id: 'tools', label: 'Tools', icon: Wrench },
  { id: 'model-lab', label: 'Model Lab', icon: FlaskConical },
  { id: 'agents', label: 'Agents & Tasks', icon: Bot },
  { id: 'security', label: 'Security', icon: ShieldAlert },
  { id: 'gesture', label: 'Gesture Control', icon: Hand },
  { id: 'settings', label: 'Settings', icon: Settings },
] as const;

export default function AuraShell() {
  const [activeView, setActiveView] = useState<string>('home');
  const [settings, setSettings] = useState<AuraSettings>({ ...DEFAULT_SETTINGS });
  const [stats, setStats] = useState<AuraStats | null>(null);
  const [devices, setDevices] = useState<SmartDevice[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [bellOpen, setBellOpen] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [toast, setToast] = useState<NotificationItem | null>(null);
  const [lastSeenNotifId, setLastSeenNotifId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [pendingVisionOpen, setPendingVisionOpen] = useState(false);
  const [backgroundWindows, setBackgroundWindows] = useState<{
    apps: Array<{ appId: string; appName: string; windows: Array<{ id: number; name: string; appId: string; focused: boolean }>; focused: boolean }>;
    count: number;
    lastUpdated: number;
  } | null>(null);
  const [backgroundProcesses, setBackgroundProcesses] = useState<{
    processes: Array<{ pid: number; label: string; appKey?: string; cpuPct: number; rssMb: number; user: string; state: string }>;
    software: Array<{ label: string; category: string; instances: number; cpuPct: number; rssMb: number; impact: string }>;
    visibleProcessCount: number;
    liveProcessCount: number;
    lastUpdated: number;
  } | null>(null);

  const showToast = useCallback((title: string, body: string) => {
    setToast({
      id: `toast-${Date.now()}`,
      title,
      body,
      kind: 'instant',
      sourceId: null,
      read: true,
      createdAt: new Date().toISOString(),
    });
    setTimeout(() => {
      setToast((cur) => (cur && cur.kind === 'instant' ? null : cur));
    }, 6000);
  }, []);

  const openView = useCallback((view: string, opts?: { vision?: boolean }) => {
    setActiveView(view);
    if (view === 'voice' && opts?.vision) setPendingVisionOpen(true);
  }, []);

  const activeViewRef = useRef(activeView);
  useEffect(() => {
    activeViewRef.current = activeView;
  }, [activeView]);

  // Gesture runtime / HUD navigation bridge: lets background gestures open views.
  useEffect(() => {
    const validViews = new Set<string>(NAV_ITEMS.map((n) => n.id));
    const onNavigate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ view?: string; vision?: boolean }>).detail;
      const view = detail?.view;
      if (!view || !validViews.has(view)) return;
      openView(view, detail?.vision ? { vision: true } : undefined);
    };
    const onToggleListen = () => {
      // If Voice & Vault is not mounted, open it and replay the toggle once its
      // listener is attached so single-clap listen mode works from any view.
      if (activeViewRef.current === 'voice') return;
      setActiveView('voice');
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('aura:voice:toggle-listen', { detail: { replay: true } }));
      }, 350);
    };
    window.addEventListener('aura:navigate', onNavigate);
    window.addEventListener('aura:voice:toggle-listen', onToggleListen);
    return () => {
      window.removeEventListener('aura:navigate', onNavigate);
      window.removeEventListener('aura:voice:toggle-listen', onToggleListen);
    };
  }, [openView]);

  const refreshStats = useCallback(async () => {
    const [stRes, devRes] = await Promise.all([fetch('/api/stats'), fetch('/api/devices')]);
    if (stRes.ok) {
      setStats((await stRes.json()) as AuraStats);
    }
    if (devRes.ok) {
      const dj = (await devRes.json()) as { devices: SmartDevice[] };
      setDevices(dj.devices || []);
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    const res = await fetch('/api/notifications');
    if (res.ok) {
      const json = (await res.json()) as { items: NotificationItem[]; unreadCount: number };
      const items = json.items || [];
      setNotifications(items);
      setUnreadCount(json.unreadCount || 0);

      if (items.length > 0 && !items[0].read && items[0].id !== lastSeenNotifId) {
        if (lastSeenNotifId !== null) {
          setToast(items[0]);
          setTimeout(() => setToast(null), 5000);
        }
        setLastSeenNotifId(items[0].id);
      } else if (items.length > 0 && lastSeenNotifId === null) {
        setLastSeenNotifId(items[0].id);
      }
    }
  }, [lastSeenNotifId]);

  useEffect(() => {
    void (async () => {
      const res = await fetch('/api/settings');
      if (res.ok) {
        const json = (await res.json()) as { settings: AuraSettings };
        setSettings(json.settings);
      }
      await refreshStats();
      await refreshNotifications();
    })();
  }, [refreshStats, refreshNotifications]);

  useEffect(() => {
    const timer = setInterval(() => {
      void refreshNotifications();
    }, 5000);
    return () => clearInterval(timer);
  }, [refreshNotifications]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Background scanning: keep window + process data fresh even when views are not open
  useEffect(() => {
    let mounted = true;
    const poll = async () => {
      if (!mounted) return;
      // Protected endpoint: only poll once the owner has a verified biometric session.
      if (!getClientAuthSession()) return;
      try {
        const [winRes, procRes] = await Promise.all([
          fetch('/api/tools/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders() },
            body: JSON.stringify({ tool: 'list_running_windows_by_app', args: {} }),
          }),
          fetch('/api/tools/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders() },
            body: JSON.stringify({ tool: 'list_running_processes', args: {} }),
          }),
        ]);
        if (winRes.ok) {
          const winJson = await winRes.json();
          if (winJson.ok) {
            setBackgroundWindows({
              apps: winJson.data?.apps || [],
              count: winJson.data?.count ?? 0,
              lastUpdated: Date.now(),
            });
          }
        }
        if (procRes.ok) {
          const procJson = await procRes.json();
          if (procJson.ok) {
            setBackgroundProcesses({
              processes: procJson.data?.runningProcesses || [],
              software: procJson.data?.software || [],
              visibleProcessCount: procJson.data?.visibleProcessCount ?? 0,
              liveProcessCount: procJson.data?.liveProcessCount ?? 0,
              lastUpdated: Date.now(),
            });
          }
        }
      } catch {
        // ignore background poll errors
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 5000);
    return () => { mounted = false; clearInterval(timer); };
  }, []);

  const updateSettings = async (patch: Partial<AuraSettings>) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const json = (await res.json()) as { settings: AuraSettings };
      setSettings(json.settings);
      void refreshStats();
    }
  };

  const toggleDevice = async (deviceId: string) => {
    await fetch('/api/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, action: 'toggle' }),
    });
    await refreshStats();
  };

  const markAllRead = async () => {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    await refreshNotifications();
  };

  return (
    <GestureRuntimeProvider>
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="glass-panel w-full shrink-0 border-b md:w-60 md:border-b-0 md:border-r border-slate-800/80 p-4 flex flex-col justify-between">
        <div>
          <div className="px-1 pb-5">
            <AuraBrandLogo status="ONLINE" />
          </div>

          <nav className="grid grid-cols-3 gap-1 md:grid-cols-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveView(item.id)}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                      : 'text-slate-400 hover:bg-slate-900/60 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden md:block mt-6 rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-[11px] text-slate-400 space-y-1">
          <p className="font-semibold text-slate-200">Runtime Status</p>
          <p className="truncate">Model: {stats?.model || '...'}</p>
          <p>Mode: {settings.mode}</p>
          <p>Register: {settings.language.toUpperCase()} / {settings.tone}</p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="glass-panel sticky top-0 z-20 flex items-center justify-between border-b border-slate-800/80 px-6 py-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold capitalize text-white">
              {NAV_ITEMS.find((n) => n.id === activeView)?.label || 'Home'}
            </h2>
            <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-medium text-indigo-300">
              {settings.mode}
            </span>
            <span className="hidden sm:inline-block rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
              {settings.language.toUpperCase()} &middot; {settings.tone}
            </span>
          </div>

          <div className="relative flex items-center gap-2">
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-400 transition hover:border-indigo-500/50 hover:text-slate-200 sm:inline-flex"
              aria-label="Open command palette"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Command…</span>
              <kbd className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-400">
                Ctrl K
              </kbd>
            </button>
            <button
              onClick={() => setPaletteOpen(true)}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-2 text-slate-300 hover:border-indigo-500/50 sm:hidden"
              aria-label="Open command palette"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              onClick={() => setBellOpen((o) => !o)}
              className="relative rounded-xl border border-slate-800 bg-slate-900/70 p-2 text-slate-300 hover:border-indigo-500/50"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {bellOpen && (
              <div className="glass-elevated absolute right-0 top-12 z-30 w-80 rounded-2xl p-4 shadow-2xl">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <span className="text-xs font-semibold text-white">Notifications</span>
                  <button
                    onClick={() => void markAllRead()}
                    className="inline-flex items-center gap-1 text-[11px] text-indigo-300 hover:text-indigo-200"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark read
                  </button>
                </div>
                <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500">No notifications yet.</p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-2.5 text-xs ${
                          n.read
                            ? 'border-slate-800 bg-slate-900/40 text-slate-400'
                            : 'border-indigo-500/30 bg-indigo-500/10 text-slate-200'
                        }`}
                      >
                        <p className="font-semibold">{n.title}</p>
                        <p className="mt-0.5 text-[11px]">{n.body}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6">
          {activeView === 'home' && (
            <HomeView
              stats={stats}
              settings={settings}
              devices={devices}
              onNavigate={openView}
              onQuickPrompt={(p) => {
                setPendingPrompt(p);
                setActiveView('chat');
              }}
              onToggleDevice={(id) => void toggleDevice(id)}
            />
          )}
          {activeView === 'chat' && (
            <ChatView
              settings={settings}
              onUpdateSettings={updateSettings}
              pendingPrompt={pendingPrompt}
              onConsumePendingPrompt={() => setPendingPrompt(null)}
              onRefreshStats={() => void refreshStats()}
              onOpenView={openView}
            />
          )}
          {activeView === 'voice' && (
            <VoiceView
              settings={settings}
              onUpdateSettings={updateSettings}
              onRefreshStats={() => void refreshStats()}
              openVisionRequest={pendingVisionOpen}
              onConsumeVisionRequest={() => setPendingVisionOpen(false)}
            />
          )}
          {activeView === 'dashboard' && <DashboardView onRefreshStats={() => void refreshStats()} />}
          {activeView === 'digitalisation' && <DigitalisationView onRefreshStats={() => void refreshStats()} />}
          {activeView === 'visualisation' && <VisualisationView />}
          {activeView === 'memory' && <MemoryView onRefreshStats={() => void refreshStats()} />}
          {activeView === 'knowledge' && <KnowledgeView onRefreshStats={() => void refreshStats()} />}
          {activeView === 'tools' && <ToolsView />}
          {activeView === 'model-lab' && <ModelLabView onOpenView={openView} />}
          {activeView === 'agents' && <AgentsTasksView onRefreshStats={() => void refreshStats()} />}
          {activeView === 'security' && <SecurityView onRefreshStats={() => void refreshStats()} />}
          {activeView === 'gesture' && (
            <div className="space-y-6">
              <GestureControlView />
              {/* System Control is embedded below Gesture Control (not a separate
                  sidebar item); double-clap toggles its process panel. */}
              <SystemControlView
                backgroundApps={backgroundWindows?.apps ?? null}
                backgroundProcesses={backgroundProcesses ?? null}
              />
            </div>
          )}
          {activeView === 'settings' && (
            <SettingsView settings={settings} onUpdateSettings={updateSettings} />
          )}
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        navItems={NAV_ITEMS.map((n) => ({ id: n.id, label: n.label }))}
        settings={settings}
        onUpdateSettings={updateSettings}
        onOpenView={openView}
        onToast={showToast}
      />

      {toast && (
        <div className="glass-elevated fixed bottom-5 right-5 z-40 max-w-sm rounded-2xl border border-indigo-500/40 p-4 shadow-2xl">
          <p className="text-xs font-semibold text-indigo-300">{toast.title}</p>
          <p className="mt-1 text-xs text-slate-200">{toast.body}</p>
        </div>
      )}
    </div>
    </GestureRuntimeProvider>
  );
}
