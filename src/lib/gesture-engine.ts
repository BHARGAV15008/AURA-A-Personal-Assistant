import {
  CURSOR_COMMANDS,
  DEFAULT_GESTURE_SETTINGS,
  DEFAULT_GESTURES,
  DRAG_START_COMMANDS,
  type GestureId,
  type GestureMapping,
  type GestureRuntimeSettings,
} from './gesture-config';

export interface Landmark {
  x: number;
  y: number;
  z?: number;
}

export interface RawGestureHand {
  landmarks: Landmark[];
  handedness?: string;
  score?: number;
}

export interface Point2 {
  x: number;
  y: number;
}

export interface HandFeatures {
  handedness: string;
  score: number;
  gesture: GestureId | null;
  confidence: number;
  extended: {
    thumb: boolean;
    index: boolean;
    middle: boolean;
    ring: boolean;
    pinky: boolean;
  };
  fingerCount: number;
  pinchRatio: number;
  twoFingerGap: number;
  palmSize: number;
  palmCenter: Point2;
  cursorPoint: Point2;
  pinchPoint: Point2;
  /** Raw normalized MediaPipe landmarks (x/y in 0..1 camera space). */
  landmarks: Landmark[];
  /** Landmarks in display orientation (x mirrored if settings.mirror), ready for canvas overlay. */
  displayLandmarks: Point2[];
}

export interface GestureCursorState {
  x: number;
  y: number;
  visible: boolean;
}

export type GestureEvent =
  | { type: 'cursor'; gesture: GestureId; x: number; y: number; confidence: number; dragging: boolean }
  | { type: 'zoom'; gesture: GestureId; rawDirection: 'in' | 'out'; confidence: number }
  | { type: 'drag_start'; gesture: 'fist'; x: number; y: number; confidence: number }
  | { type: 'drag_end'; gesture: 'open_hand'; reason: 'drop' | 'lost' | 'stop'; confidence: number }
  | { type: 'click'; gesture: 'two_finger_click' | 'two_hand_click'; button: 'left'; confidence: number }
  | { type: 'scroll'; gesture: 'two_hand_scroll'; direction: 'up' | 'down'; confidence: number }
  | { type: 'gesture'; gesture: GestureId; confidence: number };

export interface GestureFrameInput {
  hands: RawGestureHand[];
  /** Camera/video aspect ratio (width / height). */
  aspect: number;
  /** Frame timestamp in milliseconds (performance.now()). */
  timestamp: number;
}

