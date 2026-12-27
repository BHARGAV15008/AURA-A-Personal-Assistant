'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGestureRuntime } from '@/components/GestureRuntimeProvider';
import { GestureDemo, GestureSymbol } from '@/components/GestureVisuals';
import {
  GESTURE_COMMANDS,
  HAND_CONNECTIONS,
  HAND_TIPS,
  type GestureId,
  type GestureMapping,
} from '@/lib/gesture-config';
import { authHeaders } from '@/lib/client-auth';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Hand,
  Lock,
  MousePointer2,
  RefreshCw,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Unlock,
  User,
  Video,
  X,
} from 'lucide-react';

const GESTURE_COLORS: Partial<Record<GestureId, string>> = {
  open_hand: 'text-emerald-400',
  pointing: 'text-cyan-400',
  pinch: 'text-violet-400',
  pinch_in: 'text-rose-400',
  pinch_out: 'text-emerald-400',
  fist: 'text-amber-400',
  peace: 'text-indigo-400',
  two_hand: 'text-blue-400',
  two_hand_zoom: 'text-purple-400',
  drag: 'text-amber-400',
  two_finger_click: 'text-cyan-300',
  two_hand_scroll: 'text-sky-400',
  two_hand_click: 'text-cyan-300',
  clap_single: 'text-rose-400',
  clap_double: 'text-rose-500',
};

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour12: false });
  } catch {
    return '';
  }
}

