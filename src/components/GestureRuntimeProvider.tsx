'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Lock,
  Unlock,
  Hand,
  Move,
  Activity,
} from 'lucide-react';
import {
  CURSOR_COMMANDS,
  DEFAULT_GESTURE_SETTINGS,
  DEFAULT_GESTURES,
  DRAG_END_COMMANDS,
  DRAG_START_COMMANDS,
  GESTURE_COMMANDS,
  GESTURE_MAPPINGS_STORAGE_KEY,
  GESTURE_SETTINGS_STORAGE_KEY,
  mergeGestureMappings,
  normalizeGestureSettings,
  type GestureId,
  type GestureMapping,
  type GestureRuntimeSettings,
} from '@/lib/gesture-config';
import {
  GestureEngine,
  type GestureEvent,
  type GestureFrameResult,
  type HandFeatures,
} from '@/lib/gesture-engine';
import {
  authHeaders,
  getClientAuthSession,
  storeServerAuthSession,
  type ClientAuthSession,
} from '@/lib/client-auth';
import { stopAllSpeech } from '@/lib/client-tts';
import { ClapDetector } from '@/lib/clap-detector';
import {
  computeFaceDescriptor,
  encodeFaceSignature,
} from '@/lib/face-descriptor';
import { loadFaceLandmarker, loadHandLandmarker } from '@/lib/mediapipe-client';
import type { PointerCapabilities } from '@/lib/pointer';

type DispatchSource = 'gesture' | 'clap' | 'test' | 'system';

interface FaceCaptureFrame {
  signature: string;
  blink: number;
  smile: number;
  jawOpen: number;
  t: number;
}

export interface GestureStatus {
  gesture: GestureId | null;
  confidence: number;
  handsCount: number;
  cursor: { x: number; y: number; visible: boolean };
  dragging: boolean;
  pinching: boolean;
  audioLevel: number;
  clapCount: number;
  lastAction: string | null;
  lastError: string | null;
  authWarning: string | null;
  audioNote: string | null;
}

export interface GestureHistoryEntry {
  id: string;
  at: number;
  source: DispatchSource;
  gesture?: GestureId;
  label: string;
  command: string;
  ok: boolean;
  message?: string;
}

export interface GestureLiveState {
  hands: HandFeatures[];
  gesture: GestureId | null;
  confidence: number;
  handsCount: number;
  pinching: boolean;
  audioLevel: number;
  clapCount: number;
  lastResult: GestureFrameResult | null;
}

const EMPTY_LIVE: GestureLiveState = {
  hands: [],
  gesture: null,
  confidence: 0,
  handsCount: 0,
  pinching: false,
  audioLevel: 0,
  clapCount: 0,
  lastResult: null,
};

const INITIAL_STATUS: GestureStatus = {
  gesture: null,
  confidence: 0,
  handsCount: 0,
  cursor: { x: 0.5, y: 0.5, visible: false },
  dragging: false,
  pinching: false,
  audioLevel: 0,
  clapCount: 0,
  lastAction: null,
  lastError: null,
  authWarning: null,
  audioNote: null,
};

interface ExecuteOptions {
  source?: DispatchSource;
  gesture?: GestureId;
  label?: string;
  direction?: 'in' | 'out' | 'up' | 'down' | 'left' | 'right' | 'reset';
  steps?: number;
}

export interface GestureRuntimeContextValue {
  active: boolean;
  starting: boolean;
  modelReady: boolean;
  error: string | null;
  stream: MediaStream | null;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  liveRef: { current: GestureLiveState };
  status: GestureStatus;
  history: GestureHistoryEntry[];
  clearHistory: () => void;
  mappings: GestureMapping[];
  updateMapping: (
    id: GestureId,
    patch: Partial<Pick<GestureMapping, 'command' | 'enabled' | 'confidence' | 'description'>>
  ) => void;
  resetMappings: () => void;
  settings: GestureRuntimeSettings;
  updateSettings: (patch: Partial<GestureRuntimeSettings>) => void;
  pointerCaps: PointerCapabilities | null;
  pointerCapsLoading: boolean;
  refreshPointerCaps: () => Promise<void>;
  authSession: ClientAuthSession | null;
  refreshAuth: () => Promise<void>;
  faceProfilesCount: number;
  voiceProfilesCount: number;
  faceBusy: boolean;
  faceMessage: string | null;
  enrollFace: () => Promise<{ ok: boolean; message: string }>;
  verifyFace: () => Promise<{ ok: boolean; message: string }>;
  testPointerMove: (x: number, y: number) => Promise<void>;
  testPointerClick: () => Promise<void>;
  testPointerZoom: (dir: 'in' | 'out') => Promise<void>;
  testPointerDrag: () => Promise<void>;
}

const GestureRuntimeContext = createContext<GestureRuntimeContextValue | null>(null);

export function useGestureRuntime(): GestureRuntimeContextValue {
  const ctx = useContext(GestureRuntimeContext);
  if (!ctx) throw new Error('useGestureRuntime must be used inside <GestureRuntimeProvider>.');
  return ctx;
}

async function waitForVideo(video: HTMLVideoElement, timeoutMs = 3500): Promise<void> {
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    if (video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) return;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error('Camera stream started but no video frames arrived.');
}