export interface GestureFrameResult {
  hands: HandFeatures[];
  handsCount: number;
  gesture: GestureId | null;
  confidence: number;
  cursor: GestureCursorState;
  dragging: boolean;
  pinching: boolean;
  events: GestureEvent[];
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function distance(a: Point2, b: Point2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a: Point2, b: Point2): Point2 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function centroid(points: Point2[]): Point2 {
  if (points.length === 0) return { x: 0.5, y: 0.5 };
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}

// ---------------------------------------------------------------------------
// Landmark → hand features
// ---------------------------------------------------------------------------

interface InternalHand {
  features: HandFeatures;
  scaled: Point2[];
}

const FINGER_JOINTS = {
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
} as const;

function isFingerExtended(scaled: Point2[], joints: readonly [number, number, number, number]): boolean {
  const [mcp, pip, , tip] = joints;
  const wrist = scaled[0];
  const pMcp = scaled[mcp];
  const pPip = scaled[pip];
  const pTip = scaled[tip];
  if (!wrist || !pMcp || !pPip || !pTip) return false;
  const mcpToTip = distance(pMcp, pTip);
  const mcpToPip = distance(pMcp, pPip);
  const wristToTip = distance(wrist, pTip);
  const wristToPip = distance(wrist, pPip);
  return mcpToTip > mcpToPip * 1.32 && wristToTip > wristToPip * 1.06;
}

export function extractHandFeatures(
  raw: RawGestureHand,
  aspect: number,
  handedness = 'Unknown',
  score = 0.8
): InternalHand {
  const landmarks = raw.landmarks;
  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 4 / 3;
  if (!landmarks || landmarks.length < 21) {
    const fallback: HandFeatures = {
      handedness,
      score,
      gesture: null,
      confidence: 0,
      extended: { thumb: false, index: false, middle: false, ring: false, pinky: false },
      fingerCount: 0,
      pinchRatio: 1,
      twoFingerGap: 1,
      palmSize: 0.01,
      palmCenter: { x: 0.5, y: 0.5 },
      cursorPoint: { x: 0.5, y: 0.5 },
      pinchPoint: { x: 0.5, y: 0.5 },
      landmarks: landmarks ?? [],
      displayLandmarks: [],
    };
    return { features: fallback, scaled: [] };
  }

  // Aspect-corrected coordinates (units of image height) for stable distance ratios.
  const scaled: Point2[] = landmarks.map((p) => ({ x: p.x * safeAspect, y: p.y }));
  const wrist = scaled[0];
  const mcp9 = scaled[9];

  const palmSize = Math.max(
    0.02,
    (distance(wrist, scaled[5]) +
      distance(wrist, mcp9) +
      distance(wrist, scaled[13]) +
      distance(wrist, scaled[17])) /
      4
  );

  const index = isFingerExtended(scaled, FINGER_JOINTS.index);
  const middle = isFingerExtended(scaled, FINGER_JOINTS.middle);
  const ring = isFingerExtended(scaled, FINGER_JOINTS.ring);
  const pinky = isFingerExtended(scaled, FINGER_JOINTS.pinky);
  const thumbExtended = distance(scaled[4], scaled[17]) > palmSize * 0.95;
  const fingerCount = [index, middle, ring, pinky].filter(Boolean).length;

  const pinchRatio = distance(scaled[4], scaled[8]) / palmSize;
  const twoFingerGap = distance(scaled[8], scaled[12]) / palmSize;
  const pinchPoint = midpoint(scaled[4], scaled[8]);
  const pinchPointDist = distance(pinchPoint, wrist) / palmSize;
  const indexTipDist = distance(wrist, scaled[8]) / palmSize;
  const allFour = index && middle && ring && pinky;
  const twoFingerShape = index && middle && !ring && !pinky;

  // Pinch detection: thumb + index tips meet away from the palm. Fist fingers curl near the wrist.
  const pinchShape =
    pinchRatio < 0.5 &&
    indexTipDist > 1.02 &&
    pinchPointDist > 0.62 &&
    !allFour &&
    !twoFingerShape;

  let gesture: GestureId | null = null;
  let confidence = 0;

  if (allFour) {
    gesture = 'open_hand';
    confidence = thumbExtended ? 0.93 : 0.82;
  } else if (twoFingerShape) {
    const thumbToMiddle = distance(scaled[4], scaled[12]) / palmSize;
    const thumbToMid = distance(scaled[4], midpoint(scaled[8], scaled[12])) / palmSize;
    const thumbTap = pinchRatio < 0.42 || thumbToMiddle < 0.45 || thumbToMid < 0.42;
    if (thumbTap) {
      gesture = 'two_finger_click';
      confidence = 0.84;
    } else if (twoFingerGap > 0.3) {
      gesture = 'peace';
      confidence = 0.84;
    } else {
      gesture = 'two_finger_cursor';
      confidence = 0.84;
    }
  } else if (pinchShape) {
    if (middle && ring && pinky) {
      gesture = 'ok_sign';
      confidence = 0.8;
    } else {
      gesture = 'pinch';
      confidence = 0.82;
    }
  } else if (index && middle && ring && !pinky) {
    gesture = 'three_finger_cursor';
    confidence = 0.82;
  } else if (index && !middle && !ring && !pinky) {
    gesture = 'pointing';
    confidence = thumbExtended ? 0.88 : 0.84;
  } else if (!index && !middle && !ring && !pinky) {
    if (thumbExtended && !index) {
      const upward = scaled[4].y < wrist.y - palmSize * 0.12;
      gesture = upward ? 'thumb_up' : 'thumb_down';
      confidence = 0.76;
    } else {
      gesture = 'fist';
      confidence = 0.88;
    }
  } else if (index && pinky && !middle && !ring) {
    gesture = thumbExtended ? 'i_love_you' : 'rock_sign';
    confidence = 0.78;
  } else if (thumbExtended && pinky && !index && !middle && !ring) {
    gesture = 'call_me_sign';
    confidence = 0.76;
  } else if (thumbExtended && index && !middle && !ring && !pinky) {
    // Thumb + index "L" shape is commonly used as pointing; keep it as pointing.
    gesture = 'pointing';
    confidence = 0.8;
  }

  const rawCenter = centroid([landmarks[0], landmarks[5], landmarks[9], landmarks[13], landmarks[17]].filter(Boolean) as Landmark[]);
  const rawIndexTip = { x: landmarks[8].x, y: landmarks[8].y };
  const rawMiddleTip = { x: landmarks[12].x, y: landmarks[12].y };
  const rawRingTip = { x: landmarks[16].x, y: landmarks[16].y };

  let cursorPoint: Point2 = rawIndexTip;
  if (gesture === 'two_finger_cursor') cursorPoint = midpoint(rawIndexTip, rawMiddleTip);
  else if (gesture === 'three_finger_cursor') cursorPoint = centroid([rawIndexTip, rawMiddleTip, rawRingTip]);
  else if (gesture === 'fist') cursorPoint = rawCenter;

  const rawPinch = midpoint(landmarks[4], landmarks[8]);

  return {
    scaled,
    features: {
      handedness,
      score,
      gesture,
      confidence,
      extended: { thumb: thumbExtended, index, middle, ring, pinky },
      fingerCount,
      pinchRatio,
      twoFingerGap,
      palmSize,
      palmCenter: { x: rawCenter.x, y: rawCenter.y },
      cursorPoint,
      pinchPoint: { x: rawPinch.x, y: rawPinch.y },
      landmarks: landmarks.map((p) => ({ x: p.x, y: p.y, z: p.z })),
      displayLandmarks: landmarks.map((p) => ({ x: p.x, y: p.y })),
    },
  };
}

// Gestures handled through dedicated continuous/semantic events (cursor, zoom, drag, click, scroll).
const CORE_HANDLED = new Set<GestureId>([
  'pointing',
  'two_finger_cursor',
  'three_finger_cursor',
  'open_hand',
  'fist',
  'pinch',
  'pinch_in',
  'pinch_out',
  'two_finger_click',
  'drag',
  'grab_release',
  'palm_open',
  'both_index',
  'two_hand_zoom',
  'two_hand_scroll',
  'two_hand_click',
  'two_hand',
  'both_fists',
  'both_peace',
  'both_thumbs_up',
  'both_thumbs_down',
  'palm_fist_stop',
]);

const CURSOR_GESTURES = new Set<GestureId>(['pointing', 'two_finger_cursor', 'three_finger_cursor']);

const HOLD_MS: Partial<Record<GestureId, number>> = {
  two_hand: 1600,
  both_fists: 750,
  both_peace: 260,
  both_thumbs_up: 260,
  both_thumbs_down: 260,
  palm_fist_stop: 260,
};

const COOLDOWN_MS: Partial<Record<GestureId, number>> = {
  two_hand: 1800,
  both_fists: 1600,
  both_peace: 1200,
  both_thumbs_up: 700,
  both_thumbs_down: 700,
  palm_fist_stop: 1300,
  thumb_up: 450,
  thumb_down: 450,
};

const DEFAULT_STATIC_HOLD_MS = 140;
const DEFAULT_STATIC_COOLDOWN_MS = 850;

const ACTIVE_MARGIN = 0.14;
const PINCH_EXIT_RATIO = 1.15;
const PINCH_ZOOM_STEP = 0.075;
const PINCH_ZOOM_THROTTLE_MS = 65;
const TWO_HAND_ZOOM_STEP = 0.055;
const TWO_HAND_ZOOM_THROTTLE_MS = 90;
const TWO_HAND_SCROLL_STEP = 0.045;
const TWO_HAND_SCROLL_THROTTLE_MS = 130;
const WAVE_DISTANCE = 0.22;
const WAVE_SPEED = 1.4; // normalized camera width per second
const WAVE_COOLDOWN_MS = 850;
const CURSOR_HIDE_DELAY_MS = 550;
const DRAG_LOST_GRACE_MS = 620;

/**
 * Pure gesture state machine. Feed it MediaPipe hand landmarks frame by frame;
 * it returns smoothed cursor coordinates and semantic events for the runtime
 * provider to execute (real OS pointer through /api/gesture).
 */
export class GestureEngine {
  private settings: GestureRuntimeSettings;
  private mappings = new Map<GestureId, GestureMapping>();

