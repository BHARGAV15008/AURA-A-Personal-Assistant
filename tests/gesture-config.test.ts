import { describe, expect, it } from 'vitest';
import {
  CURSOR_COMMANDS,
  DEFAULT_GESTURES,
  DEFAULT_GESTURE_SETTINGS,
  DRAG_END_COMMANDS,
  DRAG_START_COMMANDS,
  GESTURE_COMMANDS,
  gestureMappingById,
  mergeGestureMappings,
  normalizeGestureSettings,
} from '../src/lib/gesture-config';

describe('Gesture configuration', () => {
  it('defines 39 unique gestures whose commands are all allow-listed', () => {
    expect(DEFAULT_GESTURES.length).toBe(39);
    const ids = new Set(DEFAULT_GESTURES.map((g) => g.id));
    expect(ids.size).toBe(39);

    const allowed = new Set<string>(GESTURE_COMMANDS);
    for (const g of DEFAULT_GESTURES) {
      expect(g.name.trim().length).toBeGreaterThan(0);
      expect(g.description.trim().length).toBeGreaterThan(0);
      expect(allowed.has(g.command), `${g.id} -> ${g.command}`).toBe(true);
      expect(g.confidence).toBeGreaterThanOrEqual(40);
      expect(g.confidence).toBeLessThanOrEqual(100);
    }

    expect(gestureMappingById(DEFAULT_GESTURES, 'clap_double')?.command).toBe('show_processes');
    expect(gestureMappingById(DEFAULT_GESTURES, 'clap_single')?.command).toBe('toggle_listen');
    expect(CURSOR_COMMANDS.has('drag_start')).toBe(true);
    expect(DRAG_START_COMMANDS.has('drag_drop')).toBe(true);
    expect(DRAG_END_COMMANDS.has('drop')).toBe(true);
  });

  it('normalizes persisted settings with clamping and defaults', () => {
    expect(normalizeGestureSettings(null)).toEqual(DEFAULT_GESTURE_SETTINGS);
    expect(normalizeGestureSettings('nonsense')).toEqual(DEFAULT_GESTURE_SETTINGS);

    const clamped = normalizeGestureSettings({
      mirror: false,
      smoothing: 5,
      sensitivity: 0.1,
      invertPinchZoom: true,
      authRequired: false,
      clapEnabled: false,
      showHud: false,
    });
    expect(clamped).toEqual({
      mirror: false,
      smoothing: 0.9,
      sensitivity: 0.6,
      invertPinchZoom: true,
      authRequired: false,
      clapEnabled: false,
      showHud: false,
    });

    const low = normalizeGestureSettings({
      smoothing: -2,
      sensitivity: 99,
      mirror: 'yes',
      invertPinchZoom: 0,
    });
    expect(low.smoothing).toBe(0);
    expect(low.sensitivity).toBe(1.8);
    expect(low.mirror).toBe(true);
    expect(low.invertPinchZoom).toBe(false);
    // Missing booleans keep safe defaults.
    expect(low.authRequired).toBe(true);
    expect(low.clapEnabled).toBe(true);
    expect(low.showHud).toBe(true);

    expect(normalizeGestureSettings({ smoothing: '0.3', sensitivity: '1.5' })).toMatchObject({
      smoothing: 0.3,
      sensitivity: 1.5,
    });
    expect(normalizeGestureSettings({ smoothing: Number.NaN, sensitivity: 'abc' })).toMatchObject({
      smoothing: DEFAULT_GESTURE_SETTINGS.smoothing,
      sensitivity: DEFAULT_GESTURE_SETTINGS.sensitivity,
    });
  });

  it('merges saved mappings over defaults without dropping missing gestures', () => {
    expect(mergeGestureMappings(undefined)).toEqual(DEFAULT_GESTURES);
    expect(mergeGestureMappings('bad')).toEqual(DEFAULT_GESTURES);

    const merged = mergeGestureMappings([
      { id: 'open_hand', name: 'Release!', command: 'click', enabled: false, confidence: 120 },
      { id: 'fist', name: '   ', command: '', confidence: 10 },
      { id: 'not_a_gesture', name: 'Ignored', command: 'click' },
      null,
    ]);

    expect(merged.length).toBe(DEFAULT_GESTURES.length);
    const open = gestureMappingById(merged, 'open_hand');
    expect(open?.name).toBe('Release!');
    expect(open?.command).toBe('click');
    expect(open?.enabled).toBe(false);
    expect(open?.confidence).toBe(100);
    // Blank overrides fall back to the default mapping values.
    const fistDefault = gestureMappingById(DEFAULT_GESTURES, 'fist');
    const fist = gestureMappingById(merged, 'fist');
    expect(fist?.name).toBe(fistDefault?.name);
    expect(fist?.command).toBe(fistDefault?.command);
    expect(fist?.confidence).toBe(40);
    // Missing gestures keep defaults untouched.
    expect(gestureMappingById(merged, 'clap_double')?.command).toBe('show_processes');
  });
});
