/**
 * Shared gesture configuration for AURA's real hand-gesture pipeline.
 *
 * Kept free of React/DOM imports so the mapping table, command allow-list and
 * settings can be used by both the browser runtime and server-side tests.
 */

export type GestureId =
  | 'open_hand' | 'pointing' | 'pinch' | 'pinch_in' | 'pinch_out'
  | 'fist' | 'peace' | 'two_hand' | 'two_hand_zoom' | 'drag'
  | 'thumb_zoom_in' | 'thumb_zoom_out' | 'two_finger_cursor' | 'three_finger_cursor'
  | 'two_finger_click'
  | 'clap_single' | 'clap_double' | 'wave_left' | 'wave_right' | 'grab_release'
  | 'ok_sign' | 'rock_sign' | 'call_me_sign' | 'thumb_up' | 'thumb_down' | 'peace_reverse'
  | 'palm_open' | 'both_fists' | 'both_peace' | 'both_thumbs_up' | 'both_thumbs_down'
  | 'both_index' | 'i_love_you' | 'palm_fist_stop' | 'clap_rhythm' | 'snap_fingers' | 'prayer_hands'
  | 'two_hand_scroll' | 'two_hand_click';

export interface GestureMapping {
  id: GestureId;
  name: string;
  type: 'single_hand' | 'both_hands';
  description: string;
  command: string;
  enabled: boolean;
  confidence: number;
}

/**
 * Remappable command identifiers. Commands are executed only through the
 * allow-listed client dispatcher + `/api/gesture` route (never raw shell).
 */
export const GESTURE_COMMANDS = [
  // Cursor / pointer
  'move_cursor', 'precision_cursor', 'fast_cursor',
  'click', 'right_click', 'context_menu', 'confirm',
  // Drag & drop
  'drag_start', 'drag_drop', 'drop', 'drop_item', 'release',
  // Zoom & scroll
  'zoom_in', 'zoom_out', 'zoom_reset',
  'content_zoom_in', 'content_zoom_out', 'interface_zoom',
  'scroll', 'scroll_up', 'scroll_down',
  // Editing keys
  'copy', 'cut', 'paste', 'select_all', 'undo',
  // Media / volume
  'media_play_pause', 'media_next', 'volume_up', 'volume_down',
  // Windows / apps
  'switch_app', 'prev_tab', 'next_tab', 'minimize_window', 'minimize_all', 'close_window',
  // AURA / system local actions
  'screenshot', 'toggle_listen', 'show_processes', 'toggle_nodes',
  'toggle_theme', 'stop_speech', 'emergency_stop', 'save_state', 'noop',
] as const;

export type GestureCommand = (typeof GESTURE_COMMANDS)[number];

export const CURSOR_COMMANDS = new Set<string>([
  'move_cursor', 'precision_cursor', 'fast_cursor', 'drag_start', 'drag_drop', 'drop', 'drop_item', 'release',
]);

export const DRAG_START_COMMANDS = new Set<string>(['drag_start', 'drag_drop', 'drop_item']);
export const DRAG_END_COMMANDS = new Set<string>(['drop', 'release', 'drag_drop', 'drop_item']);