  private cursor: GestureCursorState = { x: 0.5, y: 0.5, visible: false };
  private lastCursorAt = 0;
  private lastTimestamp = 0;

  private dragging = false;
  private dragOriginScreen: Point2 = { x: 0.5, y: 0.5 };
  private dragOriginHand: Point2 = { x: 0.5, y: 0.5 };
  private dragLastSeenAt = 0;
  private dragStartAt = 0;
  private fistSince = 0;

  private pinchMode = false;
  private pinchLastEmit = 0;
  private pinchStartedAt = 0;
  private pinchLastZoomAt = 0;
  private pinchContextEmitted = false;
  private pinchLastSeenAt = 0;
  private prevPinchRatio = 1;

  private twoHandBaselineReady = false;
  private twoHandLastDistance = 0;
  private twoHandLastMidY = 0.5;
  private twoHandOpenSince = 0;
  private twoHandLastZoomAt = 0;
  private twoHandLastScrollAt = 0;
  private twoHandLastActivityAt = 0;
  private prevBothPinch = false;
  private prevBothPinchAt = 0;

  private staticCandidate: GestureId | null = null;
  private staticSince = 0;
  private staticConfidence = 0;
  private lastDiscreteAt = new Map<GestureId, number>();

  private waveTrack: Array<{ x: number; t: number }> = [];
  private lastWaveAt = 0;

  constructor(settings?: Partial<GestureRuntimeSettings>, mappings?: GestureMapping[]) {
    this.settings = { ...DEFAULT_GESTURE_SETTINGS, ...(settings ?? {}) };
    this.setMappings(mappings ?? DEFAULT_GESTURES);
  }

  configure(settings: Partial<GestureRuntimeSettings>): void {
    const prevMirror = this.settings.mirror;
    this.settings = { ...this.settings, ...settings };
    if (prevMirror !== this.settings.mirror) {
      this.waveTrack = [];
    }
  }

  getSettings(): GestureRuntimeSettings {
    return { ...this.settings };
  }

  setMappings(mappings: GestureMapping[]): void {
    this.mappings = new Map(mappings.map((m) => [m.id, m]));
  }

  getCursor(): GestureCursorState {
    return { ...this.cursor };
  }

  isDragging(): boolean {
    return this.dragging;
  }

  reset(): void {
    this.cursor.visible = false;
    this.lastCursorAt = 0;
    this.dragging = false;
    this.fistSince = 0;
    this.pinchMode = false;
    this.pinchStartedAt = 0;
    this.pinchContextEmitted = false;
    this.prevPinchRatio = 1;
    this.twoHandBaselineReady = false;
    this.twoHandOpenSince = 0;
    this.prevBothPinch = false;
    this.staticCandidate = null;
    this.staticSince = 0;
    this.waveTrack = [];
  }

  private mapping(id: GestureId): GestureMapping | undefined {
    return this.mappings.get(id);
  }

  private passesConfidence(id: GestureId, confidence: number): boolean {
    const m = this.mapping(id);
    if (!m || !m.enabled) return false;
    return confidence * 100 >= Math.max(40, m.confidence);
  }

  private recentDiscrete(id: GestureId, now: number): boolean {
    const last = this.lastDiscreteAt.get(id) ?? 0;
    const cooldown = COOLDOWN_MS[id] ?? DEFAULT_STATIC_COOLDOWN_MS;
    return now - last < cooldown;
  }

  private markDiscrete(id: GestureId, now: number): void {
    this.lastDiscreteAt.set(id, now);
  }