export function GestureRuntimeProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<GestureStatus>(INITIAL_STATUS);
  const [history, setHistory] = useState<GestureHistoryEntry[]>([]);
  const [mappings, setMappings] = useState<GestureMapping[]>(() => DEFAULT_GESTURES.map((g) => ({ ...g })));
  const [settings, setSettings] = useState<GestureRuntimeSettings>(() => ({ ...DEFAULT_GESTURE_SETTINGS }));
  const [pointerCaps, setPointerCaps] = useState<PointerCapabilities | null>(null);
  const [pointerCapsLoading, setPointerCapsLoading] = useState(false);
  const [authSession, setAuthSession] = useState<ClientAuthSession | null>(null);
  const [faceProfilesCount, setFaceProfilesCount] = useState(0);
  const [voiceProfilesCount, setVoiceProfilesCount] = useState(0);
  const [faceBusy, setFaceBusy] = useState(false);
  const [faceMessage, setFaceMessage] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const liveRef = useRef<GestureLiveState>({ ...EMPTY_LIVE });
  const mappingsRef = useRef<GestureMapping[]>(mappings);
  const settingsRef = useRef<GestureRuntimeSettings>(settings);
  const engineRef = useRef<GestureEngine | null>(null);
  const activeRef = useRef(false);
  const startingRef = useRef(false);
  const runIdRef = useRef(0);
  const loopStoppedRef = useRef(true);

  const streamRef = useRef<MediaStream | null>(null);
  const handLandmarkerRef = useRef<Awaited<ReturnType<typeof loadHandLandmarker>> | null>(null);
  const rafRef = useRef(0);
  const detectionIntervalRef = useRef<number | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const lastAttemptAtRef = useRef(0);
  const lastFrameAtRef = useRef(0);
  const lastVideoTsRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const faceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const detectingRef = useRef(false);
  const lastDetectErrorRef = useRef(0);

  const dragActiveRef = useRef(false);
  const lastBlockedLogRef = useRef(0);
  const faceBusyRef = useRef(false);
  const moveRef = useRef<{
    pending: { x: number; y: number } | null;
    inFlight: boolean;
    timer: number | null;
    lastAt: number;
    lastErrorLog: number;
  }>({ pending: null, inFlight: false, timer: null, lastAt: 0, lastErrorLog: 0 });

  // Clap / audio refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioAnalyserRef = useRef<AnalyserNode | null>(null);
  const clapStreamRef = useRef<MediaStream | null>(null);
  const audioIntervalRef = useRef<number | null>(null);
  const clapDetectorRef = useRef<ClapDetector | null>(null);

  const pushHistory = useCallback(
    (entry: Omit<GestureHistoryEntry, 'id' | 'at'> & { at?: number }) => {
      const at = entry.at ?? Date.now();
      const item: GestureHistoryEntry = {
        ...entry,
        at,
        id: `${at}-${Math.random().toString(36).slice(2, 7)}`,
      };
      setHistory((prev) => {
        const last = prev[0];
        if (
          last &&
          last.command === item.command &&
          last.label === item.label &&
          at - last.at < 450
        ) {
          return [{ ...last, at, ok: item.ok, message: item.message }, ...prev.slice(1)];
        }
        return [item, ...prev].slice(0, 50);
      });
      setStatus((prev) => ({
        ...prev,
        lastAction: `${item.label}${item.message ? ` — ${item.message}` : ''}`,
        lastError: item.ok ? prev.lastError : item.message || prev.lastError,
      }));
    },
    []
  );

  // -------------------------------------------------------------------------
  // Auth + pointer capabilities
  // -------------------------------------------------------------------------

  const refreshPointerCaps = useCallback(async () => {
    setPointerCapsLoading(true);
    try {
      const res = await fetch('/api/gesture', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as { pointer?: PointerCapabilities };
        setPointerCaps(json.pointer ?? null);
        return;
      }
    } catch {
      // ignore — capability report will stay null
    } finally {
      setPointerCapsLoading(false);
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    const s = getClientAuthSession();
    setAuthSession((prev) => {
      if (
        prev?.id === s?.id &&
        prev?.voiceVerified === s?.voiceVerified &&
        prev?.faceVerified === s?.faceVerified &&
        prev?.verifiedAt === s?.verifiedAt
      ) {
        return prev;
      }
      return s;
    });
    if (s) {
      setStatus((prev) => (prev.authWarning ? { ...prev, authWarning: null } : prev));
    }
    try {
      const res = await fetch('/api/auth-gate', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as {
          faceProfilesCount?: number;
          voiceProfilesCount?: number;
        };
        setFaceProfilesCount((prev) => (prev === (json.faceProfilesCount ?? 0) ? prev : json.faceProfilesCount ?? 0));
        setVoiceProfilesCount((prev) => (prev === (json.voiceProfilesCount ?? 0) ? prev : json.voiceProfilesCount ?? 0));
      }
    } catch {
      // ignore
    }
  }, []);

  const warnBlocked = useCallback(
    (label: string, command: string, source: DispatchSource = 'gesture', gesture?: GestureId) => {
      const now = Date.now();
      if (now - lastBlockedLogRef.current < 2200) return;
      lastBlockedLogRef.current = now;
      setStatus((prev) => ({
        ...prev,
        authWarning: 'Biometric verification required — verify voice or face to unlock gestures.',
      }));
      pushHistory({
        source,
        gesture,
        label: `${label} · blocked`,
        command,
        ok: false,
        message: 'Voice or face verification required',
      });
    },
    [pushHistory]
  );

  const requireAuth = useCallback(
    (label: string, command: string, source: DispatchSource = 'gesture', gesture?: GestureId): boolean => {
      if (getClientAuthSession()) return true;
      warnBlocked(label, command, source, gesture);
      return false;
    },
    [warnBlocked]
  );

  const postGesture = useCallback(
    async (body: Record<string, unknown>): Promise<{ ok: boolean; status: number; message: string }> => {
      try {
        const res = await fetch('/api/gesture', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify(body),
          keepalive: body.action === 'pointer_release_all',
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          message?: string;
          error?: string;
          reason?: string;
        } | null;
        const message = json?.message || json?.error || json?.reason || (res.ok ? 'ok' : `HTTP ${res.status}`);
        if (res.status === 403) {
          setStatus((prev) =>
            prev.authWarning
              ? prev
              : { ...prev, authWarning: 'Biometric session expired — verify voice or face to continue.' }
          );
        }
        return { ok: res.ok && json?.ok !== false, status: res.status, message };
      } catch (err) {
        return {
          ok: false,
          status: 0,
          message: err instanceof Error ? err.message : 'Gesture API unreachable.',
        };
      }
    },
    []
  );

  // -------------------------------------------------------------------------
  // Coalesced cursor movement (~30 Hz max, never queues stale frames)
  // -------------------------------------------------------------------------

  const queuePointerMove = useCallback(
    (x: number, y: number) => {
      const st = moveRef.current;
      st.pending = { x, y };
      if (st.timer !== null || st.inFlight) return;

      const run = async () => {
        const wait = Math.max(0, 28 - (Date.now() - st.lastAt));
        if (wait > 0) {
          st.timer = window.setTimeout(() => {
            st.timer = null;
            void run();
          }, wait);
          return;
        }
        if (!st.pending) return;
        if (!getClientAuthSession()) {
          st.pending = null;
          warnBlocked('Cursor move', 'move_cursor', 'gesture', 'pointing');
          return;
        }
        const target = st.pending;
        st.pending = null;
        st.inFlight = true;
        st.lastAt = Date.now();
        const res = await postGesture({ action: 'pointer_move', x: target.x, y: target.y });
        st.inFlight = false;
        if (!res.ok && res.status !== 403 && Date.now() - st.lastErrorLog > 4000) {
          st.lastErrorLog = Date.now();
          pushHistory({
            source: 'gesture',
            gesture: 'pointing',
            label: 'Cursor move failed',
            command: 'pointer_move',
            ok: false,
            message: res.message,
          });
        }
        if (st.pending) {
          st.timer = window.setTimeout(() => {
            st.timer = null;
            void run();
          }, 28);
        }
      };
      void run();
    },
    [postGesture, pushHistory, warnBlocked]
  );

  // -------------------------------------------------------------------------
  // Command execution (local UI commands + server pointer/desktop commands)
  // -------------------------------------------------------------------------

  const executeCommand = useCallback(
    async (rawCommand: string, opts: ExecuteOptions = {}): Promise<boolean> => {
      const command = rawCommand.trim();
      const source = opts.source ?? 'gesture';
      const label = opts.label ?? command;
      if (!(GESTURE_COMMANDS as readonly string[]).includes(command)) {
        pushHistory({ source, gesture: opts.gesture, label, command, ok: false, message: 'Not in gesture allow-list.' });
        return false;
      }
      if (!requireAuth(label, command, source, opts.gesture)) return false;

      // Cursor modes are continuous, driven by cursor events from the engine.
      if (command === 'move_cursor' || command === 'precision_cursor' || command === 'fast_cursor') {
        return true;
      }
      if (command === 'noop') return true;

      // ---- Local AURA / UI commands (work from any view) -------------------
      if (command === 'show_processes' || command === 'toggle_nodes') {
        // Persist the toggle so background claps affect views that are not
        // currently mounted (the 3D graph lives in Visualisation; the process
        // panel lives in System Control) and fire live events for mounted ones.
        let nextGraph = false;
        let nextPanel = true;
        try {
          const g = window.localStorage.getItem('aura.graph.showProcesses');
          const pnl = window.localStorage.getItem('aura.system.showProcesses');
          nextGraph = g === null ? false : g !== '1';
          nextPanel = pnl === null ? true : pnl !== '1';
          window.localStorage.setItem('aura.graph.showProcesses', nextGraph ? '1' : '0');
          window.localStorage.setItem('aura.system.showProcesses', nextPanel ? '1' : '0');
        } catch {
          // storage unavailable — events still toggle mounted views
          nextGraph = true;
          nextPanel = true;
        }
        window.dispatchEvent(new CustomEvent('aura:graph:toggle-process-nodes', { detail: { enabled: nextGraph } }));
        window.dispatchEvent(new CustomEvent('aura:system:toggle-processes', { detail: { visible: nextPanel } }));
        pushHistory({
          source,
          gesture: opts.gesture,
          label,
          command,
          ok: true,
          message: `Process nodes ${nextGraph ? 'shown' : 'hidden'} · process panel ${nextPanel ? 'shown' : 'hidden'}`,
        });
        return true;
      }
      if (command === 'toggle_listen') {
        window.dispatchEvent(new CustomEvent('aura:voice:toggle-listen'));
        pushHistory({ source, gesture: opts.gesture, label, command, ok: true, message: 'Voice listen toggled' });
        return true;
      }
      if (command === 'toggle_theme') {
        const root = document.documentElement;
        root.classList.toggle('dark');
        root.dataset.auraTheme = root.classList.contains('dark') ? 'dark' : 'light';
        pushHistory({ source, gesture: opts.gesture, label, command, ok: true, message: 'Theme class toggled' });
        return true;
      }
      if (command === 'stop_speech') {
        stopAllSpeech();
        window.dispatchEvent(new CustomEvent('aura:voice:stop'));
        pushHistory({ source, gesture: opts.gesture, label, command, ok: true, message: 'Speech stopped' });
        return true;
      }
      if (command === 'save_state') {
        try {
          window.localStorage.setItem(GESTURE_MAPPINGS_STORAGE_KEY, JSON.stringify(mappingsRef.current));
          window.localStorage.setItem(GESTURE_SETTINGS_STORAGE_KEY, JSON.stringify(settingsRef.current));
        } catch {
          // ignore storage quota errors
        }
        window.dispatchEvent(new CustomEvent('aura:state:save'));
        pushHistory({ source, gesture: opts.gesture, label, command, ok: true, message: 'Mappings & settings saved' });
        return true;
      }
      if (command === 'emergency_stop') {
        engineRef.current?.reset();
        dragActiveRef.current = false;
        moveRef.current.pending = null;
        stopAllSpeech();
        window.dispatchEvent(new CustomEvent('aura:voice:stop'));
        const res = await postGesture({ action: 'pointer_release_all' });
        pushHistory({
          source,
          gesture: opts.gesture,
          label,
          command,
          ok: res.ok,
          message: res.ok ? 'Pointer released — all actions stopped' : res.message,
        });
        return res.ok;
      }

      // ---- Zoom: AURA UI always; OS/app zoom via desktop keys as well ------
      let uiDirection: 'in' | 'out' | 'reset' | null = null;
      if (command === 'zoom_in' || command === 'content_zoom_in') uiDirection = 'in';
      else if (command === 'zoom_out' || command === 'content_zoom_out') uiDirection = 'out';
      else if (command === 'zoom_reset') uiDirection = 'reset';
      else if (command === 'interface_zoom') {
        uiDirection = opts.direction === 'out' ? 'out' : opts.direction === 'reset' ? 'reset' : 'in';
      }
      if (uiDirection) {
        window.dispatchEvent(
          new CustomEvent('aura:zoom', {
            detail: { direction: uiDirection, command, gesture: opts.gesture },
          })
        );
      }
      if (command === 'interface_zoom') {
        pushHistory({
          source,
          gesture: opts.gesture,
          label,
          command,
          ok: true,
          message: `UI zoom ${uiDirection ?? 'in'}`,
        });
        return true;
      }

      // ---- Server-side desktop / pointer commands --------------------------
      const serverCommand = command === 'drag_drop' ? 'drag_start' : command;
      const payload: Record<string, unknown> = { action: 'command', command: serverCommand };
      if (opts.direction) payload.direction = opts.direction;
      if (typeof opts.steps === 'number') payload.steps = opts.steps;
      const res = await postGesture(payload);
      pushHistory({
        source,
        gesture: opts.gesture,
        label,
        command,
        ok: res.ok,
        message: res.ok ? undefined : res.message,
      });
      return res.ok;
    },
    [postGesture, pushHistory, requireAuth]
  );

  // -------------------------------------------------------------------------
  // Gesture events → real OS pointer / commands
  // -------------------------------------------------------------------------

  const handleGestureEvent = useCallback(
    (ev: GestureEvent) => {
      const currentSettings = settingsRef.current;
      const currentMappings = mappingsRef.current;
      const mappingFor = (id: GestureId) => currentMappings.find((m) => m.id === id);

      if (ev.type === 'cursor') {
        if (!ev.dragging) {
          const m = mappingFor(ev.gesture);
          if (!m?.enabled || !CURSOR_COMMANDS.has(m.command)) return;
        }
        if (!getClientAuthSession()) {
          warnBlocked('Cursor move', 'move_cursor', 'gesture', ev.gesture);
          return;
        }
        queuePointerMove(ev.x, ev.y);
        return;
      }

      if (ev.type === 'zoom') {
        let gestureId: GestureId = ev.gesture;
        let direction: 'in' | 'out' = ev.rawDirection;
        const isPinch = ev.gesture === 'pinch_in' || ev.gesture === 'pinch_out';
        if (isPinch && currentSettings.invertPinchZoom) {
          gestureId = ev.gesture === 'pinch_in' ? 'pinch_out' : 'pinch_in';
          direction = direction === 'in' ? 'out' : 'in';
        }
        const m = mappingFor(gestureId);
        if (!m?.enabled) return;
        void executeCommand(m.command, {
          source: 'gesture',
          gesture: gestureId,
          label: m.name,
          direction,
        });
        return;
      }

      if (ev.type === 'drag_start') {
        const m = mappingFor('fist');
        if (!m?.enabled || !DRAG_START_COMMANDS.has(m.command)) return;
        if (!requireAuth(m.name, m.command, 'gesture', 'fist')) {
          engineRef.current?.reset();
          return;
        }
        dragActiveRef.current = true;
        void (async () => {
          const res = await postGesture({ action: 'command', command: 'drag_start' });
          if (!res.ok) {
            dragActiveRef.current = false;
            engineRef.current?.reset();
            await postGesture({ action: 'pointer_release_all' });
          }
          pushHistory({
            source: 'gesture',
            gesture: 'fist',
            label: `${m.name} · drag`,
            command: m.command,
            ok: res.ok,
            message: res.ok ? 'Pointer button held — move fist, open palm to drop' : res.message,
          });
        })();
        return;
      }

      if (ev.type === 'drag_end') {
        dragActiveRef.current = false;
        void (async () => {
          if (!getClientAuthSession()) {
            warnBlocked('Drop', 'drop', 'gesture', 'open_hand');
            return;
          }
          const res = await postGesture({ action: 'pointer_release_all' });
          if (ev.reason !== 'stop') {
            // Respect configured drop mapping only for history labelling; the
            // button is always released to prevent a stuck pointer.
            const dropMapping = mappingFor('open_hand');
            const palmMapping = mappingFor('palm_open');
            const dropEnabled = Boolean(
              (dropMapping?.enabled && DRAG_END_COMMANDS.has(dropMapping.command)) ||
                (palmMapping?.enabled && DRAG_END_COMMANDS.has(palmMapping.command))
            );
            pushHistory({
              source: 'gesture',
              gesture: 'open_hand',
              label: ev.reason === 'drop' ? (dropEnabled ? 'Open palm · drop' : 'Drag released') : 'Hand lost · released drag',
              command: dropMapping?.command || 'drop',
              ok: res.ok,
              message: res.ok ? 'Pointer button released' : res.message,
            });
          }
        })();
        return;
      }

      if (ev.type === 'click') {
        const m = mappingFor(ev.gesture);
        if (!m?.enabled) return;
        void executeCommand(m.command, {
          source: 'gesture',
          gesture: ev.gesture,
          label: m.name,
        });
        return;
      }

      if (ev.type === 'scroll') {
        const m = mappingFor('two_hand_scroll');
        if (!m?.enabled) return;
        void executeCommand(m.command, {
          source: 'gesture',
          gesture: 'two_hand_scroll',
          label: m.name,
          direction: ev.direction,
          steps: 2,
        });
        return;
      }

      if (ev.type === 'gesture') {
        const m = mappingFor(ev.gesture);
        if (!m?.enabled) return;
        void executeCommand(m.command, {
          source: 'gesture',
          gesture: ev.gesture,
          label: m.name,
        });
      }
    },
    [executeCommand, postGesture, pushHistory, queuePointerMove, requireAuth, warnBlocked]
  );

  // -------------------------------------------------------------------------
  // Frame processing
  // -------------------------------------------------------------------------

  const processFrameNow = useCallback(
    (now: number) => {
      const video = videoRef.current;
      const landmarker = handLandmarkerRef.current;
      const engine = engineRef.current;
      if (!video || !landmarker || !engine || !activeRef.current) return;
      if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;
      if (video.currentTime === lastVideoTimeRef.current) return;
      if (detectingRef.current) return;
      detectingRef.current = true;
      try {
        lastVideoTimeRef.current = video.currentTime;
        const ts = Math.max(lastVideoTsRef.current + 1, Math.round(now));
        lastVideoTsRef.current = ts;
        // Downscale to 320x240 so MediaPipe WASM never times out on full-HD webcams
        let source: HTMLVideoElement | HTMLCanvasElement = video;
        if (typeof document !== 'undefined') {
          let fc = frameCanvasRef.current;
          if (!fc) {
            fc = document.createElement('canvas');
            fc.width = 320;
            fc.height = 240;
            frameCanvasRef.current = fc;
          }
          const fctx = fc.getContext('2d', { willReadFrequently: false });
          if (fctx) {
            fctx.drawImage(video, 0, 0, fc.width, fc.height);
            source = fc;
          }
        }
        const res = landmarker.detectForVideo(source, ts);
        const rawHands = (res.landmarks || []).map((lm, i) => {
          const handed = res.handedness?.[i]?.[0] ?? res.handednesses?.[i]?.[0];
          return {
            landmarks: lm.map((p) => ({ x: p.x, y: p.y, z: p.z })),
            handedness: handed?.categoryName || 'Unknown',
            score: handed?.score ?? 0.8,
          };
        });
        const result = engine.processFrame({
          hands: rawHands,
          aspect: video.videoWidth / Math.max(1, video.videoHeight),
          timestamp: now,
        });
        lastFrameAtRef.current = now;
        const live = liveRef.current;
        live.hands = result.hands;
        live.gesture = result.gesture;
        live.confidence = result.confidence;
        live.handsCount = result.handsCount;
        live.pinching = result.pinching;
        live.lastResult = result;
        if (result.events.length > 0) {
          for (const ev of result.events) handleGestureEvent(ev);
        }
      } catch (err) {
        if (Date.now() - lastDetectErrorRef.current > 5000) {
          lastDetectErrorRef.current = Date.now();
          setError(`Hand tracking error: ${err instanceof Error ? err.message : String(err)}`);
        }
      } finally {
        detectingRef.current = false;
      }
    },
    [handleGestureEvent]
  );

  const startDetectionLoop = useCallback(() => {
    loopStoppedRef.current = false;
    lastAttemptAtRef.current = 0;
    lastFrameAtRef.current = 0;

    const rafLoop = () => {
      if (!activeRef.current || loopStoppedRef.current) return;
      rafRef.current = requestAnimationFrame(rafLoop);
      if (typeof document !== 'undefined' && document.hidden) return;
      const now = performance.now();
      if (now - lastAttemptAtRef.current < 45) return;
      lastAttemptAtRef.current = now;
      processFrameNow(now);
    };
    rafRef.current = requestAnimationFrame(rafLoop);

    // Fallback when rAF is paused/throttled (hidden SPA tab). Browsers throttle
    // background timers to ~1 Hz; gestures still execute once frames resume.
    detectionIntervalRef.current = window.setInterval(() => {
      if (!activeRef.current || loopStoppedRef.current) return;
      const now = performance.now();
      if (now - lastAttemptAtRef.current < 90) return;
      lastAttemptAtRef.current = now;
      processFrameNow(now);
    }, 100);
  }, [processFrameNow]);

  // -------------------------------------------------------------------------
  // Clap detection (Web Audio) — background double clap toggles process nodes
  // -------------------------------------------------------------------------

  const cleanupAudio = useCallback(() => {
    clapDetectorRef.current?.dispose();
    clapDetectorRef.current = null;
    if (audioIntervalRef.current !== null) {
      window.clearInterval(audioIntervalRef.current);
      audioIntervalRef.current = null;
    }
    try {
      audioCtxRef.current?.close();
    } catch {
      // ignore
    }
    audioCtxRef.current = null;
    audioAnalyserRef.current = null;
    clapStreamRef.current?.getTracks().forEach((t) => t.stop());
    clapStreamRef.current = null;
    liveRef.current.audioLevel = 0;
  }, []);

  const triggerClap = useCallback(
    (kind: 'single' | 'double') => {
      const gestureId: GestureId = kind === 'double' ? 'clap_double' : 'clap_single';
      const m = mappingsRef.current.find((x) => x.id === gestureId);
      if (!m?.enabled) return;
      void executeCommand(m.command, { source: 'clap', gesture: gestureId, label: m.name });
    },
    [executeCommand]
  );

  const startClapDetector = useCallback(async () => {
    cleanupAudio();
    if (!settingsRef.current.clapEnabled || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return;
    }
    setStatus((prev) => (prev.audioNote ? { ...prev, audioNote: null } : prev));
    try {
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!activeRef.current) {
        audioStream.getTracks().forEach((t) => t.stop());
        return;
      }
      // Avoid race with a previous detector start.
      clapStreamRef.current?.getTracks().forEach((t) => t.stop());
      clapStreamRef.current = audioStream;
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) {
        audioStream.getTracks().forEach((t) => t.stop());
        clapStreamRef.current = null;
        setStatus((prev) => ({ ...prev, audioNote: 'Web Audio unavailable — clap detection disabled.' }));
        return;
      }
      const ctx = new AC();
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // autoplay policy; interval still reads silence until resumed
        }
      }
      const source = ctx.createMediaStreamSource(audioStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.2;
      source.connect(analyser);
      audioAnalyserRef.current = analyser;

      const data = new Float32Array(analyser.fftSize);
      const detector = new ClapDetector({
        onSingle: () => triggerClap('single'),
        onDouble: () => {
          liveRef.current.clapCount = detector.doubleCount;
          triggerClap('double');
        },
      });
      clapDetectorRef.current = detector;

      audioIntervalRef.current = window.setInterval(() => {
        if (!activeRef.current || !settingsRef.current.clapEnabled) return;
        const an = audioAnalyserRef.current;
        if (!an) return;
        an.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        const rms = Math.sqrt(sum / data.length);
        liveRef.current.audioLevel = ClapDetector.audioLevel(rms);
        detector.processRms(rms, performance.now());
      }, 22);
    } catch {
      clapStreamRef.current?.getTracks().forEach((t) => t.stop());
      clapStreamRef.current = null;
      setStatus((prev) => ({
        ...prev,
        audioNote: 'Microphone unavailable — clap detection disabled (camera gestures still work).',
      }));
    }
  }, [cleanupAudio, triggerClap]);

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  const teardownResources = useCallback(() => {
    loopStoppedRef.current = true;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (detectionIntervalRef.current !== null) {
      window.clearInterval(detectionIntervalRef.current);
      detectionIntervalRef.current = null;
    }
    if (statusTimerRef.current !== null) {
      window.clearInterval(statusTimerRef.current);
      statusTimerRef.current = null;
    }
    if (moveRef.current.timer !== null) {
      window.clearTimeout(moveRef.current.timer);
      moveRef.current.timer = null;
    }
    moveRef.current.pending = null;
    moveRef.current.inFlight = false;
    cleanupAudio();
    const currentStream = streamRef.current;
    streamRef.current = null;
    currentStream?.getTracks().forEach((t) => t.stop());
    const video = videoRef.current;
    if (video) {
      try {
        video.srcObject = null;
      } catch {
        // ignore
      }
    }
    detectingRef.current = false;
  }, [cleanupAudio]);

  const releasePointerBeacon = useCallback(() => {
    if (!getClientAuthSession()) return;
    try {
      void fetch('/api/gesture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ action: 'pointer_release_all' }),
        keepalive: true,
      });
    } catch {
      // ignore
    }
  }, []);

  const start = useCallback(async () => {
    if (activeRef.current || startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    setError(null);
    const runId = ++runIdRef.current;
    let acquired: MediaStream | null = null;
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera API is unavailable in this browser.');
      }
      const gumStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
      acquired = gumStream;
      if (runIdRef.current !== runId) {
        gumStream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = gumStream;
      setStream(gumStream);

      const video = videoRef.current;
      if (!video) throw new Error('Hidden video element is unavailable.');
      video.srcObject = gumStream;
      await video.play().catch(() => undefined);
      await waitForVideo(video);
      if (runIdRef.current !== runId) {
        gumStream.getTracks().forEach((t) => t.stop());
        return;
      }

      const engine = engineRef.current ?? new GestureEngine(settingsRef.current, mappingsRef.current);
      engineRef.current = engine;
      engine.configure(settingsRef.current);
      engine.setMappings(mappingsRef.current);
      engine.reset();

      const landmarker = await loadHandLandmarker();
      if (runIdRef.current !== runId) {
        gumStream.getTracks().forEach((t) => t.stop());
        return;
      }
      handLandmarkerRef.current = landmarker;
      setModelReady(true);
      lastVideoTsRef.current = 0;
      lastFrameAtRef.current = 0;
      lastAttemptAtRef.current = 0;
      activeRef.current = true;
      setActive(true);
      liveRef.current = { ...EMPTY_LIVE, clapCount: clapDetectorRef.current?.doubleCount ?? 0 };

      void startClapDetector();
      startDetectionLoop();

      statusTimerRef.current = window.setInterval(() => {
        const eng = engineRef.current;
        if (!eng) return;
        const live = liveRef.current;
        const cursor = eng.getCursor();
        setStatus((prev) => ({
          ...prev,
          gesture: live.gesture,
          confidence: Math.round(live.confidence * 100),
          handsCount: live.handsCount,
          cursor,
          dragging: eng.isDragging(),
          pinching: live.pinching,
          audioLevel: live.audioLevel,
          clapCount: live.clapCount,
        }));
      }, 160);
    } catch (err) {
      if (acquired) acquired.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      teardownResources();
      const wasActive = activeRef.current;
      activeRef.current = false;
      setActive(false);
      setStream(null);
      if (wasActive) releasePointerBeacon();
      setError(err instanceof Error ? err.message : 'Unable to start gesture runtime.');
      pushHistory({
        source: 'system',
        label: 'Gesture runtime failed to start',
        command: 'start',
        ok: false,
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, [pushHistory, releasePointerBeacon, startClapDetector, startDetectionLoop, teardownResources]);

  const stop = useCallback(async () => {
    const wasActive = activeRef.current || startingRef.current;
    runIdRef.current += 1;
    activeRef.current = false;
    startingRef.current = false;
    setStarting(false);
    teardownResources();
    engineRef.current?.reset();
    dragActiveRef.current = false;
    liveRef.current = {
      ...EMPTY_LIVE,
      clapCount: clapDetectorRef.current?.doubleCount ?? 0,
    };
    setStream(null);
    setActive(false);
    setStatus((prev) => ({
      ...prev,
      gesture: null,
      confidence: 0,
      handsCount: 0,
      cursor: { x: 0.5, y: 0.5, visible: false },
      dragging: false,
      pinching: false,
      audioLevel: 0,
    }));
    releasePointerBeacon();
    if (wasActive) {
      pushHistory({
        source: 'system',
        label: 'Gesture runtime stopped',
        command: 'stop',
        ok: true,
        message: 'Camera, mic & pointer released',
      });
    }
  }, [pushHistory, releasePointerBeacon, teardownResources]);

  // -------------------------------------------------------------------------
  // Real face enrollment / verification (MediaPipe face landmarks → 40-D descriptor)
  // Liveness: the server issues a random action (blink / smile / open-mouth);
  // we capture a short sequence of frames with blendshape scores so a static
  // photo or replayed single descriptor cannot pass.
  // -------------------------------------------------------------------------

  const captureFaceFrame = useCallback(async (t: number): Promise<FaceCaptureFrame> => {
    const video = videoRef.current;
    if (!video || !streamRef.current || video.readyState < 2 || video.videoWidth === 0) {
      throw new Error('Start the gesture camera first — face authentication uses the live camera.');
    }
    const landmarker = await loadFaceLandmarker();
    const targetW = Math.min(320, video.videoWidth);
    const targetH = Math.max(1, Math.round((video.videoHeight * targetW) / Math.max(1, video.videoWidth)));
    let fc = faceCanvasRef.current;
    if (!fc) {
      fc = document.createElement('canvas');
      faceCanvasRef.current = fc;
    }
    if (fc.width !== targetW || fc.height !== targetH) {
      fc.width = targetW;
      fc.height = targetH;
    }
    const fctx = fc.getContext('2d');
    const inputSource: HTMLCanvasElement | HTMLVideoElement = fctx
      ? (fctx.drawImage(video, 0, 0, targetW, targetH), fc)
      : video;
    const result = landmarker.detect(inputSource);
    const lm = result.faceLandmarks?.[0];
    if (!lm || lm.length < 468) {
      throw new Error('No face detected — face the camera in even lighting and retry.');
    }
    const descriptor = computeFaceDescriptor(
      lm.map((p) => ({ x: p.x, y: p.y, z: p.z })),
      video.videoWidth / Math.max(1, video.videoHeight)
    );
    if (!descriptor) throw new Error('Could not compute face geometry — retry.');
    const categories = result.faceBlendshapes?.[0]?.categories ?? [];
    const blend = (name: string) =>
      categories.find((c) => c.categoryName === name)?.score ?? 0;
    return {
      signature: encodeFaceSignature(descriptor),
      blink: (blend('eyeBlinkLeft') + blend('eyeBlinkRight')) / 2,
      smile: (blend('mouthSmileLeft') + blend('mouthSmileRight')) / 2,
      jawOpen: blend('jawOpen'),
      t,
    };
  }, []);

  const enrollFace = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (faceBusyRef.current) return { ok: false, message: 'Face operation already running.' };
    faceBusyRef.current = true;
    setFaceBusy(true);
    setFaceMessage(null);
    try {
      const { signature } = await captureFaceFrame(0);
      const video = videoRef.current!;
      const canvas = document.createElement('canvas');
      canvas.width = 96;
      canvas.height = 96;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const size = Math.min(video.videoWidth, video.videoHeight);
        const sx = (video.videoWidth - size) / 2;
        const sy = (video.videoHeight - size) / 2;
        ctx.drawImage(video, sx, sy, size, size, 0, 0, 96, 96);
      }
      const appearancePatch =
        canvas.toDataURL('image/jpeg', 0.72).split(',')[1] || signature.slice(0, 24);
      const res = await fetch('/api/auth-gate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'enroll-face',
          name: 'Owner',
          signature,
          appearancePatch,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || `Enrollment failed (HTTP ${res.status}).`);
      }
      await refreshAuth();
      const message = 'Face geometry enrolled locally. Verify your face to unlock gesture actions.';
      setFaceMessage(message);
      pushHistory({
        source: 'system',
        label: 'Face enrolled',
        command: 'enroll-face',
        ok: true,
        message: '40-D face landmark descriptor stored',
      });
      return { ok: true, message };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Face enrollment failed.';
      setFaceMessage(message);
      return { ok: false, message };
    } finally {
      faceBusyRef.current = false;
      setFaceBusy(false);
    }
  }, [captureFaceFrame, pushHistory, refreshAuth]);

  const verifyFace = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (faceBusyRef.current) return { ok: false, message: 'Face operation already running.' };
    faceBusyRef.current = true;
    setFaceBusy(true);
    setFaceMessage(null);
    try {
      setFaceMessage('Loading face model…');
      await loadFaceLandmarker();

      // 1. Request a single-use random liveness action from the server AFTER
      //    the WASM model is ready so model load time never eats the capture window.
      const challengeRes = await fetch('/api/auth-gate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'face-challenge' }),
      });
      const challengeJson = (await challengeRes.json().catch(() => null)) as {
        ok?: boolean;
        token?: string;
        instruction?: string;
        challenge?: string;
        error?: string;
      } | null;
      if (!challengeRes.ok || !challengeJson?.token) {
        throw new Error(challengeJson?.error || 'Could not request a face liveness challenge.');
      }
      setFaceMessage(`Liveness check — ${challengeJson.instruction || 'follow the prompt'}. Capturing now…`);

      // 2. Capture a short sequence of live frames with blendshape scores.
      const frames: FaceCaptureFrame[] = [];
      const captureMs = 3200;
      const intervalMs = 50;
      const startedAt = Date.now();
      let lastError: unknown = null;
      for (;;) {
        const elapsed = Math.min(captureMs, Date.now() - startedAt);
        try {
          frames.push(await captureFaceFrame(elapsed));
        } catch (err) {
          lastError = err;
        }
        if (elapsed >= captureMs || frames.length >= 40) break;
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
      if (frames.length < 6) {
        throw new Error(
          lastError instanceof Error
            ? lastError.message
            : 'Could not capture enough live face frames — hold your face in frame and retry.'
        );
      }

      // 3. Submit the frames; the server checks geometry consistency, the
      //    requested liveness action and the enrolled descriptor before issuing
      //    the auth session.
      const res = await fetch('/api/auth-gate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify-face',
          challengeToken: challengeJson.token,
          frames,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        score?: number;
        liveness?: string;
        error?: string;
        session?: Partial<ClientAuthSession> | null;
      } | null;
      if (!res.ok || !json?.ok) {
        const score = typeof json?.score === 'number' ? ` (similarity ${json.score.toFixed(2)})` : '';
        throw new Error(
          json?.error || `Face not recognised${score}. Retry with steady lighting or re-enroll.`
        );
      }
      // The verify-face endpoint issues the auth session server-side after the
      // liveness capture and descriptor match; the browser only stores it.
      const session = storeServerAuthSession(json.session);
      if (!session) {
        throw new Error('Face matched, but the server did not issue an auth session.');
      }
      await refreshAuth();
      const message = `Face verified with liveness (${json.liveness ?? 'passed'}, similarity ${(json.score ?? 0).toFixed(2)}) — gesture commands authorised.`;
      setFaceMessage(message);
      setStatus((prev) => ({ ...prev, authWarning: null }));
      pushHistory({
        source: 'system',
        label: 'Face verified',
        command: 'verify-face',
        ok: true,
        message: `Session unlocked (liveness ${json.liveness ?? 'ok'}, score ${(json.score ?? 0).toFixed(2)})`,
      });
      return { ok: true, message };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Face verification failed.';
      setFaceMessage(message);
      pushHistory({
        source: 'system',
        label: 'Face verification failed',
        command: 'verify-face',
        ok: false,
        message,
      });
      return { ok: false, message };
    } finally {
      faceBusyRef.current = false;
      setFaceBusy(false);
    }
  }, [captureFaceFrame, pushHistory, refreshAuth]);

  // -------------------------------------------------------------------------
  // Manual pointer tests (used by Gesture Control buttons)
  // -------------------------------------------------------------------------

  const testPointerMove = useCallback(
    async (x: number, y: number) => {
      if (!requireAuth('Test pointer move', 'move_cursor', 'test')) return;
      const res = await postGesture({ action: 'pointer_move', x, y });
      pushHistory({
        source: 'test',
        label: `Test move → ${Math.round(x * 100)}%, ${Math.round(y * 100)}%`,
        command: 'move_cursor',
        ok: res.ok,
        message: res.ok ? res.message : res.message,
      });
    },
    [postGesture, pushHistory, requireAuth]
  );

  const testPointerClick = useCallback(async () => {
    await executeCommand('click', { source: 'test', label: 'Test left click', direction: undefined });
  }, [executeCommand]);

  const testPointerZoom = useCallback(
    async (dir: 'in' | 'out') => {
      await executeCommand(dir === 'in' ? 'zoom_in' : 'zoom_out', {
        source: 'test',
        label: `Test zoom ${dir}`,
        direction: dir,
      });
    },
    [executeCommand]
  );

  const testPointerDrag = useCallback(async () => {
    if (!requireAuth('Test drag & drop', 'drag_start', 'test')) return;
    const press = await postGesture({ action: 'command', command: 'drag_start' });
    if (!press.ok) {
      pushHistory({ source: 'test', label: 'Test drag & drop', command: 'drag_drop', ok: false, message: press.message });
      return;
    }
    const move = await postGesture({ action: 'pointer_move_relative', dx: 80, dy: 0 });
    const release = await postGesture({ action: 'pointer_release_all' });
    const ok = move.ok && release.ok;
    pushHistory({
      source: 'test',
      label: 'Test drag & drop',
      command: 'drag_drop',
      ok,
      message: ok ? 'Pressed → moved +80px → released' : move.message || release.message,
    });
  }, [postGesture, pushHistory, requireAuth]);

  // -------------------------------------------------------------------------
  // Mappings / settings persistence
  // -------------------------------------------------------------------------

  const updateMapping = useCallback(
    (
      id: GestureId,
      patch: Partial<Pick<GestureMapping, 'command' | 'enabled' | 'confidence' | 'description'>>
    ) => {
      setMappings((prev) =>
        prev.map((m) => {
          if (m.id !== id) return m;
          const next: GestureMapping = { ...m, ...patch };
          if (typeof next.command === 'string') next.command = next.command.trim() || m.command;
          if (typeof next.confidence === 'number' && Number.isFinite(next.confidence)) {
            next.confidence = Math.min(100, Math.max(40, Math.round(next.confidence)));
          }
          if (typeof next.description === 'string' && !next.description.trim()) next.description = m.description;
          return next;
        })
      );
    },
    []
  );

  const resetMappings = useCallback(() => {
    setMappings(DEFAULT_GESTURES.map((g) => ({ ...g })));
  }, []);

  const updateSettings = useCallback((patch: Partial<GestureRuntimeSettings>) => {
    setSettings((prev) => normalizeGestureSettings({ ...prev, ...patch }));
  }, []);

  const clearHistory = useCallback(() => setHistory([]), []);

  const refreshAuthRef = useRef(refreshAuth);
  refreshAuthRef.current = refreshAuth;

  // Hydrate persisted state on the client after mount.
  useEffect(() => {
    try {
      const rawMappings = window.localStorage.getItem(GESTURE_MAPPINGS_STORAGE_KEY);
      if (rawMappings) {
        const merged = mergeGestureMappings(JSON.parse(rawMappings));
        mappingsRef.current = merged;
        setMappings(merged);
      }
      const rawSettings = window.localStorage.getItem(GESTURE_SETTINGS_STORAGE_KEY);
      if (rawSettings) {
        const normalized = normalizeGestureSettings(JSON.parse(rawSettings));
        // Server-side biometric gate is authoritative; keep authRequired on.
        const safe = { ...normalized, authRequired: true };
        settingsRef.current = safe;
        setSettings(safe);
      }
    } catch {
      // corrupt storage — defaults stay
    }
    setHydrated(true);
    void refreshPointerCaps();
    void refreshAuth();

    const poll = window.setInterval(() => void refreshAuthRef.current(), 2000);
    const onAuthEvent = () => void refreshAuthRef.current();
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'aura.auth.session.v1') void refreshAuthRef.current();
    };
    window.addEventListener('aura:auth:changed', onAuthEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener('aura:auth:changed', onAuthEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, [refreshAuth, refreshPointerCaps]);

  useEffect(() => {
    mappingsRef.current = mappings;
    engineRef.current?.setMappings(mappings);
    if (!hydrated) return;
    try {
      window.localStorage.setItem(GESTURE_MAPPINGS_STORAGE_KEY, JSON.stringify(mappings));
    } catch {
      // ignore quota errors
    }
  }, [hydrated, mappings]);

  useEffect(() => {
    settingsRef.current = settings;
    engineRef.current?.configure(settings);
    if (!hydrated) return;
    try {
      window.localStorage.setItem(GESTURE_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore quota errors
    }
  }, [hydrated, settings]);

  // Restart / stop the clap detector when the setting changes while active.
  const prevClapEnabledRef = useRef(DEFAULT_GESTURE_SETTINGS.clapEnabled);
  useEffect(() => {
    if (!hydrated) {
      prevClapEnabledRef.current = settings.clapEnabled;
      return;
    }
    const prev = prevClapEnabledRef.current;
    prevClapEnabledRef.current = settings.clapEnabled;
    if (!activeRef.current || prev === settings.clapEnabled) return;
    if (settings.clapEnabled) void startClapDetector();
    else {
      cleanupAudio();
      setStatus((s) => ({ ...s, audioLevel: 0 }));
    }
  }, [cleanupAudio, hydrated, settings.clapEnabled, startClapDetector]);

  // Release camera/mic/pointer when the app unloads or this provider unmounts.
  useEffect(() => {
    const onPageHide = () => {
      if (activeRef.current) releasePointerBeacon();
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
    };
  }, [releasePointerBeacon]);

  useEffect(
    () => () => {
      const wasActive = activeRef.current;
      activeRef.current = false;
      runIdRef.current += 1;
      teardownResources();
      if (wasActive) releasePointerBeacon();
    },
    [releasePointerBeacon, teardownResources]
  );

  // HUD reads auth + status; update auth warning badge when session changes.
  const authVerified = Boolean(authSession);
  const hudGesture = status.gesture ? status.gesture.replace(/_/g, ' ') : 'idle';
  const cursorPct = `${Math.round(status.cursor.x * 100)}%, ${Math.round(status.cursor.y * 100)}%`;

  const contextValue = useMemo<GestureRuntimeContextValue>(
    () => ({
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
    }),
    [
      active,
      starting,
      modelReady,
      error,
      stream,
      start,
      stop,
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
    ]
  );

  return (
    <GestureRuntimeContext.Provider value={contextValue}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-hidden
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: 'none',
        }}
      />
      {children}
      {settings.showHud && (active || starting) && (
        <div className="pointer-events-none fixed bottom-4 right-4 z-30 w-64 rounded-2xl border border-slate-700/80 bg-slate-950/90 p-3 text-[11px] text-slate-300 shadow-2xl backdrop-blur">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-100">
              <Hand className="h-3.5 w-3.5 text-violet-400" />
              Gesture Runtime
            </span>
            {authVerified ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                <Unlock className="h-2.5 w-2.5" /> Verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                <Lock className="h-2.5 w-2.5" /> Locked
              </span>
            )}
          </div>
          {starting && !active ? (
            <p className="mt-2 text-slate-400">Starting camera & hand model…</p>
          ) : (
            <>
              <div className="mt-2 flex items-center justify-between text-[10px]">
                <span className="uppercase tracking-wider text-slate-400">{hudGesture}</span>
                <span className="tabular-nums text-slate-400">{status.confidence}%</span>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-1 text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Activity className="h-3 w-3 text-cyan-400" />
                  Hands {status.handsCount}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Move className="h-3 w-3 text-cyan-400" />
                  {cursorPct}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-[10px] text-slate-400">
                <span>Claps {status.clapCount}</span>
                {status.dragging && (
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                    Dragging
                  </span>
                )}
                {status.pinching && (
                  <span className="rounded-full border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-violet-300">
                    Pinch zoom
                  </span>
                )}
              </div>
              {status.lastAction && (
                <p className="mt-1.5 truncate border-t border-slate-800 pt-1.5 text-[10px] text-slate-400">
                  {status.lastAction}
                </p>
              )}
              {status.authWarning && (
                <p className="mt-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200">
                  {status.authWarning}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </GestureRuntimeContext.Provider>
  );
}
