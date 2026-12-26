import { describe, expect, it } from 'vitest';
import {
  GestureEngine,
  extractHandFeatures,
  type GestureFrameResult,
  type Landmark,
} from '@/lib/gesture-engine';
import { DEFAULT_GESTURES } from '@/lib/gesture-config';

type Pose =
  | 'open'
  | 'fist'
  | 'point'
  | 'two_cursor'
  | 'two_click'
  | 'peace'
  | 'pinch'
  | 'pinch_spread'
  | 'thumb_up';

function cp(p: { x: number; y: number }): Landmark {
  return { x: p.x, y: p.y, z: 0 };
}

function curled(mcp: { x: number; y: number }): Landmark[] {
  return [
    cp({ x: mcp.x, y: mcp.y + 0.03 }),
    cp({ x: mcp.x + 0.005, y: mcp.y + 0.01 }),
    cp({ x: mcp.x + 0.005, y: mcp.y + 0.02 }),
  ];
}

function extended(mcp: { x: number; y: number }, tipX: number, tipY: number): Landmark[] {
  return [
    cp({ x: mcp.x, y: mcp.y - 0.1 }),
    cp({ x: tipX, y: tipY + 0.1 }),
    cp({ x: tipX, y: tipY }),
  ];
}

/** Build a 21-point hand with a selectable finger pose, centered at `cx` shift. */
function makeHand(pose: Pose, dx = 0, dy = 0, scale = 1): Landmark[] {
  const shift = (l: Landmark): Landmark => ({
    x: 0.5 + (l.x - 0.5 + dx) * scale,
    y: 0.9 + (l.y - 0.9 + dy) * scale,
    z: 0,
  });

  const wrist = { x: 0.5, y: 0.9 };
  const indexMcp = { x: 0.56, y: 0.68 };
  const middleMcp = { x: 0.5, y: 0.65 };
  const ringMcp = { x: 0.44, y: 0.68 };
  const pinkyMcp = { x: 0.38, y: 0.72 };

  const points: Landmark[] = new Array(21);
  points[0] = cp(wrist);

  const thumbJoints = (tip: { x: number; y: number }): void => {
    points[1] = cp({ x: 0.44, y: 0.84 });
    points[2] = cp({ x: 0.43, y: 0.74 });
    points[3] = cp({ x: (0.43 + tip.x) / 2, y: (0.74 + tip.y) / 2 });
    points[4] = cp(tip);
  };
  const setFinger = (start: number, joints: Landmark[]): void => {
    for (let i = 0; i < 4; i++) points[start + i] = joints[i];
  };

  const extendAll = (): void => {
    setFinger(5, [cp(indexMcp), ...extended(indexMcp, indexMcp.x, 0.36)]);
    setFinger(9, [cp(middleMcp), ...extended(middleMcp, middleMcp.x, 0.30)]);
    setFinger(13, [cp(ringMcp), ...extended(ringMcp, ringMcp.x, 0.36)]);
    setFinger(17, [cp(pinkyMcp), ...extended(pinkyMcp, pinkyMcp.x, 0.46)]);
  };
  const curlAll = (): void => {
    setFinger(5, [cp(indexMcp), ...curled(indexMcp)]);
    setFinger(9, [cp(middleMcp), ...curled(middleMcp)]);
    setFinger(13, [cp(ringMcp), ...curled(ringMcp)]);
    setFinger(17, [cp(pinkyMcp), ...curled(pinkyMcp)]);
  };

  switch (pose) {
    case 'open':
      extendAll();
      thumbJoints({ x: 0.16, y: 0.62 });
      break;
    case 'fist':
      curlAll();
      thumbJoints({ x: 0.49, y: 0.7 });
      break;
    case 'point':
      curlAll();
      setFinger(5, [cp(indexMcp), ...extended(indexMcp, indexMcp.x, 0.36)]);
      thumbJoints({ x: 0.44, y: 0.76 });
      break;
    case 'two_cursor':
      curlAll();
      setFinger(5, [cp({ x: 0.55, y: 0.68 }), cp({ x: 0.55, y: 0.58 }), cp({ x: 0.55, y: 0.48 }), cp({ x: 0.55, y: 0.36 })]);
      setFinger(9, [cp({ x: 0.51, y: 0.65 }), cp({ x: 0.51, y: 0.55 }), cp({ x: 0.51, y: 0.45 }), cp({ x: 0.51, y: 0.36 })]);
      thumbJoints({ x: 0.44, y: 0.76 });
      break;
    case 'two_click':
      curlAll();
      setFinger(5, [cp({ x: 0.55, y: 0.68 }), cp({ x: 0.55, y: 0.58 }), cp({ x: 0.55, y: 0.48 }), cp({ x: 0.55, y: 0.36 })]);
      setFinger(9, [cp({ x: 0.51, y: 0.65 }), cp({ x: 0.51, y: 0.55 }), cp({ x: 0.51, y: 0.45 }), cp({ x: 0.51, y: 0.36 })]);
      thumbJoints({ x: 0.53, y: 0.385 });
      break;
    case 'peace':
      curlAll();
      setFinger(5, [cp({ x: 0.6, y: 0.68 }), cp({ x: 0.64, y: 0.58 }), cp({ x: 0.67, y: 0.48 }), cp({ x: 0.7, y: 0.36 })]);
      setFinger(9, [cp({ x: 0.47, y: 0.65 }), cp({ x: 0.44, y: 0.55 }), cp({ x: 0.41, y: 0.45 }), cp({ x: 0.38, y: 0.36 })]);
      thumbJoints({ x: 0.44, y: 0.76 });
      break;
    case 'pinch':
      curlAll();
      setFinger(5, [cp(indexMcp), ...extended(indexMcp, 0.56, 0.36)]);
      thumbJoints({ x: 0.57, y: 0.385 });
      break;
    case 'pinch_spread':
      curlAll();
      setFinger(5, [cp(indexMcp), ...extended(indexMcp, 0.56, 0.36)]);
      thumbJoints({ x: 0.36, y: 0.5 });
      break;
    case 'thumb_up':
      curlAll();
      points[1] = cp({ x: 0.44, y: 0.84 });
      points[2] = cp({ x: 0.32, y: 0.8 });
      points[3] = cp({ x: 0.25, y: 0.7 });
      points[4] = cp({ x: 0.2, y: 0.58 });
      break;
  }

  return points.map(shift);
}