  /** Map a raw camera point to the pointer screen space [0..1], applying mirror, active region and gain. */
  private mapRawToScreen(point: Point2): Point2 {
    const mx = this.settings.mirror ? 1 - point.x : point.x;
    const my = point.y;
    const span = 1 - ACTIVE_MARGIN * 2;
    let x = clamp((mx - ACTIVE_MARGIN) / span, 0, 1);
    let y = clamp((my - ACTIVE_MARGIN) / span, 0, 1);
    const gain = clamp(this.settings.sensitivity, 0.6, 1.8);
    if (gain !== 1) {
      x = clamp(0.5 + (x - 0.5) * gain, 0, 1);
      y = clamp(0.5 + (y - 0.5) * gain, 0, 1);
    }
    return { x, y };
  }

  /** Two-hand cursor uses the midpoint of both index tips, mapped through the same screen transform. */
  private mapRawTwoHandToScreen(point: Point2): Point2 {
    return this.mapRawToScreen(point);
  }

  private updateCursor(target: Point2, now: number, dt: number, forceSnap = false): void {
    if (!this.cursor.visible || forceSnap) {
      this.cursor.x = target.x;
      this.cursor.y = target.y;
    } else {
      // smoothing 0 => very responsive (rate 26/s), 0.9 => gentle (rate 7/s)
      const smoothing = clamp(this.settings.smoothing, 0, 0.9);
      const rate = 26 - smoothing * 21;
      const alpha = 1 - Math.exp(-rate * dt);
      this.cursor.x += (target.x - this.cursor.x) * alpha;
      this.cursor.y += (target.y - this.cursor.y) * alpha;
    }
    this.cursor.visible = true;
    this.lastCursorAt = now;
  }