export const DEFAULT_GESTURES: GestureMapping[] = [
  { id: 'open_hand', name: 'Open Palm', type: 'single_hand', description: 'Open palm — drop / release drag', command: 'drop', enabled: true, confidence: 75 },
  { id: 'pointing', name: 'One-Finger Cursor', type: 'single_hand', description: 'Index finger — move cursor', command: 'move_cursor', enabled: true, confidence: 65 },
  { id: 'pinch', name: 'Pinch (hold)', type: 'single_hand', description: 'Hold pinch — context menu / right-click', command: 'context_menu', enabled: true, confidence: 75 },
  { id: 'pinch_in', name: 'Pinch In', type: 'single_hand', description: 'Bring thumb + index together — zoom out', command: 'zoom_out', enabled: true, confidence: 70 },
  { id: 'pinch_out', name: 'Pinch Out', type: 'single_hand', description: 'Spread thumb + index apart — zoom in', command: 'zoom_in', enabled: true, confidence: 70 },
  { id: 'fist', name: 'Fist (Muththi)', type: 'single_hand', description: 'Close fist — grab / start drag', command: 'drag_start', enabled: true, confidence: 72 },
  { id: 'peace', name: 'Peace Sign', type: 'single_hand', description: 'Two fingers spread — copy selected', command: 'copy', enabled: true, confidence: 75 },
  { id: 'two_hand', name: 'Two Hand Open', type: 'both_hands', description: 'Hold both palms open — switch app', command: 'switch_app', enabled: true, confidence: 80 },
  { id: 'two_hand_zoom', name: 'Two Hand Zoom', type: 'both_hands', description: 'Move both open hands apart / together — zoom in / out', command: 'interface_zoom', enabled: true, confidence: 70 },
  { id: 'drag', name: 'Drag & Drop', type: 'single_hand', description: 'Fist grab → move → open palm drop', command: 'drag_drop', enabled: true, confidence: 70 },
  { id: 'thumb_zoom_in', name: 'Thumb + Finger In', type: 'single_hand', description: 'Zoom in content', command: 'content_zoom_in', enabled: true, confidence: 80 },
  { id: 'thumb_zoom_out', name: 'Thumb + Finger Out', type: 'single_hand', description: 'Zoom out content', command: 'content_zoom_out', enabled: true, confidence: 80 },
  { id: 'two_finger_cursor', name: 'Two Finger Cursor', type: 'single_hand', description: 'Index + middle together — move cursor', command: 'move_cursor', enabled: true, confidence: 70 },
  { id: 'two_finger_click', name: 'Two-Finger Click', type: 'single_hand', description: 'Tap thumb to two extended fingers — click', command: 'click', enabled: true, confidence: 72 },
  { id: 'three_finger_cursor', name: 'Three Finger Cursor', type: 'single_hand', description: 'Three fingers — fast cursor move', command: 'fast_cursor', enabled: true, confidence: 70 },
  { id: 'clap_single', name: 'Single Clap', type: 'both_hands', description: 'Toggle listen mode', command: 'toggle_listen', enabled: true, confidence: 75 },
  { id: 'clap_double', name: 'Double Clap', type: 'both_hands', description: 'Toggle process nodes in the 3D graph', command: 'show_processes', enabled: true, confidence: 75 },
  { id: 'wave_left', name: 'Wave Left', type: 'single_hand', description: 'Swipe open hand left — previous tab / window', command: 'prev_tab', enabled: true, confidence: 70 },
  { id: 'wave_right', name: 'Wave Right', type: 'single_hand', description: 'Swipe open hand right — next tab / window', command: 'next_tab', enabled: true, confidence: 70 },
  { id: 'grab_release', name: 'Grab & Release', type: 'single_hand', description: 'Drop / place item', command: 'drop_item', enabled: true, confidence: 70 },
  { id: 'ok_sign', name: 'OK Sign', type: 'single_hand', description: 'Confirm / accept', command: 'confirm', enabled: true, confidence: 75 },
  { id: 'rock_sign', name: 'Rock Horns', type: 'single_hand', description: 'Play / pause media', command: 'media_play_pause', enabled: true, confidence: 75 },
  { id: 'call_me_sign', name: 'Call Me', type: 'single_hand', description: 'Next track / call', command: 'media_next', enabled: true, confidence: 75 },
  { id: 'thumb_up', name: 'Thumbs Up', type: 'single_hand', description: 'Volume up / like', command: 'volume_up', enabled: true, confidence: 72 },
  { id: 'thumb_down', name: 'Thumbs Down', type: 'single_hand', description: 'Volume down / dislike', command: 'volume_down', enabled: true, confidence: 72 },
  { id: 'peace_reverse', name: 'Reverse Peace', type: 'single_hand', description: 'Previous tab / window', command: 'prev_tab', enabled: true, confidence: 70 },
  { id: 'palm_open', name: 'Both Palms Open', type: 'both_hands', description: 'Emergency stop all actions', command: 'emergency_stop', enabled: true, confidence: 85 },
  { id: 'both_fists', name: 'Both Fists', type: 'both_hands', description: 'Hold both fists — minimize all windows', command: 'minimize_all', enabled: true, confidence: 80 },
  { id: 'both_peace', name: 'Both Peace', type: 'both_hands', description: 'Take screenshot', command: 'screenshot', enabled: true, confidence: 80 },
  { id: 'both_thumbs_up', name: 'Both Thumbs Up', type: 'both_hands', description: 'Reset zoom', command: 'zoom_reset', enabled: true, confidence: 75 },
  { id: 'both_thumbs_down', name: 'Both Thumbs Down', type: 'both_hands', description: 'Minimize active window', command: 'minimize_window', enabled: true, confidence: 75 },
  { id: 'both_index', name: 'Both Index Point', type: 'both_hands', description: 'Two-hand cursor — both index fingers move cursor', command: 'move_cursor', enabled: true, confidence: 72 },
  { id: 'i_love_you', name: 'I Love You', type: 'single_hand', description: 'Toggle dark / light mode', command: 'toggle_theme', enabled: true, confidence: 80 },
  { id: 'palm_fist_stop', name: 'Palm + Fist', type: 'both_hands', description: 'Stop drag / speech output', command: 'emergency_stop', enabled: true, confidence: 80 },
  { id: 'clap_rhythm', name: 'Rhythmic Clap', type: 'both_hands', description: 'Next track', command: 'media_next', enabled: true, confidence: 75 },
  { id: 'snap_fingers', name: 'Finger Snap', type: 'both_hands', description: 'Undo last action', command: 'undo', enabled: true, confidence: 70 },
  { id: 'prayer_hands', name: 'Prayer Hands', type: 'both_hands', description: 'Save current state', command: 'save_state', enabled: true, confidence: 75 },
  { id: 'two_hand_scroll', name: 'Two-Hand Scroll', type: 'both_hands', description: 'Move both open hands up / down — scroll', command: 'scroll', enabled: true, confidence: 70 },
  { id: 'two_hand_click', name: 'Two-Hand Click', type: 'both_hands', description: 'Pinch both hands — left click', command: 'click', enabled: true, confidence: 72 },
];

