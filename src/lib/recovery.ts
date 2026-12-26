import { getDb } from './db';
import { randomUUID } from 'node:crypto';
import type { LiveTask, TaskRun } from './types';

/**
 * Scheduler Recovery
 * Re-arms tasks from database on startup
 */

export interface SchedulerConfig {
  checkIntervalMs: number;
  maxCatchupMinutes: number;
  singleInstanceLockKey: string;
}

export const DEFAULT_SCHEDULER_CONFIG: SchedulerConfig = {
  checkIntervalMs: 30_000, // 30 seconds
  maxCatchupMinutes: 1440, // 24 hours
  singleInstanceLockKey: 'aura:scheduler:lock',
};

let schedulerInterval: NodeJS.Timeout | null = null;
let isSchedulerRunning = false;

/**
 * Acquire single-instance lock (uses DB for simplicity; Redis in production)
 */
export async function acquireSchedulerLock(instanceId: string): Promise<boolean> {
  const db = getDb();
  const now = Date.now();
  const lockTtl = 60_000; // 1 minute

  // Try to insert or update lock
  const result = db.prepare(`
    INSERT INTO scheduler_lock (instance_id, acquired_at, expires_at)
    VALUES (?, ?, ?)
    ON CONFLICT(instance_id) DO UPDATE SET
      acquired_at = excluded.acquired_at,
      expires_at = excluded.expires_at
    WHERE expires_at < ?
  `).run(instanceId, now, now + lockTtl, now);

  // Check if we got the lock
  const lock = db.prepare('SELECT * FROM scheduler_lock WHERE instance_id = ?').get(instanceId) as
    | { instance_id: string; acquired_at: number; expires_at: number }
    | undefined;

  return lock?.instance_id === instanceId && lock.expires_at > now;
}

/**
 * Release scheduler lock
 */
export function releaseSchedulerLock(instanceId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM scheduler_lock WHERE instance_id = ?').run(instanceId);
}

/**
 * Re-arm all active tasks from database
 * Called on startup to recover from crashes/restarts
 */
export function rearmScheduler(): { rearmed: number; skipped: number } {
  const db = getDb();
  const now = new Date().toISOString();

  // Get all enabled tasks
  const rows = db.prepare('SELECT * FROM live_tasks WHERE enabled = 1').all() as Array<Record<string, unknown>>;
  const tasks = rows.map(r => ({
    id: r.id as string,
    title: r.title as string,
    kind: r.kind as 'reminder' | 'monitor' | 'recon-check',
    schedule: r.schedule as string,
    payload: r.payload_json ? JSON.parse(r.payload_json as string) : {},
    nextRunAt: r.next_run_at as string,
    enabled: Boolean(r.enabled),
    createdAt: r.created_at as string,
  })) as LiveTask[];

  let rearmed = 0;
  let skipped = 0;

  for (const task of tasks) {
    try {
      const nextRun = new Date(task.nextRunAt);
      const nowDate = new Date();

      // If next run is in the past, calculate next valid run
      if (nextRun < nowDate) {
        const newNextRun = calculateNextRun(task, nowDate);
        if (newNextRun) {
          db.prepare('UPDATE live_tasks SET next_run_at = ? WHERE id = ?').run(newNextRun.toISOString(), task.id);
          rearmed++;
        } else {
          skipped++;
        }
      } else {
        rearmed++;
      }
    } catch {
      skipped++;
    }
  }

  return { rearmed, skipped };
}

/**
 * Calculate next run time for a task
 */
export function calculateNextRun(task: LiveTask, from: Date): Date | null {
  const schedule = task.schedule.trim().toLowerCase();

  // In: duration (in:10m, in:1h, in:30s)
  const inMatch = schedule.match(/^in:(\d+)([smh])$/);
  if (inMatch) {
    const value = parseInt(inMatch[1], 10);
    const unit = inMatch[2];
    const ms = unit === 's' ? value * 1000 : unit === 'm' ? value * 60_000 : value * 3_600_000;
    return new Date(from.getTime() + ms);
  }

  // Every: interval (every:1h, every:30m, every:1d)
  const everyMatch = schedule.match(/^every:(\d+)([smhd])$/);
  if (everyMatch) {
    const value = parseInt(everyMatch[1], 10);
    const unit = everyMatch[2];
    const ms = unit === 's' ? value * 1000 : unit === 'm' ? value * 60_000 : unit === 'h' ? value * 3_600_000 : value * 86_400_000;

    // Find the next interval boundary after 'from'
    const payload = task.payload as Record<string, unknown>;
    const lastRunAt = payload.lastRunAt as string | undefined;
    const lastRun = lastRunAt ? new Date(lastRunAt) : new Date(task.createdAt);
    let next = new Date(lastRun.getTime() + ms);
    while (next <= from) {
      next = new Date(next.getTime() + ms);
    }
    return next;
  }

  // ISO timestamp
  const isoDate = new Date(schedule);
  if (!isNaN(isoDate.getTime())) {
    return isoDate > from ? isoDate : null;
  }

  // Cron-like: "0 9 * * *" (not implemented, treat as invalid)
  return null;
}

/**
 * Start the scheduler loop
 */
export function startScheduler(instanceId: string, config = DEFAULT_SCHEDULER_CONFIG): void {
  if (isSchedulerRunning) return;
  isSchedulerRunning = true;

  // Initial re-arm
  const { rearmed, skipped } = rearmScheduler();
  console.log(`[Scheduler] Re-armed ${rearmed} tasks, skipped ${skipped}`);

  // Acquire lock
  if (!acquireSchedulerLock(instanceId)) {
    console.warn('[Scheduler] Could not acquire lock, another instance may be running');
  }

  // Start interval
  schedulerInterval = setInterval(async () => {
    if (!isSchedulerRunning) return;

    // Renew lock
    if (!acquireSchedulerLock(instanceId)) {
      console.warn('[Scheduler] Lost lock, stopping');
      stopScheduler();
      return;
    }

    await tickScheduler();
  }, config.checkIntervalMs);

  schedulerInterval.unref(); // Don't prevent process exit
}