  processFrame(input: GestureFrameInput): GestureFrameResult {
    const now = input.timestamp;
    const dt = this.lastTimestamp > 0 ? clamp((now - this.lastTimestamp) / 1000, 0.001, 0.2) : 1 / 30;
    this.lastTimestamp = now;
    const aspect = Number.isFinite(input.aspect) && input.aspect > 0.2 ? input.aspect : 4 / 3;

    const rawHands = Array.isArray(input.hands) ? input.hands.slice(0, 2) : [];
    const internalHands: InternalHand[] = rawHands.map((raw) =>
      extractHandFeatures(raw, aspect, raw.handedness || 'Unknown', raw.score ?? 0.8)
    );

    // Display orientation (mirror preview if enabled).
    for (const hand of internalHands) {
      hand.features.displayLandmarks = hand.features.landmarks.map((p) => ({
        x: this.settings.mirror ? 1 - p.x : p.x,
        y: p.y,
      }));
    }

    const events: GestureEvent[] = [];
    const hands = internalHands.map((h) => h.features);

    if (!internalHands.length) {
      // Hand left frame.
      if (this.dragging) {
        if (now - this.dragLastSeenAt > DRAG_LOST_GRACE_MS) {
          this.finishDrag(events, now, 'lost');
        }
      }
      if (this.pinchMode && now - this.pinchLastSeenAt > 220) {
        this.pinchMode = false;
      }
      if (now - this.twoHandLastActivityAt > 320) {
        this.twoHandBaselineReady = false;
      }
      this.prevBothPinch = false;
      this.staticCandidate = null;
      this.waveTrack = [];
      this.fistSince = 0;
      this.prevPinchRatio = 1;
      if (this.cursor.visible && now - this.lastCursorAt > CURSOR_HIDE_DELAY_MS && !this.dragging) {
        this.cursor.visible = false;
      }
      return {
        hands,
        handsCount: 0,
        gesture: null,
        confidence: 0,
        cursor: this.getCursor(),
        dragging: this.dragging,
        pinching: this.pinchMode,
        events,
      };
    }

    const twoHand = internalHands.length >= 2;
    let displayGesture: GestureId | null = null;
    let displayConfidence = 0;
    let zoomedThisFrame = false;

    const currentPinchShape = (h: HandFeatures): boolean => {
      return (
        h.gesture === 'pinch' ||
        h.gesture === 'ok_sign' ||
        (h.pinchRatio < 0.5 && h.extended.index && h.gesture !== 'fist')
      );
    };

    const bothOpen =
      twoHand &&
      hands.every((h) => h.gesture === 'open_hand') &&
      internalHands.length === 2;
    const bothPointing =
      twoHand &&
      hands.every((h) => h.gesture === 'pointing' || h.gesture === 'two_finger_cursor');
    const bothPinch = twoHand && hands.every((h) => currentPinchShape(h));
    const bothFists = twoHand && hands.every((h) => h.gesture === 'fist');
    const bothPeace = twoHand && hands.every((h) => h.gesture === 'peace');
    const bothThumbUp = twoHand && hands.every((h) => h.gesture === 'thumb_up');
    const bothThumbDown = twoHand && hands.every((h) => h.gesture === 'thumb_down');
    const palmFist =
      twoHand &&
      ((hands[0].gesture === 'open_hand' && hands[1].gesture === 'fist') ||
        (hands[1].gesture === 'open_hand' && hands[0].gesture === 'fist'));

    // ------- Pinch zoom (single hand) -------------------------------------
    const single = !twoHand ? internalHands[0] : null;
    const singleHand = single?.features ?? null;
    if (single && singleHand) {
      const ratio = singleHand.pinchRatio;
      const canEnterPinch =
        ratio < 0.44 &&
        singleHand.extended.index &&
        singleHand.gesture !== 'fist' &&
        singleHand.gesture !== 'open_hand' &&
        singleHand.gesture !== 'two_finger_click' &&
        singleHand.gesture !== 'two_finger_cursor' &&
        singleHand.gesture !== 'peace';
      if (!this.pinchMode && canEnterPinch) {
        this.pinchMode = true;
        this.pinchStartedAt = now;
        this.pinchLastSeenAt = now;
        this.pinchContextEmitted = false;
        this.pinchLastZoomAt = now;
        // Closing from an open hand directly into a pinch zooms out once.
        if (this.prevPinchRatio - ratio > 0.1 && this.prevPinchRatio < 2) {
          const pm = this.mapping('pinch_in');
          if (pm?.enabled && this.passesConfidenceForEvent(pm, 0.84)) {
            events.push({ type: 'zoom', gesture: 'pinch_in', rawDirection: 'out', confidence: 0.84 });
            zoomedThisFrame = true;
            this.pinchLastZoomAt = now;
          }
          this.pinchLastEmit = ratio;
        } else {
          this.pinchLastEmit = ratio;
        }
      }
      if (this.pinchMode) {
        this.pinchLastSeenAt = now;
        const delta = ratio - this.pinchLastEmit;
        if (delta >= PINCH_ZOOM_STEP && now - this.pinchLastZoomAt >= PINCH_ZOOM_THROTTLE_MS) {
          const pm = this.mapping('pinch_out');
          this.pinchLastEmit = ratio;
          this.pinchLastZoomAt = now;
          this.pinchContextEmitted = false;
          if (pm?.enabled && this.passesConfidenceForEvent(pm, 0.84)) {
            events.push({ type: 'zoom', gesture: 'pinch_out', rawDirection: 'in', confidence: 0.84 });
            zoomedThisFrame = true;
          }
        } else if (delta <= -PINCH_ZOOM_STEP && now - this.pinchLastZoomAt >= PINCH_ZOOM_THROTTLE_MS) {
          const pm = this.mapping('pinch_in');
          this.pinchLastEmit = ratio;
          this.pinchLastZoomAt = now;
          this.pinchContextEmitted = false;
          if (pm?.enabled && this.passesConfidenceForEvent(pm, 0.84)) {
            events.push({ type: 'zoom', gesture: 'pinch_in', rawDirection: 'out', confidence: 0.84 });
            zoomedThisFrame = true;
          }
        }

        // Keep the pinch mode active while spreading/closing in the working range; exit when
        // the hand fully opens, closes into a fist, or spreads past a pointing hand.
        if (
          singleHand.gesture === 'open_hand' ||
          singleHand.gesture === 'fist' ||
          ratio > PINCH_EXIT_RATIO
        ) {
          this.pinchMode = false;
        } else if (!this.pinchContextEmitted && now - this.pinchLastZoomAt > 780) {
          // Hold a steady pinch to open the context menu (right click).
          this.pinchContextEmitted = true;
          const pm = this.mapping('pinch');
          if (pm?.enabled && this.passesConfidenceForEvent(pm, 0.76)) {
            events.push({ type: 'gesture', gesture: 'pinch', confidence: 0.78 });
            this.markDiscrete('pinch', now);
          }
        }
      }
      this.prevPinchRatio = ratio;
    } else {
      // Two hands active: suppress single-hand pinch state.
      this.pinchMode = false;
      this.prevPinchRatio = 1;
    }

    // ------- Two-hand click -------------------------------------------------
    if (!this.dragging) {
      if (bothPinch && !this.prevBothPinch && now - this.prevBothPinchAt > 650) {
        const m = this.mapping('two_hand_click');
        if (m?.enabled && this.passesConfidenceForEvent(m, 0.82) && now - (this.lastDiscreteAt.get('two_hand_click') ?? 0) > 600) {
          events.push({ type: 'click', gesture: 'two_hand_click', button: 'left', confidence: 0.84 });
          this.markDiscrete('two_hand_click', now);
          this.prevBothPinchAt = now;
        }
      }
      this.prevBothPinch = bothPinch;
    } else {
      this.prevBothPinch = false;
    }

    // ------- Two-hand open: zoom / scroll / static hold --------------------
    if (bothOpen && !this.dragging && internalHands.length === 2) {
      const h0 = internalHands[0].features;
      const h1 = internalHands[1].features;
      const c0 = h0.palmCenter;
      const c1 = h1.palmCenter;
      const dist = Math.hypot((c0.x - c1.x) * aspect, c0.y - c1.y);
      const midY = (c0.y + c1.y) / 2;
      if (!this.twoHandBaselineReady) {
        this.twoHandBaselineReady = true;
        this.twoHandLastDistance = dist;
        this.twoHandLastMidY = midY;
        this.twoHandOpenSince = now;
        this.twoHandLastZoomAt = 0;
        this.twoHandLastScrollAt = 0;
        this.twoHandLastActivityAt = now;
      } else {
        const deltaD = dist - this.twoHandLastDistance;
        let emitted = false;
        if (Math.abs(deltaD) >= TWO_HAND_ZOOM_STEP && now - this.twoHandLastZoomAt >= TWO_HAND_ZOOM_THROTTLE_MS) {
          const rawDirection: 'in' | 'out' = deltaD > 0 ? 'in' : 'out';
          const m = this.mapping('two_hand_zoom');
          this.twoHandLastDistance = dist;
          this.twoHandLastZoomAt = now;
          this.twoHandLastMidY = midY;
          this.twoHandLastActivityAt = now;
          this.twoHandOpenSince = now;
          if (m?.enabled && this.passesConfidenceForEvent(m, 0.84)) {
            events.push({ type: 'zoom', gesture: 'two_hand_zoom', rawDirection, confidence: 0.86 });
            zoomedThisFrame = true;
          }
          emitted = true;
        }
        const midDelta = midY - this.twoHandLastMidY;
        if (
          !emitted &&
          now - this.twoHandLastZoomAt > 160 &&
          Math.abs(midDelta) >= TWO_HAND_SCROLL_STEP &&
          now - this.twoHandLastScrollAt >= TWO_HAND_SCROLL_THROTTLE_MS
        ) {
          const direction: 'up' | 'down' = midDelta < 0 ? 'up' : 'down';
          const m = this.mapping('two_hand_scroll');
          this.twoHandLastMidY = midY;
          this.twoHandLastScrollAt = now;
          this.twoHandLastActivityAt = now;
          this.twoHandOpenSince = now;
          if (m?.enabled && this.passesConfidenceForEvent(m, 0.82)) {
            events.push({ type: 'scroll', gesture: 'two_hand_scroll', direction, confidence: 0.84 });
          }
        }
        // Keep the zoom baseline fresh if the distance shrinks below one step without emitting,
        // so slow spreading accumulates instead of drifting.
        if (Math.abs(deltaD) < TWO_HAND_ZOOM_STEP && now - this.twoHandLastActivityAt > 350) {
          const drift = Math.abs(deltaD);
          if (drift > 0.015) {
            // Adjust anchor gently toward current distance to avoid stale baselines.
            this.twoHandLastDistance += deltaD * Math.min(1, dt * 4);
          }
        }
        // Static both-hands-open hold: switch app (requires stillness).
        if (now - this.twoHandOpenSince >= 1600 && now - this.twoHandLastActivityAt >= 1000) {
          const m = this.mapping('two_hand');
          if (m?.enabled && this.passesConfidenceForEvent(m, 0.8) && !this.recentDiscrete('two_hand', now)) {
            events.push({ type: 'gesture', gesture: 'two_hand', confidence: 0.8 });
            this.markDiscrete('two_hand', now);
            this.twoHandOpenSince = now;
          }
        }
      }
      for (const h of hands) {
        if (h.confidence > displayConfidence) {
          displayConfidence = h.confidence;
        }
      }
      if (zoomedThisFrame) displayGesture = 'two_hand_zoom';
    } else {
      if (!bothOpen) {
        this.twoHandBaselineReady = false;
        this.twoHandOpenSince = 0;
      }
    }

    // ------- Drag & drop: fist grab → move → open palm drop -----------------
    if (!this.dragging) {
      const fistHand = internalHands.find((h) => h.features.gesture === 'fist');
      const suppressDragStart = (twoHand && (bothFists || palmFist)) || this.pinchMode;
      if (fistHand && !suppressDragStart && !zoomedThisFrame) {
        if (this.fistSince === 0) this.fistSince = now;
        const fistMapping = this.mapping('fist');
        const recentCursor = this.cursor.visible || (this.lastCursorAt > 0 && now - this.lastCursorAt < 1800);
        const dragAllowed = Boolean(
          fistMapping?.enabled &&
            DRAG_START_COMMANDS.has(fistMapping.command) &&
            fistHand.features.confidence * 100 >= fistMapping.confidence &&
            recentCursor
        );
        if (dragAllowed && now - this.fistSince >= 70) {
          this.dragging = true;
          this.dragStartAt = now;
          this.dragLastSeenAt = now;
          this.dragOriginScreen = { x: this.cursor.x, y: this.cursor.y };
          this.dragOriginHand = this.mapRawToScreen(fistHand.features.palmCenter);
          this.cursor.visible = true;
          events.push({
            type: 'drag_start',
            gesture: 'fist',
            x: this.cursor.x,
            y: this.cursor.y,
            confidence: fistHand.features.confidence,
          });
        }
      } else {
        this.fistSince = 0;
      }
    }

    if (this.dragging) {
      // Drop when an open palm appears (or both hands open as a release).
      const openHand = internalHands.find((h) => h.features.gesture === 'open_hand' && h.features.confidence >= 0.75);
      if (openHand) {
        this.finishDrag(events, now, 'drop');
      } else if (internalHands.length > 0) {
        // Track any visible hand's palm for drag movement, preferring a fist hand.
        const mover = internalHands.find((h) => h.features.gesture === 'fist') ?? internalHands[0];
        this.dragLastSeenAt = now;
        const mapped = this.mapRawToScreen(mover.features.palmCenter);
        const gain = clamp(this.settings.sensitivity, 0.6, 1.8);
        const target = {
          x: clamp(this.dragOriginScreen.x + (mapped.x - this.dragOriginHand.x) * gain, 0, 1),
          y: clamp(this.dragOriginScreen.y + (mapped.y - this.dragOriginHand.y) * gain, 0, 1),
        };
        this.updateCursor(target, now, dt);
        events.push({
          type: 'cursor',
          gesture: 'fist',
          x: this.cursor.x,
          y: this.cursor.y,
          confidence: mover.features.confidence,
          dragging: true,
        });
        displayGesture = 'fist';
        displayConfidence = Math.max(displayConfidence, 0.88);
      } else if (now - this.dragLastSeenAt > DRAG_LOST_GRACE_MS) {
        this.finishDrag(events, now, 'lost');
      }
    }

    // ------- Cursor movement (pointing / two-finger / three-finger / two-hand) ---
    if (!this.dragging && !this.pinchMode && !bothOpen) {
      if (bothPointing && internalHands.length === 2) {
        const mapping = this.mapping('both_index');
        const cursorCommandOk = Boolean(mapping?.enabled && CURSOR_COMMANDS.has(mapping.command));
        if (cursorCommandOk) {
          const midpointRaw = midpoint(hands[0].cursorPoint, hands[1].cursorPoint);
          const target = this.mapRawTwoHandToScreen(midpointRaw);
          this.updateCursor(target, now, dt);
          events.push({
            type: 'cursor',
            gesture: 'both_index',
            x: this.cursor.x,
            y: this.cursor.y,
            confidence: Math.max(hands[0].confidence, hands[1].confidence),
            dragging: false,
          });
          displayGesture = 'both_index';
          displayConfidence = Math.max(hands[0].confidence, hands[1].confidence);
        }
      } else if (!twoHand) {
        const hand = hands[0];
        if (hand && CURSOR_GESTURES.has(hand.gesture as GestureId)) {
          const gid = hand.gesture as GestureId;
          const mapping = this.mapping(gid);
          const cursorCommandOk = Boolean(mapping?.enabled && CURSOR_COMMANDS.has(mapping.command));
          if (cursorCommandOk) {
            // Two-finger tap (thumb touching fingers) must not drag the cursor around while clicking.
            if (gid !== 'two_finger_click') {
              const target = this.mapRawToScreen(hand.cursorPoint);
              this.updateCursor(target, now, dt);
              events.push({
                type: 'cursor',
                gesture: gid,
                x: this.cursor.x,
                y: this.cursor.y,
                confidence: hand.confidence,
                dragging: false,
              });
            }
          }
        }
      } else if (twoHand) {
        // One pointing hand + one other hand: still allow cursor with pointing hand.
        const cursorHand = hands.find((h) => CURSOR_GESTURES.has(h.gesture as GestureId));
        if (cursorHand) {
          const gid = cursorHand.gesture as GestureId;
          const mapping = this.mapping(gid);
          if (mapping?.enabled && CURSOR_COMMANDS.has(mapping.command)) {
            const target = this.mapRawToScreen(cursorHand.cursorPoint);
            this.updateCursor(target, now, dt);
            events.push({
              type: 'cursor',
              gesture: gid,
              x: this.cursor.x,
              y: this.cursor.y,
              confidence: cursorHand.confidence,
              dragging: false,
            });
          }
        }
      }
    }

    // ------- Two-finger click (single hand) ---------------------------------
    if (!twoHand && singleHand) {
      if (singleHand.gesture === 'two_finger_click') {
        const m = this.mapping('two_finger_click');
        if (
          m?.enabled &&
          this.passesConfidenceForEvent(m, singleHand.confidence) &&
          now - (this.lastDiscreteAt.get('two_finger_click') ?? 0) > 430 &&
          this.cursor.visible &&
          this.lastCursorAt > 0 &&
          now - this.lastCursorAt < 1800
        ) {
          events.push({
            type: 'click',
            gesture: 'two_finger_click',
            button: 'left',
            confidence: singleHand.confidence,
          });
          this.markDiscrete('two_finger_click', now);
        }
      }
    }

    // ------- Wave left / right (single open hand swipe) --------------------
    if (!twoHand && singleHand && singleHand.gesture === 'open_hand' && !this.dragging) {
      const displayX = this.settings.mirror ? 1 - singleHand.palmCenter.x : singleHand.palmCenter.x;
      this.waveTrack.push({ x: displayX, t: now });
      while (this.waveTrack.length && now - this.waveTrack[0].t > 460) {
        this.waveTrack.shift();
      }
      const first = this.waveTrack[0];
      if (first && now - first.t >= 60) {
        const dx = displayX - first.x;
        const elapsed = (now - first.t) / 1000;
        if (Math.abs(dx) >= WAVE_DISTANCE && Math.abs(dx) / elapsed >= WAVE_SPEED && now - this.lastWaveAt > WAVE_COOLDOWN_MS) {
          const gid: GestureId = dx > 0 ? 'wave_right' : 'wave_left';
          const m = this.mapping(gid);
          if (m?.enabled && this.passesConfidenceForEvent(m, singleHand.confidence)) {
            events.push({ type: 'gesture', gesture: gid, confidence: singleHand.confidence });
            this.markDiscrete(gid, now);
            this.lastWaveAt = now;
            this.waveTrack = [];
          }
        }
      }
    } else {
      this.waveTrack = [];
    }

    // ------- Two-hand static gestures ---------------------------------------
    if (twoHand) {
      let twoHandStatic: GestureId | null = null;
      let twoHandConfidence = 0.84;
      if (bothFists) {
        twoHandStatic = 'both_fists';
        twoHandConfidence = 0.86;
      } else if (bothPeace) {
        twoHandStatic = 'both_peace';
        twoHandConfidence = 0.84;
      } else if (bothThumbUp) {
        twoHandStatic = 'both_thumbs_up';
        twoHandConfidence = 0.8;
      } else if (bothThumbDown) {
        twoHandStatic = 'both_thumbs_down';
        twoHandConfidence = 0.8;
      } else if (palmFist) {
        twoHandStatic = 'palm_fist_stop';
        twoHandConfidence = 0.86;
      }

      if (twoHandStatic) {
        if (this.staticCandidate !== twoHandStatic) {
          this.staticCandidate = twoHandStatic;
          this.staticSince = now;
          this.staticConfidence = twoHandConfidence;
        } else {
          this.staticConfidence = Math.max(this.staticConfidence, twoHandConfidence);
        }
        // Emergency palm+fist stops any active drag immediately after short confirmation.
        if (twoHandStatic === 'palm_fist_stop' && this.dragging) {
          this.finishDrag(events, now, 'stop');
        }
        const hold = HOLD_MS[twoHandStatic] ?? 260;
        if (
          !bothOpen &&
          twoHandStatic !== 'both_fists' &&
          // both_fists may be held while the engine is not dragging; allowed
          (twoHandStatic !== 'palm_fist_stop' || !this.dragging)
        ) {
          // handled below
        }
        // Emit even when a drag was just stopped for palm_fist_stop; skip other patterns while dragging.
        if (now - this.staticSince >= hold && !this.recentDiscrete(twoHandStatic, now)) {
          const m = this.mapping(twoHandStatic);
          if (
            m?.enabled &&
            this.passesConfidenceForEvent(m, this.staticConfidence) &&
            (!this.dragging || twoHandStatic === 'palm_fist_stop' || twoHandStatic === 'both_fists')
          ) {
            events.push({ type: 'gesture', gesture: twoHandStatic, confidence: this.staticConfidence });
            this.markDiscrete(twoHandStatic, now);
            this.staticSince = now;
            displayGesture = twoHandStatic;
            displayConfidence = this.staticConfidence;
          }
        }
      } else {
        this.staticCandidate = null;
        this.staticSince = 0;
      }
    } else {
      // ------- Single-hand static gestures --------------------------------
      const hand = singleHand;
      if (hand && hand.gesture && !CORE_HANDLED.has(hand.gesture)) {
        if (this.staticCandidate !== hand.gesture) {
          this.staticCandidate = hand.gesture;
          this.staticSince = now;
          this.staticConfidence = hand.confidence;
        } else {
          this.staticConfidence = Math.max(this.staticConfidence, hand.confidence);
        }
        const hold = HOLD_MS[hand.gesture] ?? DEFAULT_STATIC_HOLD_MS;
        if (
          now - this.staticSince >= hold &&
          !this.recentDiscrete(hand.gesture, now)
        ) {
          const m = this.mapping(hand.gesture);
          if (m?.enabled && this.passesConfidenceForEvent(m, this.staticConfidence)) {
            events.push({ type: 'gesture', gesture: hand.gesture, confidence: this.staticConfidence });
            this.markDiscrete(hand.gesture, now);
            this.staticSince = now;
          }
        }
      } else if (hand && hand.gesture && hand.gesture !== 'pinch') {
        this.staticCandidate = null;
        this.staticSince = 0;
      }
    }

    // ------- Display gesture (dominant) ------------------------------------
    if (!displayGesture) {
      if (zoomedThisFrame) {
        // displayGesture already set for two-hand; for pinch pick from the last zoom event.
        const zoomEv = [...events].reverse().find((e) => e.type === 'zoom');
        if (zoomEv && zoomEv.type === 'zoom' && zoomEv.gesture.startsWith('pinch')) {
          displayGesture = zoomEv.gesture;
          displayConfidence = zoomEv.confidence;
        }
      }
    }
    if (!displayGesture) {
      if (this.dragging) {
        displayGesture = 'fist';
        displayConfidence = Math.max(displayConfidence, 0.88);
      } else if (twoHand) {
        if (bothPointing) {
          displayGesture = 'both_index';
          displayConfidence = Math.max(hands[0].confidence, hands[1].confidence);
        } else if (bothOpen) {
          displayGesture = twoHandStaticActive(this.staticCandidate, this.staticSince, now, 'two_hand') ?? 'two_hand_zoom';
          displayConfidence = Math.max(displayConfidence, 0.82);
        } else {
          const h0 = hands[0];
          const h1 = hands[1];
          const best = h0.confidence >= h1.confidence ? h0 : h1;
          displayGesture = best.gesture;
          displayConfidence = best.confidence;
        }
      } else if (singleHand) {
        if (this.pinchMode) {
          displayGesture = 'pinch';
          displayConfidence = Math.max(0.8, singleHand.confidence);
        } else {
          displayGesture = singleHand.gesture;
          displayConfidence = singleHand.confidence;
        }
      }
    }

    // Cursor auto-hide after pointer gestures end.
    if (!this.dragging && this.cursor.visible && now - this.lastCursorAt > CURSOR_HIDE_DELAY_MS) {
      this.cursor.visible = false;
    }

    return {
      hands,
      handsCount: hands.length,
      gesture: displayGesture,
      confidence: displayConfidence,
      cursor: this.getCursor(),
      dragging: this.dragging,
      pinching: this.pinchMode,
      events,
    };
  }

  private finishDrag(events: GestureEvent[], now: number, reason: 'drop' | 'lost' | 'stop'): void {
    if (!this.dragging) return;
    this.dragging = false;
    this.fistSince = 0;
    this.dragLastSeenAt = now;
    events.push({
      type: 'drag_end',
      gesture: 'open_hand',
      reason,
      confidence: 0.86,
    });
    // Keep the cursor visible briefly at the drop location, then let it fade.
    this.lastCursorAt = now;
  }

  private passesConfidenceForEvent(mapping: GestureMapping, confidence: number): boolean {
    if (!mapping.enabled) return false;
    return confidence * 100 >= Math.max(40, mapping.confidence);
  }
}

function twoHandStaticActive(
  candidate: GestureId | null,
  since: number,
  now: number,
  target: GestureId
): GestureId | null {
  if (candidate === target && now - since >= (HOLD_MS[target] ?? 1600)) return target;
  return null;
}

// Keep midpoint/distance helpers exported for overlay/tests without duplicating math.
export { distance as pointDistance, midpoint as pointMidpoint };
