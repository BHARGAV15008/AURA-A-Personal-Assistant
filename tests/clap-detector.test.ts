import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClapDetector } from '../src/lib/clap-detector';

afterEach(() => {
  vi.useRealTimers();
});

describe('ClapDetector', () => {
  it('emits a single clap after the debounce delay and ignores quiet noise', () => {
    vi.useFakeTimers();
    const onSingle = vi.fn();
    const onDouble = vi.fn();
    const detector = new ClapDetector({ onSingle, onDouble });

    // Quiet input keeps the detector armed and schedules nothing.
    expect(detector.processRms(0.001, 10_000)).toBeNull();
    expect(detector.processRms(0.02, 10_050)).toBeNull();
    expect(onSingle).not.toHaveBeenCalled();

    // One clap registers immediately but waits for a possible second clap.
    expect(detector.processRms(0.3, 10_100)).toBeNull();
    expect(onSingle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(609);
    expect(onSingle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(onDouble).not.toHaveBeenCalled();
    expect(detector.doubleCount).toBe(0);
  });

  it('emits a double clap when two claps fall inside the 170-560 ms window', () => {
    vi.useFakeTimers();
    const onSingle = vi.fn();
    const onDouble = vi.fn();
    const counts: number[] = [];
    const detector = new ClapDetector({
      onSingle,
      onDouble,
      onDoubleCount: (c) => counts.push(c),
    });

    detector.processRms(0.25, 2_000);
    // Signal must drop below release threshold to re-arm.
    detector.processRms(0.002, 2_050);
    expect(detector.processRms(0.3, 2_200)).toBe('double');

    expect(onDouble).toHaveBeenCalledTimes(1);
    expect(onSingle).not.toHaveBeenCalled();
    expect(counts).toEqual([1]);
    expect(detector.doubleCount).toBe(1);

    vi.advanceTimersByTime(1_000);
    expect(onSingle).not.toHaveBeenCalled();

    // A second double clap increments the counter.
    detector.processRms(0.002, 3_500);
    detector.processRms(0.3, 3_600);
    detector.processRms(0.002, 3_650);
    expect(detector.processRms(0.3, 3_800)).toBe('double');
    expect(detector.doubleCount).toBe(2);
    expect(counts).toEqual([1, 2]);
  });

  it('does not fire twice without re-arming and treats too-fast claps as new singles', () => {
    vi.useFakeTimers();
    const onSingle = vi.fn();
    const onDouble = vi.fn();
    const detector = new ClapDetector({ onSingle, onDouble });

    detector.processRms(0.25, 5_000);
    // Repeated loud frames without a quiet release are ignored.
    expect(detector.processRms(0.25, 5_020)).toBeNull();
    expect(detector.processRms(0.25, 5_060)).toBeNull();

    // 100 ms later (< 170 ms) is too fast for a double: it reschedules a single.
    detector.processRms(0.001, 5_080);
    expect(detector.processRms(0.3, 5_100)).toBeNull();
    expect(detector.doubleCount).toBe(0);

    vi.advanceTimersByTime(609);
    expect(onSingle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(onDouble).not.toHaveBeenCalled();
  });

  it('treats a clap after the double window as another single and resets state between bursts', () => {
    vi.useFakeTimers();
    const onSingle = vi.fn();
    const onDouble = vi.fn();
    const detector = new ClapDetector({ onSingle, onDouble });

    detector.processRms(0.2, 1_000);
    vi.advanceTimersByTime(610);
    expect(onSingle).toHaveBeenCalledTimes(1);

    detector.processRms(0.001, 1_700);
    detector.processRms(0.2, 1_800);
    vi.advanceTimersByTime(610);
    expect(onSingle).toHaveBeenCalledTimes(2);
    expect(onDouble).not.toHaveBeenCalled();

    detector.reset();
    expect(detector.armed).toBe(true);
    expect(detector.lastClapAt).toBe(0);
    expect(detector.floor).toBe(0.014);
  });

  it('tracks a noisy floor adaptively so loud rooms do not false-trigger', () => {
    vi.useFakeTimers();
    const onSingle = vi.fn();
    const onDouble = vi.fn();
    const detector = new ClapDetector({ onSingle, onDouble });

    // Sustained room noise below the 0.05 floor-update cut-off raises the floor.
    for (let i = 0; i < 200; i++) detector.processRms(0.045, 1_000 + i * 10);
    const threshold = detector.threshold();
    expect(threshold).toBeGreaterThan(0.17);

    // A 0.1 peak no longer clears the raised threshold.
    expect(detector.processRms(0.1, 4_000)).toBeNull();
    vi.advanceTimersByTime(700);
    expect(onSingle).not.toHaveBeenCalled();

    // A genuinely loud clap still does.
    detector.processRms(0.001, 5_000);
    detector.processRms(0.35, 5_050);
    vi.advanceTimersByTime(610);
    expect(onSingle).toHaveBeenCalledTimes(1);
  });

  it('normalises audio level and cancels pending singles on dispose', () => {
    vi.useFakeTimers();
    const onSingle = vi.fn();
    const detector = new ClapDetector({ onSingle, onDouble: vi.fn() });

    expect(ClapDetector.audioLevel(0)).toBe(0);
    expect(ClapDetector.audioLevel(0.1)).toBeCloseTo(0.6);
    expect(ClapDetector.audioLevel(5)).toBe(1);

    detector.processRms(0.3, 1_000);
    detector.dispose();
    vi.advanceTimersByTime(2_000);
    expect(onSingle).not.toHaveBeenCalled();

    // Ignore non-finite readings.
    expect(detector.processRms(Number.NaN, 3_000)).toBeNull();
  });
});
