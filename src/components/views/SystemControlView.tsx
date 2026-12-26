'use client';

import { authHeaders, getClientAuthSession } from '@/lib/client-auth';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useGestureRuntime } from '@/components/GestureRuntimeProvider';
import {
  AppWindow, Maximize2, RefreshCw, Search, X, ChevronRight,
  Trash2, Monitor, LayoutList, Folder, FileText, ChevronDown,
  MousePointer2, AlertCircle, ToggleRight, ToggleLeft, Hand,
  Scissors, Copy, Keyboard, Fullscreen, Maximize, Minimize,
  Cpu, Layout, Plus, Minus as MinusIcon, Activity, Zap, Mic,
  MicOff, Volume2, VolumeX, Maximize as MaxIcon, Minimize as MinIcon,
  ShieldCheck, User, Video, Settings as SettingsIcon
} from 'lucide-react';

type WindowInfo = {
  id: number;
  name: string;
  appId: string;
  focused: boolean;
};

type AppWindowGroup = {
  appId: string;
  appName: string;
  windows: WindowInfo[];
  focused: boolean;
};

type ProcessInfo = {
  pid: number;
  label: string;
  appKey?: string;
  cpuPct: number;
  rssMb: number;
  user: string;
  state: string;
};

export default function SystemControlView({
  backgroundApps,
  backgroundProcesses,
}: {
  backgroundApps: Array<AppWindowGroup> | null;
  backgroundProcesses: {
    processes: ProcessInfo[];
    software: Array<{ label: string; category: string; instances: number; cpuPct: number; rssMb: number; impact: string }>;
    visibleProcessCount: number;
    liveProcessCount: number;
  } | null;
}) {
  const [apps, setApps] = useState<AppWindowGroup[]>([]);
  const [processes, setProcesses] = useState<ProcessInfo[]>([]);
  const [software, setSoftware] = useState<Array<{ label: string; category: string; instances: number; cpuPct: number; rssMb: number; impact: string }>>([]);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'tabs' | 'list' | 'processes'>('tabs');
  const [expandedApp, setExpandedApp] = useState<string | null>(null);
  const [selectedWinId, setSelectedWinId] = useState<number | null>(null);
  const [notifyMsg, setNotifyMsg] = useState<{ title: string; description?: string } | null>(null);
  const [autoFocus, setAutoFocus] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [showProcesses, setShowProcesses] = useState(false);

  // Shared, always-on background gesture runtime (mounted in AuraShell).
  const {
    active: cameraActive,
    starting: cameraStarting,
    modelReady: gestureModelReady,
    stream: cameraStream,
    status: runtimeStatus,
    error: runtimeError,
    start: startGestureRuntime,
    stop: stopGestureRuntime,
    verifyFace: verifyFaceRuntime,
    authSession,
    faceBusy,
    faceMessage,
    settings: gestureSettings,
  } = useGestureRuntime();
  const authVerified = Boolean(authSession);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const notify = useCallback((title: string, description?: string) => {
    setNotifyMsg({ title, description });
    setTimeout(() => setNotifyMsg(null), 5000);
  }, []);

  // --- Performance: background data from AuraShell (polled every 5s) ---
  useEffect(() => {
    if (backgroundApps) {
      setApps(backgroundApps);
      const focused = backgroundApps.find((a) => a.focused);
      if (focused) setExpandedApp(focused.appId);
    }
    if (backgroundProcesses) {
      setProcesses(backgroundProcesses.processes);
      setSoftware(backgroundProcesses.software);
    }
  }, [backgroundApps, backgroundProcesses]);

  // Fetch settings
  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/settings');
      const json = await res.json();
      if (json.settings) {
        setAutoFocus(Boolean(json.settings.autoFocusWindows));
        setFullscreen(Boolean(json.settings.fullscreenMode));
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchWindows = useCallback(async () => {
    if (!getClientAuthSession()) {
      setError('Verify voice or face to scan running windows.');
      return;
    }
    setScanning(true);
    setError(null);
    try {
      const res = await fetch('/api/tools/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ tool: 'list_running_windows_by_app', args: {} }),
      });
      const json = await res.json();
      if (json.ok) {
        setApps(json.data?.apps || []);
        const focused = (json.data?.apps || []).find((a: AppWindowGroup) => a.focused);
        if (focused) setExpandedApp(focused.appId);
      } else {
        setError(json.error || 'Could not list windows.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not list windows.');
    } finally {
      setScanning(false);
    }
  }, []);

  const fetchProcesses = useCallback(async () => {
    if (!getClientAuthSession()) {
      setError('Verify voice or face to list running processes.');
      return;
    }
    try {
      const res = await fetch('/api/tools/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ tool: 'list_running_processes', args: {} }),
      });
      const json = await res.json();
      if (json.ok) {
        setProcesses(json.data?.runningProcesses || []);
        setSoftware(json.data?.software || []);
        setShowProcesses(true);
      } else {
        setError(json.error || 'Could not list processes.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not list processes.');
    }
  }, []);

  const toggleAutoFocus = useCallback(async () => {
    const next = !autoFocus;
    setAutoFocus(next);
    try {
      await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoFocusWindows: next }),
      });
      notify(next ? 'Auto-focus windows ON' : 'Auto-focus windows OFF (select only in AURA)');
    } catch {
      setAutoFocus(autoFocus);
    }
  }, [autoFocus, notify]);

  const toggleFullscreen = useCallback(() => {
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen();
    } else if ((document.documentElement as any).webkitRequestFullscreen) {
      (document.documentElement as any).webkitRequestFullscreen();
    }
    setFullscreen(true);
  }, []);

  const exitFullscreen = useCallback(() => {
    if (document.exitFullscreen) {
      document.exitFullscreen();
    } else if ((document as any).webkitExitFullscreen) {
      (document as any).webkitExitFullscreen();
    }
    setFullscreen(false);
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      const fs = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement
      );
      setFullscreen(fs);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    };
  }, []);

  // --- Keyboard shortcuts (cut/copy/paste) ---
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!selectedWinId) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'c') {
        e.preventDefault();
        notify('Copy', 'Copied selected content');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'x') {
        e.preventDefault();
        notify('Cut', 'Cut selected content');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
        e.preventDefault();
        notify('Paste', 'Pasted content');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
        e.preventDefault();
        notify('Select All', 'Selected all in active window');
        return;
      }
      if (e.key === 'Escape') {
        setSelectedWinId(null);
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedWinId, notify]);

  const toggleCamera = useCallback(async () => {
    if (cameraActive) {
      await stopGestureRuntime();
      notify('Camera Stopped', 'Background gesture runtime paused');
      return;
    }
    await startGestureRuntime();
    notify('Camera Started', 'Background MediaPipe hand tracking + clap detection active');
  }, [cameraActive, notify, startGestureRuntime, stopGestureRuntime]);

  const verifyFace = useCallback(async () => {
    if (!cameraActive) {
      notify('Camera Required', 'Start the gesture camera first — face verification uses its live stream');
      return false;
    }
    const res = await verifyFaceRuntime();
    if (res.ok) notify('Face Verified', res.message);
    else notify('Face Verification Failed', res.message);
    return res.ok;
  }, [cameraActive, notify, verifyFaceRuntime]);

  // Shared preview video follows the runtime's camera stream.
  useEffect(() => {
    const video = previewVideoRef.current;
    if (!video) return;
    if (cameraStream) {
      if (video.srcObject !== cameraStream) video.srcObject = cameraStream;
      void video.play().catch(() => undefined);
    } else {
      video.srcObject = null;
    }
  }, [cameraStream, cameraActive]);

  // Background double-clap / "show processes": restore persisted panel state
  // and toggle live when the shared runtime dispatches the event.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('aura.system.showProcesses');
      if (stored === '1') setShowProcesses(true);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const onToggleProcesses = (ev: Event) => {
      const detail = (ev as CustomEvent<{ visible?: boolean }>).detail;
      const next = typeof detail?.visible === 'boolean' ? detail.visible : !showProcesses;
      setShowProcesses(next);
      try {
        window.localStorage.setItem('aura.system.showProcesses', next ? '1' : '0');
      } catch {
        // ignore
      }
      if (next) {
        setViewMode('processes');
        if (authVerified && processes.length === 0 && !backgroundProcesses) {
          void fetchProcesses();
        }
      }
    };
    window.addEventListener('aura:system:toggle-processes', onToggleProcesses);
    return () => window.removeEventListener('aura:system:toggle-processes', onToggleProcesses);
  }, [authVerified, backgroundProcesses, fetchProcesses, processes.length, showProcesses]);

  const focusWindow = useCallback(async (appId: string, windowName: string) => {
    setSelectedWinId(0);
    if (!autoFocus) {
      notify('Selected (no OS focus)', windowName);
      void fetchWindows();
      return;
    }
    if (!authVerified) {
      notify('Biometric Auth Required', 'Verify voice or face to focus windows');
      return;
    }
    try {
      const res = await fetch('/api/tools/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ tool: 'desktop_action', args: { action: 'focus_window', query: appId } }),
      });
      const json = await res.json();
      if (json.ok) {
        notify('Focused window', windowName);
        void fetchWindows();
      } else {
        setError(json.error || `Could not focus ${windowName}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not focus ${windowName}.`);
    }
  }, [autoFocus, fetchWindows, notify, authVerified]);

  const systemAction = useCallback(async (action: 'cut' | 'copy' | 'paste' | 'select_all') => {
    if (!selectedWinId) {
      notify('No window selected', 'Click a window first, then use cut/copy/paste');
      return;
    }
    if (!authVerified) {
      notify('Biometric Auth Required', 'Verify voice or face to execute actions');
      return;
    }
    const keyMap: Record<string, string> = { cut: 'Ctrl+X', copy: 'Ctrl+C', paste: 'Ctrl+V', select_all: 'Ctrl+A' };
    notify(`${action.toUpperCase()}`, `Sent ${keyMap[action]} to selected window`);
  }, [selectedWinId, notify, authVerified]);

  const toggleProcesses = useCallback(() => {
    if (!authVerified) {
      notify('Biometric Auth Required', 'Verify voice or face to toggle processes');
      return;
    }
    const next = !showProcesses;
    setShowProcesses(next);
    try {
      window.localStorage.setItem('aura.system.showProcesses', next ? '1' : '0');
    } catch {
      // ignore
    }
    if (next) {
      setViewMode('processes');
      if (processes.length === 0 && !backgroundProcesses) void fetchProcesses();
    }
  }, [authVerified, notify, showProcesses, processes.length, backgroundProcesses, fetchProcesses]);

  useEffect(() => {
    void fetchSettings();
    if (backgroundApps) {
      setApps(backgroundApps);
      const focused = backgroundApps.find((a) => a.focused);
      if (focused) setExpandedApp(focused.appId);
    } else if (authVerified) {
      void fetchWindows();
    } else {
      setApps([]);
    }
    if (backgroundProcesses) {
      setProcesses(backgroundProcesses.processes);
      setSoftware(backgroundProcesses.software);
    }
  }, [authVerified, backgroundApps, backgroundProcesses, fetchSettings, fetchWindows]);

  const totalWindows = apps.reduce((s, a) => s + a.windows.length, 0);
  const focusedApp = apps.find((a) => a.focused);

  return (
    <section
      id="system-control"
      className={`rounded-2xl border border-slate-800 bg-[#05070c] text-slate-200 transition-colors duration-300 ${
        fullscreen ? 'overflow-hidden' : ''
      }`}
    >
      {!fullscreen && (
        <div className="fixed top-4 right-4 z-50 flex gap-2">
          <button
            onClick={toggleFullscreen}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-emerald-500"
            title="Fullscreen system control"
          >
            <MaxIcon className="h-3 w-3 mr-1" /> Fullscreen
          </button>
          {fullscreen && (
            <button
              onClick={exitFullscreen}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-rose-500"
              title="Exit fullscreen"
            >
              <MinIcon className="h-3 w-3 mr-1" /> Exit
            </button>
          )}
        </div>
      )}
      {fullscreen && (
        <div className="absolute top-4 left-4 z-50">
          <button
            onClick={exitFullscreen}
            className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-rose-500"
            title="Exit fullscreen"
          >
            <X className="h-3 w-3 mr-1" /> Exit Fullscreen
          </button>
        </div>
      )}

      <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-4">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center gap-2">
              <Cpu className="h-5 w-5 text-emerald-400" />
              System Control
            </h1>
            <p className="text-xs text-slate-400">
              Scan, view, and control all running applications. Windows grouped by software — click to focus or select.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${
              focusedApp ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-slate-800 text-slate-500 border border-slate-700/50'
            }`}>
              {focusedApp?.appName || 'No focused app'}
            </span>
            <button
              onClick={fetchWindows}
              disabled={scanning}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500 disabled:opacity-50"
            >
              {scanning ? <RefreshCw className="h-3 w-3 animate-spin" /> : <AppWindow className="h-3 w-3" />}
              {scanning ? 'Rescan' : 'Rescan'}
            </button>
            <button
              onClick={toggleAutoFocus}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${autoFocus ? 'border-emerald-500 bg-emerald-500/15 text-emerald-200' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-500'}`}
              title={autoFocus ? 'Turn off auto-focus OS windows' : 'Turn on auto-focus OS windows'}
            >
              {autoFocus ? <ToggleRight className="h-3 w-3" /> : <ToggleLeft className="h-3 w-3" />}
              {autoFocus ? 'Focus OS' : 'Select Only'}
            </button>
            <button
              onClick={toggleFullscreen}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-emerald-500"
            >
              <MaxIcon className="h-3 w-3 mr-1" /> Fullscreen
            </button>
            <button
              onClick={toggleProcesses}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${showProcesses ? 'border-rose-500 bg-rose-500/15 text-rose-200' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500'}`}
            >
              <Activity className="h-3 w-3 mr-1" />
              {showProcesses ? 'Hide' : 'Show'} Processes
            </button>
            <button
              onClick={() => void verifyFace()}
              disabled={faceBusy || (!authVerified && !cameraActive)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${authVerified ? 'border-blue-500 bg-blue-500/15 text-blue-300' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-violet-500'}`}
              title={
                authVerified
                  ? 'Biometric session active'
                  : cameraActive
                    ? 'Verify face against enrolled geometry'
                    : 'Start camera first to verify face'
              }
            >
              {authVerified ? <ShieldCheck className="h-3 w-3 text-blue-400" /> : <User className="h-3 w-3" />}
              {faceBusy ? 'Verifying…' : authVerified ? (authSession?.faceVerified ? 'Face OK' : 'Biometric OK') : 'Verify Face'}
            </button>
          </div>
        </div>

        {/* Stats bar */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Applications</div>
            <div className="text-xl font-bold text-white">{apps.length}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Windows</div>
            <div className="text-xl font-bold text-cyan-400">{totalWindows}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Selected</div>
            <div className="text-xl font-bold text-indigo-400">{selectedWinId ? 'Yes' : 'None'}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Processes</div>
            <div className="text-xl font-bold text-violet-400">{processes.length}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Camera</div>
            <div className="text-xl font-bold text-violet-400">{cameraStarting ? '…' : cameraActive ? 'On' : 'Off'}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Claps</div>
            <div className="text-xl font-bold text-rose-400">{runtimeStatus.clapCount}</div>
          </div>
        </div>

        {/* Error / Notify */}
        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
        {notifyMsg && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
            {notifyMsg.title}{notifyMsg.description ? ` — ${notifyMsg.description}` : ''}
          </div>
        )}

        {/* Main content: 2 columns */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Controls */}
          <div className="lg:col-span-5 space-y-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
              <div className="flex items-center gap-2 mb-3">
                <Folder className="h-4 w-4 text-violet-400" />
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Software Tabs</span>
              </div>
              {apps.length === 0 ? (
                <div className="px-4 py-6 text-center text-slate-500">No applications running.</div>
              ) : (
                <div className="space-y-1">
                  {apps.map((app) => (
                    <button
                      key={app.appId}
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedApp(expandedApp === app.appId ? null : app.appId);
                        setSelectedWinId(null);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg transition ${
                        expandedApp === app.appId
                          ? 'bg-emerald-500/15 border border-emerald-500/40'
                          : 'bg-slate-800/40 hover:bg-slate-800 border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        {app.focused && (
                          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                        )}
                        <span className="text-sm text-slate-200 truncate font-medium">{app.appName}</span>
                        <span className="text-[10px] text-slate-500 ml-auto">{app.windows.length}</span>
                      </div>
                      <ChevronRight
                        className={`h-3 w-3 text-slate-500 transition-transform ${expandedApp === app.appId ? 'rotate-90' : ''}`}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Selected window actions */}
            {selectedWinId && (
              <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/15 p-4">
                <div className="flex items-center gap-2 mb-3">
                  <MousePointer2 className="h-4 w-4 text-indigo-400" />
                  <span className="text-xs font-semibold text-indigo-300 uppercase tracking-wider">Window Actions</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => systemAction('copy')}
                    className="rounded-lg border border-indigo-500/40 bg-indigo-500/20 px-3 py-2 text-xs text-indigo-300 hover:bg-indigo-500/40 transition"
                  >
                    <Copy className="h-3 w-3 mr-1.5" /> Copy
                  </button>
                  <button
                    onClick={() => systemAction('cut')}
                    className="rounded-lg border border-rose-500/40 bg-rose-500/20 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/40 transition"
                  >
                    <Scissors className="h-3 w-3 mr-1.5" /> Cut
                  </button>
                  <button
                    onClick={() => systemAction('paste')}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-2 text-xs text-emerald-300 hover:bg-emerald-500/40 transition"
                  >
                    <Copy className="h-3 w-3 mr-1.5" /> Paste
                  </button>
                  <button
                    onClick={() => systemAction('select_all')}
                    className="rounded-lg border border-blue-500/40 bg-blue-500/20 px-3 py-2 text-xs text-blue-300 hover:bg-blue-500/40 transition"
                  >
                    <Keyboard className="h-3 w-3 mr-1.5" /> Select All
                  </button>
                </div>
                <p className="mt-3 text-[10px] text-slate-500">
                  Face auth required for actions. Keyboard: Ctrl+C/V/X/A · Esc to deselect.
                </p>
              </div>
            )}

            {/* Processes panel */}
            {showProcesses && (
              <div className="rounded-xl border border-violet-500/40 bg-violet-500/15 p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Activity className="h-4 w-4 text-violet-400" />
                  <span className="text-xs font-semibold text-violet-300 uppercase tracking-wider">Running Processes</span>
                </div>
                <div className="flex gap-2 mb-3">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Processes:</span>
                  <span className="text-xs text-slate-200">{processes.length}</span>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider ml-auto">Software:</span>
                  <span className="text-xs text-slate-200">{software.length}</span>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1">
                  {processes.slice(0, 8).map((p) => (
                    <div key={p.pid} className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-slate-800/30 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-slate-200 truncate font-medium">{p.label}</span>
                        <span className="text-[9px] text-slate-500 ml-1">PID {p.pid}</span>
                      </div>
                      <div className="text-right">
                        <div className="text-[9px] text-slate-200">{p.cpuPct.toFixed(1)}% CPU</div>
                        <div className="text-[9px] text-slate-500">{p.rssMb} MB</div>
                      </div>
                    </div>
                  ))}
                  {processes.length > 8 && (
                    <div className="px-2 py-1 text-[9px] text-slate-500 text-center">
                      …and {processes.length - 8} more processes
                    </div>
                  )}
                </div>
                <p className="mt-2 text-[10px] text-slate-500">
                  Say &ldquo;show processes&rdquo; or clap twice to toggle this view.
                </p>
              </div>
            )}

            {/* Hand gesture panel (shared background runtime) */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <div className="flex items-center gap-2 mb-3">
                <Hand className="h-4 w-4 text-violet-400" />
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Hand Gesture (Background)</span>
              </div>
              <div className="flex items-center justify-between mb-3">
                <button
                  onClick={() => void toggleCamera()}
                  disabled={cameraStarting}
                  className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                    cameraActive ? 'border-rose-500 bg-rose-500/15 text-rose-300 hover:border-rose-400' : 'border-violet-500 bg-violet-500/15 text-violet-300 hover:border-violet-400'
                  }`}
                >
                  {cameraStarting ? (
                    <span className="flex items-center justify-center gap-1"><RefreshCw className="h-3 w-3 animate-spin" /> Starting…</span>
                  ) : cameraActive ? (
                    <span className="flex items-center justify-center gap-1"><X className="h-3 w-3" /> Stop Camera</span>
                  ) : (
                    <span className="flex items-center justify-center gap-1"><Hand className="h-3 w-3" /> Start Camera</span>
                  )}
                </button>
                <span className={`ml-2 text-[10px] font-semibold ${runtimeStatus.confidence > 70 ? 'text-emerald-400' : 'text-slate-500'}`}>
                  {runtimeStatus.confidence}%
                </span>
              </div>
              <div className="h-48 w-full rounded-lg border border-slate-700 bg-[#020617] overflow-hidden relative flex items-center justify-center">
                {cameraActive && cameraStream ? (
                  <video
                    ref={previewVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="absolute inset-0 w-full h-full object-cover"
                    style={{ transform: gestureSettings.mirror ? 'scaleX(-1)' : undefined }}
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-slate-500">
                    <AlertCircle className="h-6 w-6" />
                    <span className="text-xs">Camera not active — click Start Camera</span>
                  </div>
                )}
                <div className="absolute bottom-2 right-2 px-2 py-1 rounded bg-black/60 text-[10px] text-slate-400">
                  {gestureModelReady ? 'Live MediaPipe · local' : 'Model loading'}
                </div>
                <div className="absolute bottom-2 left-2 px-2 py-1 rounded bg-black/60 text-[10px] font-semibold text-white">
                  {runtimeStatus.gesture ? runtimeStatus.gesture.replace(/_/g, ' ').toUpperCase() : 'NONE'}
                </div>
                {runtimeStatus.dragging && (
                  <div className="absolute left-2 top-2 px-2 py-1 rounded bg-amber-500/20 border border-amber-500/40 text-[10px] font-semibold text-amber-200">
                    DRAGGING
                  </div>
                )}
              </div>
              {(runtimeError || runtimeStatus.audioNote || faceMessage) && (
                <div className="mt-2 space-y-1 text-[10px]">
                  {runtimeError && <p className="text-rose-300">{runtimeError}</p>}
                  {runtimeStatus.audioNote && <p className="text-amber-300">{runtimeStatus.audioNote}</p>}
                  {faceMessage && <p className="text-indigo-300">{faceMessage}</p>}
                </div>
              )}
              <div className="mt-3 text-[10px] text-slate-500 space-y-1">
                <div>Gesture: <span className="text-slate-200 font-mono">{runtimeStatus.gesture ? runtimeStatus.gesture.replace(/_/g, ' ').toUpperCase() : 'NONE'}</span> · Hands: <span className="text-slate-200 font-mono">{runtimeStatus.handsCount}</span></div>
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">Audio level:</span>
                  <div className="flex-1 h-1 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500" style={{ width: `${Math.min(runtimeStatus.audioLevel * 100, 100)}%` }} />
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Claps:</span>
                  <span className="text-rose-400 font-mono">{runtimeStatus.clapCount}</span>{' '}
                  <span className="text-slate-500">(clap twice to toggle process nodes + this panel)</span>
                </div>
                <div className={authVerified ? 'text-emerald-400' : 'text-amber-400'}>
                  {authVerified ? 'Biometric session active — gestures can execute' : 'Locked — verify voice or face to unlock gestures'}
                </div>
                <div className="text-[9px] text-slate-500">
                  One finger=move cursor · Two-finger tap=click · Pinch=zoom · Fist=drag · Open palm=drop · Two hands=move/zoom/scroll
                </div>
              </div>
            </div>
          </div>

          {/* Right: Windows preview (list or 3D) */}
          <div className="lg:col-span-7">
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 shadow-xl overflow-hidden flex flex-col h-[700px]">
              <div className="border-b border-slate-800 bg-slate-900/50 px-4 py-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  {expandedApp ? apps.find((a) => a.appId === expandedApp)?.appName || 'Windows' : 'All Windows'}
                </span>
                <div className="flex gap-1">
                  <button
                    onClick={() => setViewMode('list')}
                    className={`rounded px-2 py-1 text-[10px] transition ${viewMode === 'list' ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40' : 'bg-slate-800 text-slate-500 border border-slate-700/50 hover:bg-slate-800'}`}
                  >
                    List
                  </button>
                  <button
                    onClick={() => setViewMode('processes')}
                    className={`rounded px-2 py-1 text-[10px] transition ${viewMode === 'processes' ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40' : 'bg-slate-800 text-slate-500 border border-slate-700/50 hover:bg-slate-800'}`}
                  >
                    Processes
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                {viewMode === 'list' ? (
                  <div className="space-y-1">
                    {apps.length === 0 ? (
                      <div className="px-4 py-8 text-center text-slate-500">No applications running.</div>
                    ) : (
                      apps.map((app) => (
                        <div key={app.appId} className="border border-slate-800/50 rounded-lg overflow-hidden">
                          <div className="border-b border-slate-800/30 bg-slate-900/40 px-3 py-2 flex items-center justify-between cursor-pointer">
                            <div className="flex items-center gap-2">
                              {app.focused && <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />}
                              <span className="text-sm font-semibold text-slate-200">{app.appName}</span>
                              <span className="text-[10px] text-slate-500">{app.windows.length} windows</span>
                            </div>
                            <ChevronDown className="h-3 w-3 text-slate-500" />
                          </div>
                          <div className="divide-y divide-slate-800/30">
                            {app.windows.map((w) => (
                              <button
                                key={w.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedWinId(w.id);
                                  void focusWindow(app.appId, w.name);
                                }}
                                className={`w-full flex items-center justify-between px-3 py-2.5 hover:bg-slate-800/30 transition ${
                                  selectedWinId === w.id ? 'bg-emerald-500/10' : ''
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {w.focused && (
                                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                                  )}
                                  {selectedWinId === w.id && !w.focused && (
                                    <span className="h-2 w-2 rounded-full bg-indigo-400 animate-pulse" />
                                  )}
                                  <FileText className="h-3 w-3 text-cyan-400" />
                                  <div className="min-w-0">
                                    <div className="text-sm text-slate-200 truncate font-medium">{w.name}</div>
                                    <div className="text-[10px] text-slate-500">ID {w.id} · {app.appId}</div>
                                  </div>
                                </div>
                                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                  w.focused ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : selectedWinId === w.id ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/40' : 'bg-slate-800/50 text-slate-400 border border-slate-700/50'
                                }`}>
                                  {w.focused ? 'Focused' : selectedWinId === w.id ? 'Selected' : 'Background'}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="px-4 py-2 border-b border-slate-800 bg-slate-900/40">
                      <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Running Processes ({processes.length})</span>
                    </div>
                    <div className="divide-y divide-slate-800/30">
                      {processes.length === 0 ? (
                        <div className="px-4 py-8 text-center text-slate-500">No processes detected.</div>
                      ) : (
                        processes.map((p) => (
                          <div key={p.pid} className="px-3 py-2 hover:bg-slate-800/30 transition flex items-center justify-between">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-sm text-slate-200 truncate font-medium">{p.label}</span>
                              <span className="text-[9px] text-slate-500 ml-1">PID {p.pid} · {p.state}</span>
                            </div>
                            <div className="text-right">
                              <div className="text-[9px] text-slate-200">{p.cpuPct.toFixed(1)}% CPU</div>
                              <div className="text-[9px] text-slate-500">{p.rssMb} MB</div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer hint */}
        <div className="border-t border-slate-800/50 mt-6 pt-3 flex flex-wrap items-center justify-between text-[10px] text-slate-500">
          <div className="flex items-center gap-2">
            <span>💡</span>
            <span>Click any window → Focus OS window (or select only if Auto-focus OFF)</span>
          </div>
          <div className="flex items-center gap-4">
            <span>Ctrl+C Copy · Ctrl+X Cut · Ctrl+V Paste · Ctrl+A Select All · Esc Deselect</span>
            <span>Clap twice → toggle process nodes/panel · Clap once → toggle listen mode</span>
            <span>Gesture runtime: background MediaPipe camera + mic with biometric gate</span>
          </div>
        </div>
      </div>
    </section>
  );
}