function runFrames(
  engine: GestureEngine,
  hands: Landmark[][],
  frames = 1,
  start = 1000,
  step = 40,
  aspect = 4 / 3
): GestureFrameResult[] {
  const results: GestureFrameResult[] = [];
  for (let i = 0; i < frames; i++) {
    results.push(
      engine.processFrame({
        hands: hands.map((landmarks) => ({ landmarks, handedness: 'Right', score: 0.95 })),
        aspect,
        timestamp: start + i * step,
      })
    );
  }
  return results;
}

function allEvents(results: GestureFrameResult[]) {
  return results.flatMap((r) => r.events);
}

describe('gesture engine classification', () => {
  it('classifies core real hand poses', () => {
    const aspect = 4 / 3;
    const classify = (pose: Pose) => extractHandFeatures({ landmarks: makeHand(pose) }, aspect).features;
    expect(classify('open').gesture).toBe('open_hand');
    expect(classify('fist').gesture).toBe('fist');
    expect(classify('point').gesture).toBe('pointing');
    expect(classify('two_cursor').gesture).toBe('two_finger_cursor');
    expect(classify('two_click').gesture).toBe('two_finger_click');
    expect(classify('peace').gesture).toBe('peace');
    expect(classify('pinch').gesture).toBe('pinch');
    expect(classify('thumb_up').gesture).toBe('thumb_up');
  });
});