export interface GestureRuntimeSettings {
  /** Mirror camera input so moving your hand right moves the pointer right. */
  mirror: boolean;
  /** 0 = raw response, 0.9 = very smooth/heavy. */
  smoothing: number;
  /** Cursor gain around the centre of the active region (0.6..1.8). */
  sensitivity: number;
  /** Swap pinch-in / pinch-out zoom direction. */
  invertPinchZoom: boolean;
  /** Require a verified voice/face session before dispatching any action. */
  authRequired: boolean;
  /** Always-on clap detection (double clap = toggle process nodes). */
  clapEnabled: boolean;
  /** Floating background status HUD. */
  showHud: boolean;
}

export const DEFAULT_GESTURE_SETTINGS: GestureRuntimeSettings = {
  mirror: true,
  smoothing: 0.55,
  sensitivity: 1,
  invertPinchZoom: false,
  authRequired: true,
  clapEnabled: true,
  showHud: true,
};

export const GESTURE_MAPPINGS_STORAGE_KEY = 'aura.gesture.mappings.v2';
export const GESTURE_SETTINGS_STORAGE_KEY = 'aura.gesture.settings.v2';

export function normalizeGestureSettings(input: unknown): GestureRuntimeSettings {
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<GestureRuntimeSettings>;
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  return {
    mirror: raw.mirror !== undefined ? Boolean(raw.mirror) : DEFAULT_GESTURE_SETTINGS.mirror,
    smoothing: num(raw.smoothing, DEFAULT_GESTURE_SETTINGS.smoothing, 0, 0.9),
    sensitivity: num(raw.sensitivity, DEFAULT_GESTURE_SETTINGS.sensitivity, 0.6, 1.8),
    invertPinchZoom: Boolean(raw.invertPinchZoom),
    authRequired: raw.authRequired !== undefined ? Boolean(raw.authRequired) : true,
    clapEnabled: raw.clapEnabled !== undefined ? Boolean(raw.clapEnabled) : true,
    showHud: raw.showHud !== undefined ? Boolean(raw.showHud) : true,
  };
}

export function mergeGestureMappings(saved: unknown): GestureMapping[] {
  const defaults = DEFAULT_GESTURES.map((g) => ({ ...g }));
  if (!Array.isArray(saved)) return defaults;
  const byId = new Map<string, Partial<GestureMapping>>();
  for (const item of saved) {
    if (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string') {
      byId.set((item as { id: string }).id, item as Partial<GestureMapping>);
    }
  }
  const merged = defaults.map((base) => {
    const hit = byId.get(base.id);
    if (!hit) return base;
    return {
      ...base,
      name: typeof hit.name === 'string' && hit.name.trim() ? hit.name : base.name,
      description: typeof hit.description === 'string' && hit.description.trim() ? hit.description : base.description,
      command: typeof hit.command === 'string' && hit.command.trim() ? hit.command.trim() : base.command,
      enabled: typeof hit.enabled === 'boolean' ? hit.enabled : base.enabled,
      confidence: typeof hit.confidence === 'number' && Number.isFinite(hit.confidence)
        ? Math.min(100, Math.max(40, hit.confidence))
        : base.confidence,
    };
  });
  return merged;
}

export function gestureMappingById(mappings: GestureMapping[], id: GestureId): GestureMapping | undefined {
  return mappings.find((m) => m.id === id);
}

/** Canvas overlay connections for a 21-point MediaPipe hand. */
export const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export const HAND_TIPS = [4, 8, 12, 16, 20];
