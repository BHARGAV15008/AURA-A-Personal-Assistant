import crypto from 'node:crypto';
import { getDb } from './db';
import type { LiveTask, NotificationItem } from './types';

const globalForScheduler = globalThis as unknown as {
  __auraSchedulerStarted?: boolean;
  __auraSchedulerTimer?: ReturnType<typeof setInterval>;
};

export function createNotification(input: {
  title: string;
  body: string;
  kind: string;
  sourceId?: string | null;
}): NotificationItem {
  const db = getDb();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(
    'INSERT INTO notifications (id, title, body, kind, source_id, read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
  ).run(id, input.title, input.body, input.kind, input.sourceId ?? null, createdAt);

  return {
    id,
    title: input.title,
    body: input.body,
    kind: input.kind,
    sourceId: input.sourceId ?? null,
    read: false,
    createdAt,
  };
}

export function listNotifications(): { items: NotificationItem[]; unreadCount: number } {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50').all() as Array<{
    id: string;
    title: string;
    body: string;
    kind: string;
    source_id: string | null;
    read: number;
    created_at: string;
  }>;

  const items = rows.map((r) => ({
    id: r.id,
    title: r.title,
    body: r.body,
    kind: r.kind,
    sourceId: r.source_id,
    read: Boolean(r.read),
    createdAt: r.created_at,
  }));

  const unreadCount = items.filter((i) => !i.read).length;
  return { items, unreadCount };
}

export function markNotificationsRead(id?: string): void {
  const db = getDb();
  if (id) {
    db.prepare('UPDATE notifications SET read = 1 WHERE id = ?').run(id);
  } else {
    db.prepare('UPDATE notifications SET read = 1').run();
  }
}

function computeNextRunIso(schedule: string, fromMs = Date.now()): string {
  const match = schedule.match(/^every:(\d+)(s|m|h)$/i);
  if (match) {
    const qty = Number(match[1]);
    const unit = match[2].toLowerCase();
    const mult = unit === 's' ? 1000 : unit === 'm' ? 60_000 : 3_600_000;
    return new Date(fromMs + qty * mult).toISOString();
  }
  const inMatch = schedule.match(/^in:(\d+)(s|m|h)$/i);
  if (inMatch) {
    const qty = Number(inMatch[1]);
    const unit = inMatch[2].toLowerCase();
    const mult = unit === 's' ? 1000 : unit === 'm' ? 60_000 : 3_600_000;
    return new Date(fromMs + qty * mult).toISOString();
  }
  const parsed = Date.parse(schedule);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  return new Date(fromMs + 60_000).toISOString();
}

export function createLiveTask(input: {
  title: string;
  kind: LiveTask['kind'];
  schedule: string;
  payload?: Record<string, unknown>;
}): LiveTask {
  const db = getDb();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const nextRunAt = computeNextRunIso(input.schedule);
  const payload = input.payload ?? {};

  db.prepare(
    'INSERT INTO live_tasks (id, title, kind, schedule, payload_json, next_run_at, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
  ).run(id, input.title.trim(), input.kind, input.schedule, JSON.stringify(payload), nextRunAt, createdAt);

  ensureSchedulerStarted();

  return {
    id,
    title: input.title.trim(),
    kind: input.kind,
    schedule: input.schedule,
    payload,
    nextRunAt,
    enabled: true,
    createdAt,
  };
}

export function listLiveTasks(): {
  tasks: LiveTask[];
  runs: Array<{ id: string; taskId: string; status: string; summary: string; firedAt: string }>;
} {
  const db = getDb();
  const taskRows = db.prepare('SELECT * FROM live_tasks ORDER BY created_at DESC').all() as Array<{
    id: string;
    title: string;
    kind: LiveTask['kind'];
    schedule: string;
    payload_json: string;
    next_run_at: string;
    enabled: number;
    created_at: string;
  }>;

  const runRows = db.prepare('SELECT * FROM task_runs ORDER BY fired_at DESC LIMIT 30').all() as Array<{
    id: string;
    task_id: string;
    status: string;
    summary: string;
    fired_at: string;
  }>;

  return {
    tasks: taskRows.map((r) => ({
      id: r.id,
      title: r.title,
      kind: r.kind,
      schedule: r.schedule,
      payload: JSON.parse(r.payload_json),
      nextRunAt: r.next_run_at,
      enabled: Boolean(r.enabled),
      createdAt: r.created_at,
    })),
    runs: runRows.map((r) => ({
      id: r.id,
      taskId: r.task_id,
      status: r.status,
      summary: r.summary,
      firedAt: r.fired_at,
    })),
  };
}

export function deleteLiveTask(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM live_tasks WHERE id = ?').run(id);
  return res.changes > 0;
}

export function tickScheduler(): void {
  const db = getDb();
  const now = new Date();
  const nowIso = now.toISOString();
  const due = db
    .prepare('SELECT * FROM live_tasks WHERE enabled = 1 AND next_run_at <= ?')
    .all(nowIso) as Array<{
    id: string;
    title: string;
    kind: LiveTask['kind'];
    schedule: string;
    payload_json: string;
  }>;

  for (const task of due) {
    const summary =
      task.kind === 'reminder'
        ? `Reminder fired: ${task.title}`
        : task.kind === 'monitor'
        ? `Monitor check completed for "${task.title}"`
        : `ROE-scoped recon check completed for "${task.title}"`;

    db.prepare('INSERT INTO task_runs (id, task_id, status, summary, fired_at) VALUES (?, ?, ?, ?, ?)').run(
      crypto.randomUUID(),
      task.id,
      'fired',
      summary,
      nowIso
    );

    createNotification({
      title: task.title,
      body: summary,
      kind: task.kind,
      sourceId: task.id,
    });

    if (/^every:/i.test(task.schedule)) {
      const nextIso = computeNextRunIso(task.schedule, now.getTime());
      db.prepare('UPDATE live_tasks SET next_run_at = ? WHERE id = ?').run(nextIso, task.id);
    } else {
      db.prepare('UPDATE live_tasks SET enabled = 0 WHERE id = ?').run(task.id);
    }
  }
}

export function ensureSchedulerStarted(): void {
  if (globalForScheduler.__auraSchedulerStarted) return;
  globalForScheduler.__auraSchedulerStarted = true;
  globalForScheduler.__auraSchedulerTimer = setInterval(() => {
    try {
      tickScheduler();
    } catch {
      // Never crash background scheduler tick
    }
    // Scheduled workflows run on their own cadence; dynamic import avoids an import cycle.
    void import('./workflows')
      .then((m) => m.tickWorkflows())
      .catch(() => {});
  }, 5000);
}