describe('gesture engine cursor, zoom, drag and two-hand state machine', () => {
  it('moves the cursor with one finger and two-finger click triggers a click', () => {
    const engine = new GestureEngine();
    const point = runFrames(engine, [makeHand('point')], 2);
    const cursorEvent = allEvents(point).find((e) => e.type === 'cursor');
    expect(cursorEvent).toBeTruthy();
    expect(point[point.length - 1].cursor.visible).toBe(true);
    expect(point[point.length - 1].gesture).toBe('pointing');

    const click = runFrames(engine, [makeHand('two_click')], 1, 2000);
    const clickEvent = allEvents(click).find((e) => e.type === 'click');
    expect(clickEvent).toBeTruthy();
    if (clickEvent && clickEvent.type === 'click') {
      expect(clickEvent.gesture).toBe('two_finger_click');
    }
  });

  it('maps pinch spread to zoom in and pinch close to zoom out', () => {
    const engine = new GestureEngine();
    const enter = runFrames(engine, [makeHand('pinch')], 2, 1000);
    expect(enter[enter.length - 1].pinching).toBe(true);

    const spread = runFrames(engine, [makeHand('pinch_spread')], 2, 1200);
    const zoomIn = allEvents(spread).find((e) => e.type === 'zoom' && e.gesture === 'pinch_out');
    expect(zoomIn).toBeTruthy();

    const close = runFrames(engine, [makeHand('pinch')], 2, 1400);
    const zoomOut = allEvents(close).find((e) => e.type === 'zoom' && e.gesture === 'pinch_in');
    expect(zoomOut).toBeTruthy();
  });

  it('starts a drag with a fist, moves it, and drops on open palm', () => {
    const engine = new GestureEngine();
    runFrames(engine, [makeHand('point')], 2, 1000);
    const fist = runFrames(engine, [makeHand('fist')], 3, 1100);
    const dragStart = allEvents(fist).find((e) => e.type === 'drag_start');
    expect(dragStart).toBeTruthy();
    expect(engine.isDragging()).toBe(true);

    const moving = runFrames(engine, [makeHand('fist', 0.12, -0.05)], 2, 1300);
    const dragCursor = allEvents(moving).find((e) => e.type === 'cursor' && e.dragging);
    expect(dragCursor).toBeTruthy();

    const open = runFrames(engine, [makeHand('open')], 1, 1500);
    const dragEnd = allEvents(open).find((e) => e.type === 'drag_end');
    expect(dragEnd).toBeTruthy();
    if (dragEnd && dragEnd.type === 'drag_end') {
      expect(dragEnd.reason).toBe('drop');
    }
    expect(engine.isDragging()).toBe(false);
  });

  it('supports two-hand cursor movement and two-hand zoom', () => {
    const engine = new GestureEngine();
    const point = runFrames(
      engine,
      [makeHand('point', -0.15), makeHand('point', 0.15)],
      2,
      1000
    );
    const tensorCursor = allEvents(point).find((e) => e.type === 'cursor');
    expect(tensorCursor).toBeTruthy();
    expect(point[point.length - 1].gesture).toBe('both_index');

    // Reset into open hands and spread them apart to zoom in.
    const engine2 = new GestureEngine();
    const openNear = runFrames(engine2, [makeHand('open', -0.06), makeHand('open', 0.06)], 2, 2000);
    expect(openNear[0].events.some((e) => e.type === 'zoom')).toBe(false);
    const openFar = runFrames(engine2, [makeHand('open', -0.24), makeHand('open', 0.24)], 2, 2200);
    const zoom = allEvents(openFar).find((e) => e.type === 'zoom' && e.gesture === 'two_hand_zoom');
    expect(zoom).toBeTruthy();
    if (zoom && zoom.type === 'zoom') {
      expect(zoom.rawDirection).toBe('in');
    }
  });

  it('fires two-hand click when both hands pinch simultaneously', () => {
    const engine = new GestureEngine();
    const res = runFrames(engine, [makeHand('pinch', -0.12), makeHand('pinch', 0.12)], 1, 3000);
    const click = allEvents(res).find((e) => e.type === 'click' && e.gesture === 'two_hand_click');
    expect(click).toBeTruthy();
  });

  it('respects disabled mappings and remapped commands', () => {
    const mappings = DEFAULT_GESTURES.map((m) =>
      m.id === 'pointing' ? { ...m, enabled: false } : m
    );
    const engine = new GestureEngine({}, mappings);
    const res = runFrames(engine, [makeHand('point')], 2);
    expect(allEvents(res).some((e) => e.type === 'cursor')).toBe(false);

    const engine2 = new GestureEngine();
    const fistOnly = runFrames(engine2, [makeHand('fist')], 3, 1000);
    expect(allEvents(fistOnly).some((e) => e.type === 'drag_start')).toBe(false);
  });

  it('hides the cursor after the hand leaves frame', () => {
    const engine = new GestureEngine();
    runFrames(engine, [makeHand('point')], 2, 1000);
    expect(engine.getCursor().visible).toBe(true);
    const empty = runFrames(engine, [], 2, 1700, 80);
    expect(empty[empty.length - 1].gesture).toBeNull();
    expect(engine.getCursor().visible).toBe(false);
  });
});