export default function GestureControlView() {
  const {
    active,
    starting,
    modelReady,
    error,
    stream,
    start,
    stop,
    liveRef,
    status,
    history,
    clearHistory,
    mappings,
    updateMapping,
    resetMappings,
    settings,
    updateSettings,
    pointerCaps,
    pointerCapsLoading,
    refreshPointerCaps,
    authSession,
    refreshAuth,
    faceProfilesCount,
    voiceProfilesCount,
    faceBusy,
    faceMessage,
    enrollFace,
    verifyFace,
    testPointerMove,
    testPointerClick,
    testPointerZoom,
    testPointerDrag,
  } = useGestureRuntime();

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'single_hand' | 'both_hands'>('all');
  const [editingId, setEditingId] = useState<GestureId | null>(null);
  const [editCommand, setEditCommand] = useState('');
  const [editEnabled, setEditEnabled] = useState(true);
  const [editConfidence, setEditConfidence] = useState(75);
  const [modalError, setModalError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);

  // Attach the shared camera stream to the visible mirrored preview.
  useEffect(() => {
    const video = previewVideoRef.current;
    if (!video) return;
    if (stream) {
      if (video.srcObject !== stream) video.srcObject = stream;
      void video.play().catch(() => undefined);
    } else {
      video.srcObject = null;
    }
  }, [stream, active]);

  // Draw real MediaPipe hand landmarks + pointer target over the preview.
  useEffect(() => {
    if (!active || !stream) return;
    const canvas = overlayRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const live = liveRef.current;
      for (const hand of live.hands) {
        const pts = hand.displayLandmarks;
        if (!pts || pts.length < 21) continue;
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
        ctx.beginPath();
        for (const [a, b] of HAND_CONNECTIONS) {
          const pa = pts[a];
          const pb = pts[b];
          if (!pa || !pb) continue;
          ctx.moveTo(pa.x * w, pa.y * h);
          ctx.lineTo(pb.x * w, pb.y * h);
        }
        ctx.stroke();
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          const tip = HAND_TIPS.includes(i);
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, tip ? 4.2 : 2.4, 0, Math.PI * 2);
          ctx.fillStyle = tip ? '#fbbf24' : 'rgba(165, 243, 252, 0.95)';
          ctx.fill();
        }
        // Pinch indicator ring between thumb and index tips.
        if (hand.pinchRatio < 0.62 && pts[4] && pts[8]) {
          const mx = ((pts[4].x + pts[8].x) / 2) * w;
          const my = ((pts[4].y + pts[8].y) / 2) * h;
          ctx.beginPath();
          ctx.arc(mx, my, 16, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(167, 139, 250, 0.9)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      const result = live.lastResult;
      const cursor = result?.cursor;
      const dragging = Boolean(result?.dragging);
      if (cursor?.visible) {
        const cx = cursor.x * w;
        const cy = cursor.y * h;
        ctx.beginPath();
        ctx.arc(cx, cy, dragging ? 13 : 10, 0, Math.PI * 2);
        ctx.strokeStyle = dragging ? 'rgba(251, 191, 36, 0.95)' : 'rgba(34, 211, 238, 0.95)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 16, cy);
        ctx.lineTo(cx + 16, cy);
        ctx.moveTo(cx, cy - 16);
        ctx.lineTo(cx, cy + 16);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = dragging ? '#fbbf24' : '#22d3ee';
        ctx.fill();
        if (dragging) {
          ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = '#fde68a';
          ctx.fillText('DRAG', cx + 16, cy - 10);
        }
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [active, stream, liveRef]);

  useEffect(() => {
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const filteredMappings = useMemo(() => {
    const q = query.trim().toLowerCase();
    return mappings.filter((m) => {
      if (typeFilter !== 'all' && m.type !== typeFilter) return false;
      if (!q) return true;
      return `${m.name} ${m.description} ${m.command} ${m.id}`.toLowerCase().includes(q);
    });
  }, [mappings, query, typeFilter]);

  const authVerified = Boolean(authSession);
  const sessionFactors = authSession
    ? [authSession.voiceVerified ? 'Voice' : null, authSession.faceVerified ? 'Face' : null]
        .filter(Boolean)
        .join(' + ')
    : '';
  const sessionRemainingMin = authSession
    ? nowMs
      ? Math.max(0, Math.round((authSession.ttlMs - (nowMs - authSession.verifiedAt)) / 60000))
      : Math.max(0, Math.round(authSession.ttlMs / 60000))
    : 0;

  const openEdit = useCallback((m: GestureMapping) => {
    setEditingId(m.id);
    setEditCommand(m.command);
    setEditEnabled(m.enabled);
    setEditConfidence(m.confidence);
    setModalError(null);
  }, []);

  const saveEdit = useCallback(() => {
    if (!editingId) return;
    const cmd = editCommand.trim();
    if (!(GESTURE_COMMANDS as readonly string[]).includes(cmd)) {
      setModalError('Choose a command from the allow-list (datalist suggestions).');
      return;
    }
    updateMapping(editingId, { command: cmd, enabled: editEnabled, confidence: editConfidence });
    setEditingId(null);
    setModalError(null);
  }, [editCommand, editConfidence, editEnabled, editingId, updateMapping]);

  const typeColor = (id: GestureId) => GESTURE_COLORS[id] || 'text-slate-300';

  const editingGesture = editingId ? mappings.find((g) => g.id === editingId) ?? null : null;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <Hand className="h-5 w-5 text-violet-400" />
            Gesture Control
          </h2>
          <p className="text-xs text-slate-400">
            Real MediaPipe hand tracking runs in the background from AuraShell while the camera is active. Cursor,
            click, drag, scroll and zoom are injected into the OS pointer (or degrade honestly on unsupported hosts).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => (active ? void stop() : void start())}
            disabled={starting}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
              active
                ? 'border-rose-500 bg-rose-500/15 text-rose-300 hover:border-rose-400'
                : 'border-violet-500 bg-violet-500/15 text-violet-300 hover:border-violet-400'
            }`}
          >
            {starting ? (
              <>
                <RefreshCw className="h-3 w-3 animate-spin" /> Starting…
              </>
            ) : active ? (
              <>
                <span className="flex items-center gap-1">
                  <X className="h-3 w-3" /> Stop Camera &amp; Gestures
                </span>
              </>
            ) : (
              <span className="flex items-center gap-1">
                <Video className="h-3 w-3" /> Start Camera &amp; Gestures
              </span>
            )}
          </button>
          <button
            onClick={() => void refreshAuth()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:border-indigo-500"
            title="Refresh biometric session state"
          >
            <RefreshCw className="h-3 w-3" /> Refresh Auth
          </button>
        </div>
      </div>

      {/* Banners */}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
          <strong className="font-semibold">Gesture runtime error:</strong> {error}
        </div>
      )}
      {status.authWarning && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
          {status.authWarning}{' '}
          <span className="text-amber-300/80">
            Verify voice in Voice &amp; Vault or enroll + verify face below. Actions are blocked until then.
          </span>
        </div>
      )}
      {faceMessage && (
        <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-2 text-xs text-indigo-200">
          {faceMessage}
        </div>
      )}
      {status.lastAction && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          <span className="text-emerald-400">Last action:</span> {status.lastAction}
        </div>
      )}

      {/* Biometric gate */}
      <div
        className={`rounded-xl border p-4 ${
          authVerified
            ? 'border-emerald-500/40 bg-emerald-500/10'
            : 'border-amber-500/40 bg-amber-500/10'
        }`}
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {authVerified ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <Unlock className="h-3 w-3" /> Biometric gate unlocked
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                  <Lock className="h-3 w-3" /> Biometric gate locked
                </span>
              )}
              <span className="text-[11px] text-slate-300">
                {authVerified
                  ? `Session: ${sessionFactors || 'Verified'} · expires in ~${sessionRemainingMin} min`
                  : 'Voice or face verification required before any pointer/desktop action executes.'}
              </span>
            </div>
            <div className="mt-2 grid gap-1 text-[11px] text-slate-400 sm:grid-cols-2">
              <span>
                Voice profiles enrolled: <b className="text-slate-200">{voiceProfilesCount}</b> — verify in{' '}
                <button
                  className="text-indigo-300 underline decoration-dotted hover:text-indigo-200"
                  onClick={() =>
                    window.dispatchEvent(new CustomEvent('aura:navigate', { detail: { view: 'voice' } }))
                  }
                >
                  Voice &amp; Vault
                </button>
              </span>
              <span>
                Face profiles enrolled: <b className="text-slate-200">{faceProfilesCount}</b> — real 40-D MediaPipe
                face-mesh geometry stored locally
              </span>
            </div>
            <p className="mt-2 text-[10px] text-slate-500">
              Face enrollment and verification use the live gesture camera + local MediaPipe Face Landmarker. Nothing is
              sent to a cloud service; the geometric signature is compared with cosine similarity inside{' '}
              <code className="rounded bg-slate-900 px-1">/api/auth-gate</code>.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              onClick={() => void enrollFace()}
              disabled={!active || faceBusy}
              title={active ? 'Capture face geometry for enrollment' : 'Start the camera first'}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-indigo-500 disabled:opacity-40"
            >
              <User className="h-3 w-3" /> {faceBusy ? 'Working…' : 'Enroll Face'}
            </button>
            <button
              onClick={() => void verifyFace()}
              disabled={!active || faceBusy || faceProfilesCount === 0}
              title={
                faceProfilesCount === 0
                  ? 'Enroll face first'
                  : active
                    ? 'Verify your face against the enrolled descriptor'
                    : 'Start the camera first'
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:border-emerald-400 disabled:opacity-40"
            >
              <ShieldCheck className="h-3 w-3" /> Verify Face
            </button>
          </div>
        </div>
        {faceMessage && (
          <div className="mt-3 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-2 text-xs text-indigo-200">
            {faceMessage}
          </div>
        )}
      </div>

      {/* Camera preview + live telemetry */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-[#05070c] overflow-hidden flex flex-col h-[340px]">
          <div className="border-b border-slate-800 bg-slate-900/50 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Live Gesture Detection (MediaPipe Hand Landmarker · local)
            </span>
            <div className="flex flex-wrap gap-1 text-[10px]">
              <span
                className={`px-1.5 py-0.5 rounded border ${
                  active
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-500'
                }`}
              >
                {active ? 'LIVE' : starting ? 'STARTING' : 'OFF'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">Hands: {status.handsCount}</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">Conf: {status.confidence}%</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                Model: {modelReady ? 'ready' : 'loading'}
              </span>
            </div>
          </div>
          <div className="flex-1 relative flex items-center justify-center overflow-hidden">
            {active && stream ? (
              <div className="absolute inset-0">
                <video
                  ref={previewVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="absolute inset-0 h-full w-full object-cover"
                  style={{ transform: settings.mirror ? 'scaleX(-1)' : undefined }}
                />
                <canvas ref={overlayRef} className="absolute inset-0 h-full w-full" />
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 px-6 text-center">
                <AlertCircle className="h-8 w-8 text-slate-500" />
                <span className="text-xs text-slate-400">
                  {starting
                    ? 'Requesting camera and loading the local hand model…'
                    : 'Camera not active. Start the gesture runtime to enable hand tracking, claps and face verification.'}
                </span>
                {!active && !starting && (
                  <button
                    onClick={() => void start()}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-indigo-500"
                  >
                    Start Camera &amp; Gestures
                  </button>
                )}
              </div>
            )}
            {status.gesture && active && (
              <div className="absolute bottom-3 left-3 z-10 rounded-xl border border-slate-600/50 bg-black/80 px-3 py-2 backdrop-blur">
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-bold ${typeColor(status.gesture)}`}>
                    {status.gesture.replace(/_/g, ' ').toUpperCase()}
                  </span>
                  <span className="text-[10px] text-slate-400">{status.confidence}%</span>
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400">
                  {status.handsCount === 2 ? 'Two hands detected' : status.handsCount === 1 ? 'Single hand detected' : 'No hands'}
                  {status.dragging ? ' · dragging' : ''}
                  {status.pinching ? ' · pinch zoom' : ''}
                </div>
              </div>
            )}
            {active && (
              <div className="absolute right-3 top-3 z-10 rounded-lg bg-black/70 px-2 py-1 text-[10px] text-slate-300 backdrop-blur">
                Pointer target: {Math.round(status.cursor.x * 100)}%, {Math.round(status.cursor.y * 100)}%
                {status.cursor.visible ? '' : ' (idle)'}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Runtime telemetry
              </span>
              <span
                className={`text-[10px] ${
                  active ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {active ? 'Background active' : 'Standby'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg bg-slate-950/70 px-2 py-1.5">
                <div className="text-[9px] uppercase text-slate-500">Cursor X / Y</div>
                <div className="font-mono text-slate-200">
                  {status.cursor.x.toFixed(2)} / {status.cursor.y.toFixed(2)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/70 px-2 py-1.5">
                <div className="text-[9px] uppercase text-slate-500">Drag / Pinch</div>
                <div className="font-mono text-slate-200">
                  {status.dragging ? 'dragging' : '—'} / {status.pinching ? 'pinch' : '—'}
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/70 px-2 py-1.5">
                <div className="text-[9px] uppercase text-slate-500">Double claps</div>
                <div className="font-mono text-slate-200">{status.clapCount}</div>
              </div>
              <div className="rounded-lg bg-slate-950/70 px-2 py-1.5">
                <div className="text-[9px] uppercase text-slate-500">Hands</div>
                <div className="font-mono text-slate-200">{status.handsCount}</div>
              </div>
            </div>
            <div className="mt-2">
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span>Mic level (clap detector)</span>
                <span>{Math.round(status.audioLevel * 100)}%</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-[width] duration-100"
                  style={{ width: `${Math.min(100, status.audioLevel * 100)}%` }}
                />
              </div>
              {status.audioNote && <p className="mt-1.5 text-[10px] text-amber-300">{status.audioNote}</p>}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Runtime tuning
              </span>
              <SettingsIcon className="h-3.5 w-3.5 text-slate-500" />
            </div>
            <div className="space-y-2 text-[11px] text-slate-300">
              <label className="flex items-center justify-between gap-2">
                <span>Mirror camera / cursor</span>
                <input
                  type="checkbox"
                  checked={settings.mirror}
                  onChange={(e) => updateSettings({ mirror: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span title="When on, bringing fingers together zooms out and spreading them zooms in.">
                  Natural pinch zoom
                </span>
                <button
                  onClick={() => updateSettings({ invertPinchZoom: !settings.invertPinchZoom })}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    settings.invertPinchZoom
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {settings.invertPinchZoom ? 'Inverted (spread = zoom out)' : 'Natural (spread = zoom in)'}
                </button>
              </label>
              <label className="block">
                <span className="flex justify-between">
                  <span>Smoothing</span>
                  <span className="font-mono text-slate-400">{settings.smoothing.toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={0.9}
                  step={0.05}
                  value={settings.smoothing}
                  onChange={(e) => updateSettings({ smoothing: Number(e.target.value) })}
                  className="mt-1 w-full"
                />
              </label>
              <label className="block">
                <span className="flex justify-between">
                  <span>Sensitivity</span>
                  <span className="font-mono text-slate-400">{settings.sensitivity.toFixed(2)}×</span>
                </span>
                <input
                  type="range"
                  min={0.6}
                  max={1.8}
                  step={0.05}
                  value={settings.sensitivity}
                  onChange={(e) => updateSettings({ sensitivity: Number(e.target.value) })}
                  className="mt-1 w-full"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span>Clap detection (mic)</span>
                <input
                  type="checkbox"
                  checked={settings.clapEnabled}
                  onChange={(e) => updateSettings({ clapEnabled: e.target.checked })}
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span>Floating background HUD</span>
                <input
                  type="checkbox"
                  checked={settings.showHud}
                  onChange={(e) => updateSettings({ showHud: e.target.checked })}
                />
              </label>
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                <span>Biometric gate</span>
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 font-semibold text-slate-300">
                  <Lock className="h-2.5 w-2.5" /> Always enforced server-side
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Pointer backend + tests */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MousePointer2 className="h-4 w-4 text-cyan-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              OS Pointer Backend
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                pointerCaps?.available
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              }`}
            >
              {pointerCapsLoading
                ? 'probing…'
                : pointerCaps?.available
                  ? `available · ${pointerCaps.backend}`
                  : 'unavailable'}
            </span>
          </div>
          <button
            onClick={() => void refreshPointerCaps()}
            disabled={pointerCapsLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:border-indigo-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${pointerCapsLoading ? 'animate-spin' : ''}`} /> Re-probe
          </button>
        </div>

        {pointerCaps ? (
          <div className="space-y-2 text-[11px] text-slate-400">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['move', 'Cursor move'],
                  ['click', 'Click'],
                  ['drag', 'Drag & drop'],
                  ['scroll', 'Scroll'],
                ] as const
              ).map(([key, label]) => (
                <span
                  key={key}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${
                    pointerCaps.supports[key]
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-slate-700 bg-slate-950 text-slate-500'
                  }`}
                >
                  {pointerCaps.supports[key] ? (
                    <CheckCircle2 className="h-2.5 w-2.5" />
                  ) : (
                    <X className="h-2.5 w-2.5" />
                  )}
                  {label}
                </span>
              ))}
              {pointerCaps.seat && (
                <span className="rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] text-slate-300">
                  seat: {pointerCaps.seat}
                </span>
              )}
              {pointerCaps.desktopBounds && (
                <span className="rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                  desktop {pointerCaps.desktopBounds.x},{pointerCaps.desktopBounds.y}{' '}
                  {pointerCaps.desktopBounds.width}×{pointerCaps.desktopBounds.height}
                </span>
              )}
            </div>
            {pointerCaps.outputs?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {pointerCaps.outputs.map((o) => (
                  <span key={o.name} className="rounded bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                    {o.name}: {o.width}×{o.height}+{o.x}+{o.y}
                  </span>
                ))}
              </div>
            )}
            <ul className="list-disc space-y-0.5 pl-4 text-[10px] text-slate-500">
              {pointerCaps.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">Probing pointer backend…</p>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            onClick={() => void testPointerMove(0.5, 0.5)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-500"
          >
            Move center
          </button>
          <button
            onClick={() => void testPointerMove(0.25, 0.75)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-500"
          >
            Move 25% / 75%
          </button>
          <button
            onClick={() => void testPointerClick()}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-500"
          >
            Left click
          </button>
          <button
            onClick={() => void testPointerZoom('in')}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-emerald-500"
          >
            Zoom in
          </button>
          <button
            onClick={() => void testPointerZoom('out')}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-rose-500"
          >
            Zoom out
          </button>
          <button
            onClick={() => void testPointerDrag()}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-amber-500"
          >
            Test drag &amp; drop
          </button>
          <button
            onClick={() => {
              // Release any stuck button using the same server primitive as drop.
              void (async () => {
                if (!authSession) return;
                await window.fetch('/api/gesture', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    ...authHeaders(),
                  },
                  body: JSON.stringify({ action: 'pointer_release_all' }),
                });
              })();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-rose-500"
          >
            <RotateCcw className="h-3 w-3" /> Release pointer
          </button>
        </div>
        <p className="mt-2 text-[10px] text-slate-500">
          Test buttons go through the same biometric gate and `/api/gesture` route as live gestures. Cursor movement
          maps the hand position onto the full desktop bounds reported above; the real OS pointer moves, no fake page
          overlay is drawn.
        </p>
      </div>

      {/* Gesture mapping table */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/80 overflow-hidden">
        <div className="border-b border-slate-800 bg-slate-900/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Gesture Commands ({mappings.length})
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter gestures…"
                className="w-40 rounded-lg border border-slate-700 bg-slate-950 py-1 pl-7 pr-2 text-[11px] text-slate-200 outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex overflow-hidden rounded-lg border border-slate-700 text-[10px]">
              {(
                [
                  ['all', 'All'],
                  ['single_hand', 'Single'],
                  ['both_hands', 'Both'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setTypeFilter(key)}
                  className={`px-2 py-1 ${
                    typeFilter === key ? 'bg-indigo-600 text-white' : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              onClick={resetMappings}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] text-slate-300 hover:border-indigo-500"
              title="Restore default mappings"
            >
              <RotateCcw className="h-3 w-3" /> Reset defaults
            </button>
          </div>
        </div>
        <div className="overflow-auto max-h-[480px]">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="bg-slate-900/50 sticky top-0 z-10">
              <tr>
                <th className="px-4 py-2 text-slate-500 font-semibold uppercase">Gesture</th>
                <th className="px-4 py-2 text-slate-500 font-semibold uppercase">Demo</th>
                <th className="px-4 py-2 text-slate-500 font-semibold uppercase">Type</th>
                <th className="px-4 py-2 text-slate-500 font-semibold uppercase">Description</th>
                <th className="px-4 py-2 text-slate-500 font-semibold uppercase">Command</th>
                <th className="px-4 py-2 text-slate-500 font-semibold uppercase">Conf.</th>
                <th className="px-4 py-2 text-slate-500 font-semibold uppercase">Status</th>
                <th className="px-4 py-2 text-slate-500 font-semibold uppercase">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {filteredMappings.map((g) => (
                <tr key={g.id} className="hover:bg-slate-800/30 transition group">
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${typeColor(g.id)} ${
                          g.type === 'both_hands'
                            ? 'border-blue-500/40 bg-blue-500/10'
                            : 'border-emerald-500/40 bg-emerald-500/10'
                        }`}
                      >
                        <GestureSymbol id={g.id} className="h-8 w-8" />
                      </span>
                      <div className="min-w-0">
                        <span className="block truncate max-w-[150px] text-sm font-medium text-slate-200">
                          {g.name}
                        </span>
                        <span className="font-mono text-[9px] uppercase tracking-wide text-slate-500">{g.id}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-1.5">
                    <GestureDemo id={g.id} className={`h-12 w-[104px] ${typeColor(g.id)}`} />
                  </td>
                  <td className="px-4 py-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-semibold ${
                        g.type === 'both_hands'
                          ? 'bg-blue-500/20 text-blue-400 border border-blue-500/40'
                          : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      }`}
                    >
                      {g.type === 'both_hands' ? 'Both' : 'Single'}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-slate-400 truncate max-w-[230px]">{g.description}</td>
                  <td className="px-4 py-2">
                    <span className="font-mono text-[10px] text-slate-300">{g.command}</span>
                  </td>
                  <td className="px-4 py-2 text-[10px] text-slate-400">{g.confidence}%</td>
                  <td className="px-4 py-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        g.enabled
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                          : 'bg-slate-800 text-slate-500 border border-slate-700/50'
                      }`}
                    >
                      {g.enabled ? '✓ Active' : '✗ Disabled'}
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    <button
                      onClick={() => openEdit(g)}
                      className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-indigo-400"
                      title="Edit mapping"
                    >
                      <SettingsIcon className="h-3 w-3" />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredMappings.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                    No gestures match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Activity history */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Background Action History ({history.length})
          </span>
          <button
            onClick={clearHistory}
            disabled={history.length === 0}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] text-slate-300 hover:border-rose-500 disabled:opacity-40"
          >
            Clear
          </button>
        </div>
        {history.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            No gesture or clap actions yet. Trigger a gesture or use the test buttons above — every executed or blocked
            action is recorded here.
          </p>
        ) : (
          <div className="max-h-56 space-y-1 overflow-y-auto">
            {history.map((h) => (
              <div
                key={h.id}
                className="flex items-start justify-between gap-3 rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${h.ok ? 'bg-emerald-400' : 'bg-rose-400'}`}
                    />
                    <span className="font-medium text-slate-200">{h.label}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
                      {h.command}
                    </span>
                    <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[9px] uppercase text-slate-500">
                      {h.source}
                    </span>
                  </div>
                  {h.message && <p className="mt-0.5 text-[10px] text-slate-500">{h.message}</p>}
                </div>
                <span className="shrink-0 font-mono text-[10px] text-slate-500">{formatTime(h.at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Gesture guide */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
        <div className="mb-2 flex items-center gap-2">
          <Eye className="h-4 w-4 text-cyan-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            How to control the pointer
          </span>
        </div>
        <div className="grid gap-2 text-[11px] text-slate-400 sm:grid-cols-2 lg:grid-cols-3">
          <p>
            <b className="text-slate-200">One finger (index):</b> move cursor across the full screen.
          </p>
          <p>
            <b className="text-slate-200">Two fingers together:</b> move cursor; tap thumb to the two fingertips to
            left-click.
          </p>
          <p>
            <b className="text-slate-200">Pinch (thumb + index):</b> spread = zoom in, close = zoom out (toggle
            Inverted above). Hold steady = context menu.
          </p>
          <p>
            <b className="text-slate-200">Fist (muththi):</b> grab and hold the pointer button; move the fist to drag;
            open palm to drop.
          </p>
          <p>
            <b className="text-slate-200">Two hands, both index:</b> move cursor with the midpoint. Spread/close two
            open palms = zoom; move both hands up/down = scroll; pinch both = click.
          </p>
          <p>
            <b className="text-slate-200">Claps:</b> double clap toggles running-process nodes in the 3D graph and the
            process panel; single clap toggles voice listen mode.
          </p>
        </div>
        <p className="mt-2 border-t border-slate-800 pt-2 text-[10px] text-slate-500">
          The runtime is mounted in AuraShell, so it keeps tracking and executing while you switch views. Browsers
          throttle timers/camera frames when the whole tab is minimised; keep the tab visible for full-rate tracking.
          Linux pointer backend: Sway 1.12+ native cursor commands over persistent IPC (fallback swaymsg), or xdotool
          on X11.
        </p>
      </div>

      {/* Edit gesture modal */}
      {editingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setEditingId(null)} />
          <div className="relative max-w-md w-full rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="mb-1 text-base font-bold text-white">Edit Gesture Command</h3>
            <p className="mb-3 text-xs text-slate-400">
              {editingGesture?.name}
              <span className="ml-2 font-mono text-[10px] text-slate-500">{editingId}</span>
            </p>
            {editingGesture && (
              <div className="mb-4 flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <span
                  className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 ${typeColor(
                    editingGesture.id
                  )}`}
                >
                  <GestureSymbol id={editingGesture.id} className="h-12 w-12" />
                </span>
                <div className="min-w-0 flex-1">
                  <GestureDemo
                    id={editingGesture.id}
                    className={`h-14 w-full max-w-[170px] ${typeColor(editingGesture.id)}`}
                  />
                </div>
              </div>
            )}
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={editEnabled}
                  onChange={(e) => setEditEnabled(e.target.checked)}
                />
                <span>Gesture enabled</span>
              </label>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Allow-listed command</label>
                <input
                  list="gesture-command-options"
                  value={editCommand}
                  onChange={(e) => {
                    setEditCommand(e.target.value);
                    setModalError(null);
                  }}
                  placeholder="e.g. click, zoom_in, switch_app, drag_start"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 outline-none focus:border-indigo-500"
                />
                <datalist id="gesture-command-options">
                  {GESTURE_COMMANDS.map((cmd) => (
                    <option key={cmd} value={cmd} />
                  ))}
                </datalist>
                {modalError && <p className="mt-1 text-[10px] text-rose-400">{modalError}</p>}
              </div>
              <div>
                <label className="mb-1 flex justify-between text-xs text-slate-400">
                  <span>Confidence threshold</span>
                  <span className="font-mono text-slate-300">{editConfidence}%</span>
                </label>
                <input
                  type="range"
                  min={40}
                  max={100}
                  step={1}
                  value={editConfidence}
                  onChange={(e) => setEditConfidence(Number(e.target.value))}
                  className="w-full"
                />
              </div>
              <p className="text-[10px] text-slate-500">
                Mappings are saved in localStorage and applied immediately to the running engine; actions still require
                a verified voice/face session.
              </p>
            </div>
            <div className="mt-6 flex gap-2">
              <button
                onClick={() => setEditingId(null)}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={saveEdit}
                className="flex-1 rounded-lg border border-indigo-500 bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