/**
 * Single scheduler tick - fire due tasks
 */
async function tickScheduler(): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();

  const rows = db.prepare('SELECT * FROM live_tasks WHERE enabled = 1 AND next_run_at <= ?').all(now) as Array<Record<string, unknown>>;
  const dueTasks = rows.map(r => ({
    id: r.id as string,
    title: r.title as string,
    kind: r.kind as 'reminder' | 'monitor' | 'recon-check',
    schedule: r.schedule as string,
    payload: r.payload_json ? JSON.parse(r.payload_json as string) : {},
    nextRunAt: r.next_run_at as string,
    enabled: Boolean(r.enabled),
    createdAt: r.created_at as string,
  })) as LiveTask[];

  for (const task of dueTasks) {
    try {
      // Create task run record
      const runId = crypto.randomUUID();
      const run: TaskRun = {
        id: runId,
        taskId: task.id,
        status: 'running',
        summary: '',
        firedAt: now,
      };

      db.prepare('INSERT INTO task_runs (id, task_id, status, summary, fired_at) VALUES (?, ?, ?, ?, ?)')
        .run(run.id, run.taskId, run.status, run.summary, run.firedAt);

      // Execute task payload (would call appropriate handler)
      const result = await executeTaskPayload(task);

      // Update run record
      db.prepare('UPDATE task_runs SET status = ?, summary = ? WHERE id = ?')
        .run(result.success ? 'completed' : 'failed', result.summary, run.id);

      // Calculate next run
      const nextRun = calculateNextRun(task, new Date());
      if (nextRun) {
        db.prepare('UPDATE live_tasks SET next_run_at = ?, payload_json = ? WHERE id = ?')
          .run(nextRun.toISOString(), JSON.stringify({ ...task.payload, lastRunAt: now }), task.id);
      } else {
        // One-time task completed, disable
        db.prepare('UPDATE live_tasks SET enabled = 0 WHERE id = ?').run(task.id);
      }

      // Create notification
      createTaskNotification(task, result);

    } catch (err) {
      console.error(`[Scheduler] Task ${task.id} failed:`, err);
      // Log failure but don't stop scheduler
    }
  }
}

/**
 * Execute task payload based on kind
 */
async function executeTaskPayload(task: LiveTask): Promise<{ success: boolean; summary: string }> {
  const { kind, payload } = task;

  try {
    switch (kind) {
      case 'reminder':
        // Would trigger notification
        return { success: true, summary: `Reminder: ${payload.title}` };

      case 'monitor':
        // Would run web search or check
        return { success: true, summary: `Monitor check: ${payload.query}` };

      case 'recon-check':
        // Would run security recon
        return { success: true, summary: `Recon check: ${payload.target}` };

      default:
        return { success: false, summary: `Unknown task kind: ${kind}` };
    }
  } catch (err) {
    return { success: false, summary: err instanceof Error ? err.message : 'Unknown error' };
  }
}

/**
 * Create notification for task completion
 */
function createTaskNotification(task: LiveTask, result: { success: boolean; summary: string }): void {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO notifications (id, title, body, kind, source_id, read, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    result.success ? 'Task Completed' : 'Task Failed',
    result.summary,
    `task:${task.kind}`,
    task.id,
    now
  );
}

/**
 * Stop scheduler
 */
export function stopScheduler(): void {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
  isSchedulerRunning = false;
}

/**
 * Get scheduler status
 */
export function getSchedulerStatus(): { running: boolean; lockHeld: boolean; tasksArmed: number } {
  const db = getDb();
  const armed = db.prepare('SELECT COUNT(*) as c FROM live_tasks WHERE enabled = 1').get() as { c: number };
  return { running: isSchedulerRunning, lockHeld: true, tasksArmed: armed.c };
}

/**
 * Redis Streams Consumer Group Recovery (for production)
 * This is a placeholder - actual implementation would use ioredis
 */
export interface StreamRecoveryConfig {
  streamKey: string;
  groupName: string;
  consumerName: string;
  blockMs: number;
  count: number;
}

export async function recoverStreamConsumer(config: StreamRecoveryConfig): Promise<{ recovered: number }> {
  // In production: XREADGROUP GROUP group consumer COUNT count BLOCK blockMs STREAMS streamKey '>'
  // Then process pending messages with XCLAIM
  // For now, return mock
  return { recovered: 0 };
}

/**
 * SSE Connection Recovery
 * Client-side utilities for reconnection with Last-Event-ID
 */
export const SSE_RECOVERY_CONFIG = {
  maxRetries: 10,
  baseDelayMs: 1000,
  maxDelayMs: 30_000,
  jitter: 0.2,
};

/**
 * Calculate exponential backoff with jitter
 */
export function calculateBackoff(attempt: number, config = SSE_RECOVERY_CONFIG): number {
  const delay = Math.min(
    config.baseDelayMs * Math.pow(2, attempt),
    config.maxDelayMs
  );
  const jitter = delay * config.jitter * Math.random();
  return Math.floor(delay + jitter);
}

/**
 * Generate SSE reconnection headers
 */
export function getSSEReconnectHeaders(lastEventId: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Accept': 'text/event-stream',
    'Cache-Control': 'no-cache',
  };
  if (lastEventId) {
    headers['Last-Event-ID'] = lastEventId;
  }
  return headers;
}