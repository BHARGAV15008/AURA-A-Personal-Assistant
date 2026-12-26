/**
 * Adaptive RMS clap detector used by the gesture runtime.
 *
 * Extracted from the browser runtime so the double-clap state machine can be
 * unit-tested without Web Audio. Feed it the RMS of each audio analysis frame
 * along with a monotonic timestamp in milliseconds.
 *
 * Behaviour:
 * - Tracks a slow-moving noise floor (only while quiet) and derives an
 *   adaptive threshold so loud rooms do not trigger false claps.
 * - Requires the signal to drop below `threshold * 0.65` before re-arming,
 *   so one clap cannot register twice.
 * - A second clap within the double-clap window fires `onDouble` immediately
 *   and cancels the pending single-clap timer. Otherwise a single clap is
 *   reported after `singleDelayMs` (default 610 ms).
 */

export interface ClapDetectorOptions {
  onSingle: () => void;
  onDouble: () => void;
  /** Optional hook to observe the cumulative double-clap count. */
  onDoubleCount?: (count: number) => void;
  /** Initial noise floor (clamped 0.004..0.06 on updates). Default 0.014. */
  floor?: number;
  singleDelayMs?: number;
  doubleWindowMinMs?: number;
  doubleWindowMaxMs?: number;
  /** When true (default), timers are unref'd in Node environments. */
  unrefTimers?: boolean;
}

const DEFAULT_FLOOR = 0.014;
const MIN_FLOOR = 0.004;
const MAX_FLOOR = 0.06;
const DEFAULT_SINGLE_DELAY_MS = 610;
const DEFAULT_DOUBLE_MIN_MS = 170;
const DEFAULT_DOUBLE_MAX_MS = 560;

export class ClapDetector {
  floor: number;
  armed = true;
  lastClapAt = 0;

  private pendingSingleTimer: ReturnType<typeof setTimeout> | null = null;
  private doubleTotal = 0;
  private readonly singleDelayMs: number;
  private readonly doubleMinMs: number;
  private readonly doubleMaxMs: number;
  private readonly unrefTimers: boolean;
  private readonly opts: ClapDetectorOptions;

  constructor(opts: ClapDetectorOptions) {
    this.opts = opts;
    this.floor = opts.floor ?? DEFAULT_FLOOR;
    this.singleDelayMs = opts.singleDelayMs ?? DEFAULT_SINGLE_DELAY_MS;
    this.doubleMinMs = opts.doubleWindowMinMs ?? DEFAULT_DOUBLE_MIN_MS;
    this.doubleMaxMs = opts.doubleWindowMaxMs ?? DEFAULT_DOUBLE_MAX_MS;
    this.unrefTimers = opts.unrefTimers !== false;
  }

  get doubleCount(): number {
    return this.doubleTotal;
  }

  /** Current adaptive trigger threshold for the present noise floor. */
  threshold(): number {
    return Math.max(0.055, this.floor * 3 + 0.04);
  }

  /** Normalised 0..1 level for HUD display. */
  static audioLevel(rms: number): number {
    return Math.min(1, rms * 6);
  }

  /** Clear pending timers and put the detector back to its initial armed state. */
  reset(): void {
    if (this.pendingSingleTimer !== null) {
      clearTimeout(this.pendingSingleTimer);
      this.pendingSingleTimer = null;
    }
    this.floor = DEFAULT_FLOOR;
    this.armed = true;
    this.lastClapAt = 0;
  }

  /** Release timers without changing the cumulative double-clap count. */
  dispose(): void {
    if (this.pendingSingleTimer !== null) {
      clearTimeout(this.pendingSingleTimer);
      this.pendingSingleTimer = null;
    }
  }

  /**
   * Process one RMS sample at `nowMs` (monotonic clock).
   * Returns the immediately emitted event, if any (`double`). Single claps
   * are emitted later from the pending timer.
   */
  processRms(rms: number, nowMs: number): 'single' | 'double' | null {
    if (!Number.isFinite(rms)) return null;
    if (rms < 0.05) {
      this.floor = Math.max(MIN_FLOOR, Math.min(MAX_FLOOR, this.floor * 0.97 + rms * 0.03));
    }
    const threshold = this.threshold();
    if (rms < threshold * 0.65) {
      this.armed = true;
      return null;
    }
    if (!this.armed || rms < threshold) return null;

    this.armed = false;
    const sinceLast = nowMs - this.lastClapAt;
    if (this.lastClapAt > 0 && sinceLast >= this.doubleMinMs && sinceLast <= this.doubleMaxMs) {
      this.lastClapAt = 0;
      this.clearPendingSingle();
      this.doubleTotal += 1;
      this.opts.onDouble();
      this.opts.onDoubleCount?.(this.doubleTotal);
      return 'double';
    }

    this.clearPendingSingle();
    this.lastClapAt = nowMs;
    const timer = setTimeout(() => {
      this.pendingSingleTimer = null;
      this.lastClapAt = 0;
      this.opts.onSingle();
    }, this.singleDelayMs);
    if (this.unrefTimers && typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
      (timer as unknown as { unref: () => void }).unref();
    }
    this.pendingSingleTimer = timer;
    return null;
  }

  private clearPendingSingle(): void {
    if (this.pendingSingleTimer !== null) {
      clearTimeout(this.pendingSingleTimer);
      this.pendingSingleTimer = null;
    }
  }
}
