import crypto from 'node:crypto';
import { getDb, getSettings } from './db';
import { createNotification } from './scheduler';
import { executeTool } from './tools';
import { runAgentLoop } from './llm';
import type { ToolResult } from './types';

export interface WorkflowStep {
  id: string;
  type: 'tool' | 'agent';
  tool?: string;
  args?: Record<string, unknown>;
  prompt?: string;
}

export interface Workflow {
  id: string;
  userId: string;
  name: string;
  description: string;
  schedule: string;
  steps: WorkflowStep[];
  enabled: boolean;
  notifyOnComplete: boolean;
  nextRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowStepLog {
  stepId: string;
  type: 'tool' | 'agent';
  tool?: string;
  status: 'completed' | 'failed';
  durationMs: number;
  output: unknown;
  error?: string;
}

export interface WorkflowRun {
  id: string;
  workflowId: string;
  userId: string;
  workflowName: string;
  status: 'completed' | 'failed';
  input: Record<string, unknown>;
  output: string;
  log: WorkflowStepLog[];
  startedAt: string;
  finishedAt: string;
  durationMs: number;
}

export interface WorkflowInput {
  name: string;
  description?: string;
  schedule?: string;
  steps: WorkflowStep[];
  enabled?: boolean;
  notifyOnComplete?: boolean;
}

const STEP_ID_RE = /^[a-z][a-z0-9_]{0,30}$/;

function ensureTables() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS workflows (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      schedule TEXT NOT NULL DEFAULT '',
      steps_json TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      notify_on_complete INTEGER NOT NULL DEFAULT 0,
      next_run_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, name)
    );

    CREATE TABLE IF NOT EXISTS workflow_runs (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT 'default',
      workflow_name TEXT NOT NULL,
      status TEXT NOT NULL,
      input_json TEXT NOT NULL,
      output TEXT NOT NULL,
      log_json TEXT NOT NULL,
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL,
      duration_ms INTEGER NOT NULL
    );
  `);
}

const SEED_WORKFLOWS: WorkflowInput[] = [
  {
    name: 'morning-digest',
    description: 'Time, weather, reminders, notifications, memories, and knowledge base in one brief.',
    schedule: '',
    steps: [{ id: 'brief', type: 'tool', tool: 'morning_brief', args: { city: '{{input.city}}' } }],
    enabled: true,
    notifyOnComplete: true,
  },
  {
    name: 'system-health',
    description: 'Collect runtime telemetry and compile a system health report.',
    schedule: '',
    steps: [
      { id: 'telemetry', type: 'tool', tool: 'system_telemetry', args: {} },
      { id: 'report', type: 'tool', tool: 'generate_report', args: { topic: 'System Health & Telemetry' } },
    ],
    enabled: true,
    notifyOnComplete: false,
  },
  {
    name: 'deep-research',
    description: 'Search the web for a topic, then ask the active AI model to write a grounded brief.',
    schedule: '',
    steps: [
      { id: 'search', type: 'tool', tool: 'web_search', args: { query: '{{input.query}}' } },
      {
        id: 'brief',
        type: 'agent',
        prompt:
          'Write a concise research brief (max 200 words) for the topic "{{input.query}}". Ground it in these search results and note uncertainty:\n\n{{steps.search.data.results}}',
      },
    ],
    enabled: true,
    notifyOnComplete: true,
  },
  {
    name: 'text-transform-kit',
    description: 'Demo custom-tool workflow: uppercase, reverse, and hash the input text.',
    schedule: '',
    steps: [
      { id: 'upper', type: 'tool', tool: 'text_upper', args: { text: '{{input.text}}' } },
      { id: 'reversed', type: 'tool', tool: 'text_reverse', args: { text: '{{steps.upper.data.result}}' } },
      { id: 'digest', type: 'tool', tool: 'hash_compute', args: { text: '{{input.text}}', algorithm: 'sha256' } },
    ],
    enabled: true,
    notifyOnComplete: false,
  },
  {
    name: 'code-security-audit',
    description: 'Scan the workspace for languages and leaked secrets, then ask the AI model for a prioritized review.',
    schedule: '',
    steps: [
      { id: 'repo', type: 'tool', tool: 'repo_scan', args: {} },
      { id: 'secrets', type: 'tool', tool: 'secret_scan', args: {} },
      {
        id: 'review',
        type: 'agent',
        prompt:
          'You are a senior application security engineer. Using the repository scan and secret scan results below, write a prioritized security review with concrete file-level fixes. Separate verified findings from recommendations and note anything that needs manual review.\n\nRepository scan:\n{{steps.repo.data}}\n\nSecret scan:\n{{steps.secrets.data}}',
      },
    ],
    enabled: true,
    notifyOnComplete: true,
  },
  {
    name: 'arxiv-research-brief',
    description: 'Search arXiv for a topic and turn the papers into a concise research brief with citations.',
    schedule: '',
    steps: [
      { id: 'papers', type: 'tool', tool: 'arxiv_search', args: { query: '{{input.query}}', maxResults: 5 } },
      {
        id: 'brief',
        type: 'agent',
        prompt:
          'Write a concise research brief (max 250 words) on "{{input.query}}". Synthesize the arXiv papers below, compare methods, and cite titles and arXiv IDs. State limitations and open questions.\n\n{{steps.papers.data}}',
      },
    ],
    enabled: true,
    notifyOnComplete: true,
  },
  {
    name: 'security-posture-check',
    description: 'ROE-gated security headers and TLS inspection for an authorized target, summarized by the AI model.',
    schedule: '',
    steps: [
      { id: 'headers', type: 'tool', tool: 'security_headers', args: { url: 'https://{{input.target}}' } },
      { id: 'tls', type: 'tool', tool: 'tls_inspect', args: { target: '{{input.target}}' } },
      {
        id: 'summary',
        type: 'agent',
        prompt:
          'Summarize the authorized security posture check for {{input.target}}. Report the header grade, missing controls, TLS protocol/cipher/expiry, and prioritize remediation. Clearly separate verified tool output from recommendations, and never claim actions outside the ROE scope.\n\nSecurity headers:\n{{steps.headers.data}}\n\nTLS inspection:\n{{steps.tls.data}}',
      },
    ],
    enabled: true,
    notifyOnComplete: true,
  },
];

const SEED_VERSION = 'seed-v2';

function ensureSeeded(userId: string) {
  ensureTables();
  const db = getDb();
  const marker = db
    .prepare('SELECT value_json FROM settings WHERE user_id = ? AND key = ?')
    .get(userId, 'workflows_seeded') as { value_json: string } | undefined;
  if (marker?.value_json === SEED_VERSION) return;
  // Mark seeded first so concurrent callers don't race and duplicate seeds.
  db.prepare('INSERT OR REPLACE INTO settings (user_id, key, value_json) VALUES (?, ?, ?)').run(
    userId,
    'workflows_seeded',
    SEED_VERSION
  );
  for (const wf of SEED_WORKFLOWS) {
    const res = createWorkflow(userId, wf, true);
    if (!res.ok && !res.errors.some((e) => e.includes('already exists'))) {
      console.warn('[workflows] seed skipped:', wf.name, res.errors.join('; '));
    }
  }
}

interface WorkflowRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  schedule: string;
  steps_json: string;
  enabled: number;
  notify_on_complete: number;
  next_run_at: string | null;
  created_at: string;
  updated_at: string;
}

function parseWorkflowRow(r: WorkflowRow): Workflow {
  let steps: WorkflowStep[] = [];
  try {
    steps = JSON.parse(r.steps_json);
  } catch {
    steps = [];
  }
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    description: r.description,
    schedule: r.schedule,
    steps,
    enabled: Boolean(r.enabled),
    notifyOnComplete: Boolean(r.notify_on_complete),
    nextRunAt: r.next_run_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function validateWorkflow(input: Partial<WorkflowInput>): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const name = String(input.name ?? '').trim();
  if (name.length < 2 || name.length > 80) errors.push('Workflow name must be 2-80 characters.');
  if (!Array.isArray(input.steps) || input.steps.length === 0) {
    errors.push('Workflow requires at least one step.');
  } else if (input.steps.length > 20) {
    errors.push('Workflow supports at most 20 steps.');
  } else {
    const seen = new Set<string>();
    for (const step of input.steps) {
      if (!step || typeof step !== 'object') {
        errors.push('Each step must be an object.');
        continue;
      }
      if (!STEP_ID_RE.test(String(step.id ?? ''))) {
        errors.push(`Step id "${step.id}" must be lowercase snake_case (e.g. "search").`);
      } else if (seen.has(step.id)) {
        errors.push(`Duplicate step id "${step.id}".`);
      }
      seen.add(step.id);
      if (step.type !== 'tool' && step.type !== 'agent') {
        errors.push(`Step "${step.id}" type must be "tool" or "agent".`);
      } else if (step.type === 'tool' && !String(step.tool ?? '').trim()) {
        errors.push(`Tool step "${step.id}" requires "tool".`);
      } else if (step.type === 'agent' && !String(step.prompt ?? '').trim()) {
        errors.push(`Agent step "${step.id}" requires "prompt".`);
      }
    }
  }
  const schedule = String(input.schedule ?? '').trim();
  if (schedule && !/^every:\d+(s|m|h|d)$/i.test(schedule) && Number.isNaN(new Date(schedule).getTime())) {
    errors.push('Schedule must be empty (manual), "every:<n><s|m|h|d>", or an ISO timestamp.');
  }
  return { ok: errors.length === 0, errors };
}

export function computeNextRun(schedule: string, from: Date = new Date()): string | null {
  const s = schedule.trim();
  if (!s) return null;
  const every = s.match(/^every:(\d+)(s|m|h|d)$/i);
  if (every) {
    const n = Number(every[1]);
    const unit = every[2].toLowerCase();
    const mult = unit === 's' ? 1000 : unit === 'm' ? 60_000 : unit === 'h' ? 3_600_000 : 86_400_000;
    return new Date(from.getTime() + n * mult).toISOString();
  }
  const ts = new Date(s);
  return Number.isNaN(ts.getTime()) ? null : ts.toISOString();
}

export function listWorkflows(userId = 'default'): Workflow[] {
  ensureSeeded(userId);
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM workflows WHERE user_id = ? ORDER BY created_at ASC')
    .all(userId) as unknown as WorkflowRow[];
  return rows.map(parseWorkflowRow);
}

export function getWorkflow(userId: string, idOrName: string): Workflow | null {
  ensureSeeded(userId);
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM workflows WHERE user_id = ? AND (id = ? OR name = ?)')
    .get(userId, idOrName, idOrName) as unknown as WorkflowRow | undefined;
  return row ? parseWorkflowRow(row) : null;
}

export function createWorkflow(
  userId: string,
  input: WorkflowInput,
  seeding = false
): { ok: true; workflow: Workflow } | { ok: false; errors: string[] } {
  if (!seeding) ensureSeeded(userId);
  else ensureTables();
  const validation = validateWorkflow(input);
  if (!validation.ok) return { ok: false, errors: validation.errors };

  const db = getDb();
  const name = input.name.trim();
  const existing = db
    .prepare('SELECT id FROM workflows WHERE user_id = ? AND name = ?')
    .get(userId, name) as { id: string } | undefined;
  if (existing) return { ok: false, errors: [`A workflow named "${name}" already exists.`] };

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const schedule = (input.schedule ?? '').trim();
  const nextRunAt = schedule ? computeNextRun(schedule) : null;
  db.prepare(
    `INSERT INTO workflows (id, user_id, name, description, schedule, steps_json, enabled, notify_on_complete, next_run_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    name,
    (input.description ?? '').trim(),
    schedule,
    JSON.stringify(input.steps),
    input.enabled === false ? 0 : 1,
    input.notifyOnComplete ? 1 : 0,
    nextRunAt,
    nowIso,
    nowIso
  );
  return { ok: true, workflow: getWorkflow(userId, id) as Workflow };
}

export function updateWorkflow(
  userId: string,
  id: string,
  patch: Partial<WorkflowInput>
): { ok: true; workflow: Workflow } | { ok: false; errors: string[] } {
  const existing = getWorkflow(userId, id);
  if (!existing || existing.id !== id) return { ok: false, errors: ['Workflow not found.'] };
  const merged: WorkflowInput = {
    name: patch.name ?? existing.name,
    description: patch.description ?? existing.description,
    schedule: patch.schedule ?? existing.schedule,
    steps: patch.steps ?? existing.steps,
    enabled: patch.enabled ?? existing.enabled,
    notifyOnComplete: patch.notifyOnComplete ?? existing.notifyOnComplete,
  };
  const validation = validateWorkflow(merged);
  if (!validation.ok) return { ok: false, errors: validation.errors };

  const db = getDb();
  const nameTaken = db
    .prepare('SELECT id FROM workflows WHERE user_id = ? AND name = ? AND id != ?')
    .get(userId, merged.name.trim(), id) as { id: string } | undefined;
  if (nameTaken) return { ok: false, errors: [`A workflow named "${merged.name}" already exists.`] };

  const schedule = (merged.schedule ?? '').trim();
  const nextRunAt = schedule ? existing.nextRunAt ?? computeNextRun(schedule) : null;
  db.prepare(
    `UPDATE workflows SET name = ?, description = ?, schedule = ?, steps_json = ?, enabled = ?, notify_on_complete = ?,
       next_run_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`
  ).run(
    merged.name.trim(),
    (merged.description ?? '').trim(),
    schedule,
    JSON.stringify(merged.steps),
    merged.enabled === false ? 0 : 1,
    merged.notifyOnComplete ? 1 : 0,
    nextRunAt,
    new Date().toISOString(),
    id,
    userId
  );
  return { ok: true, workflow: getWorkflow(userId, id) as Workflow };
}

export function deleteWorkflow(userId: string, id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM workflows WHERE user_id = ? AND id = ?').run(userId, id);
  return res.changes > 0;
}

interface WorkflowRunRow {
  id: string;
  workflow_id: string;
  user_id: string;
  workflow_name: string;
  status: string;
  input_json: string;
  output: string;
  log_json: string;
  started_at: string;
  finished_at: string;
  duration_ms: number;
}

function parseRunRow(r: WorkflowRunRow): WorkflowRun {
  let input: Record<string, unknown> = {};
  let log: WorkflowStepLog[] = [];
  try {
    input = JSON.parse(r.input_json);
  } catch {
    input = {};
  }
  try {
    log = JSON.parse(r.log_json);
  } catch {
    log = [];
  }
  return {
    id: r.id,
    workflowId: r.workflow_id,
    userId: r.user_id,
    workflowName: r.workflow_name,
    status: r.status === 'failed' ? 'failed' : 'completed',
    input,
    output: r.output,
    log,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    durationMs: r.duration_ms,
  };
}

export function listWorkflowRuns(userId = 'default', workflowId?: string, limit = 20): WorkflowRun[] {
  ensureTables();
  const db = getDb();
  const rows = (
    workflowId
      ? db
          .prepare('SELECT * FROM workflow_runs WHERE user_id = ? AND workflow_id = ? ORDER BY started_at DESC LIMIT ?')
          .all(userId, workflowId, limit)
      : db
          .prepare('SELECT * FROM workflow_runs WHERE user_id = ? ORDER BY started_at DESC LIMIT ?')
          .all(userId, limit)
  ) as unknown as WorkflowRunRow[];
  return rows.map(parseRunRow);
}

// ── Template rendering ────────────────────────────────────────────────────

const PLACEHOLDER_RE = /\{\{\s*([A-Za-z0-9_.\-[\]]+)\s*\}\}/g;

function lookupPath(root: unknown, path: string): unknown {
  const parts = path.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let cur: unknown = root;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) cur = cur[Number(part)];
    else if (typeof cur === 'object') cur = (cur as Record<string, unknown>)[part];
    else return undefined;
  }
  return cur;
}

function stringifyValue(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export function renderTemplateString(template: string, ctx: Record<string, unknown>): string {
  return template.replace(PLACEHOLDER_RE, (_match, path: string) => stringifyValue(lookupPath(ctx, path)));
}

function renderTemplateValue<T>(value: T, ctx: Record<string, unknown>): T {
  if (typeof value === 'string') {
    const single = value.match(/^\{\{\s*([A-Za-z0-9_.\-[\]]+)\s*\}\}$/);
    if (single) {
      const resolved = lookupPath(ctx, single[1]);
      return (resolved === undefined ? '' : resolved) as T;
    }
    return renderTemplateString(value, ctx) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => renderTemplateValue(item, ctx)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = renderTemplateValue(val, ctx);
    }
    return out as T;
  }
  return value;
}

function summarizeStepOutput(type: 'tool' | 'agent', result: unknown): string {
  if (type === 'agent') {
    const text = (result as { text?: string })?.text ?? '';
    return text;
  }
  const res = result as ToolResult;
  const data = (res?.data ?? {}) as Record<string, unknown>;
  if (typeof data.output === 'string' && data.output) return data.output;
  if (typeof data.markdown === 'string' && data.markdown) return data.markdown;
  if (typeof data.reportMd === 'string' && data.reportMd) return data.reportMd;
  if (typeof data.result === 'string' || typeof data.result === 'number') return String(data.result);
  return JSON.stringify(res);
}

export async function runWorkflow(
  workflow: Workflow,
  input: Record<string, unknown>,
  userId = 'default'
): Promise<WorkflowRun> {
  const runId = crypto.randomUUID();
  const startedAt = new Date();
  const log: WorkflowStepLog[] = [];
  const stepsContext: Record<string, unknown> = {};
  const ctx = (): Record<string, unknown> => ({ input, steps: stepsContext });

  let status: WorkflowRun['status'] = 'completed';
  let output = '';

  for (const step of workflow.steps) {
    const stepStarted = Date.now();
    if (step.type === 'tool') {
      const args = renderTemplateValue(step.args ?? {}, ctx());
      const res = await executeTool(step.tool as string, args, `workflow:${workflow.id}`, userId);
      stepsContext[step.id] = res;
      log.push({
        stepId: step.id,
        type: 'tool',
        tool: step.tool,
        status: res.ok ? 'completed' : 'failed',
        durationMs: Date.now() - stepStarted,
        output: res,
        error: res.ok ? undefined : res.error,
      });
      if (!res.ok) {
        status = 'failed';
        output = res.error || `Step "${step.id}" failed.`;
        break;
      }
      output = summarizeStepOutput('tool', res);
    } else {
      const prompt = typeof step.prompt === 'string' ? renderTemplateString(step.prompt, ctx()).trim() : '';
      if (!prompt) {
        status = 'failed';
        output = `Step "${step.id}" produced an empty prompt.`;
        log.push({
          stepId: step.id,
          type: 'agent',
          status: 'failed',
          durationMs: Date.now() - stepStarted,
          output: null,
          error: output,
        });
        break;
      }
      let text = '';
      try {
        text = await runAgentLoop(
          prompt,
          [],
          getSettings(userId),
          `workflow:${workflow.id}`,
          {
            onToken: (delta) => {
              text += delta;
            },
            onToolCall: () => {},
            onToolResult: () => {},
            onCitation: () => {},
          },
          userId
        );
      } catch (err) {
        text = '';
        status = 'failed';
        output = err instanceof Error ? err.message : 'Agent step failed.';
        log.push({
          stepId: step.id,
          type: 'agent',
          status: 'failed',
          durationMs: Date.now() - stepStarted,
          output: null,
          error: output,
        });
        break;
      }
      const stepOut = { ok: true, text };
      stepsContext[step.id] = stepOut;
      log.push({
        stepId: step.id,
        type: 'agent',
        status: 'completed',
        durationMs: Date.now() - stepStarted,
        output: stepOut,
      });
      output = text;
    }
  }

  const finishedAt = new Date();
  const run: WorkflowRun = {
    id: runId,
    workflowId: workflow.id,
    userId,
    workflowName: workflow.name,
    status,
    input,
    output,
    log,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
  };

  const db = getDb();
  db.prepare(
    `INSERT INTO workflow_runs (id, workflow_id, user_id, workflow_name, status, input_json, output, log_json, started_at, finished_at, duration_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    run.id,
    run.workflowId,
    run.userId,
    run.workflowName,
    run.status,
    JSON.stringify(input),
    output,
    JSON.stringify(log),
    run.startedAt,
    run.finishedAt,
    run.durationMs
  );

  if (workflow.notifyOnComplete) {
    createNotification({
      title: `Workflow "${workflow.name}" ${status}`,
      body: output.slice(0, 180) || (status === 'completed' ? 'Completed.' : 'Failed.'),
      kind: 'workflow',
      sourceId: workflow.id,
    });
  }

  return run;
}

export async function runWorkflowByNameOrId(
  userId: string,
  idOrName: string,
  input: Record<string, unknown> = {}
): Promise<{ ok: boolean; run?: WorkflowRun; error?: string }> {
  const wf = getWorkflow(userId, idOrName);
  if (!wf) return { ok: false, error: `Workflow "${idOrName}" not found.` };
  if (!wf.enabled) return { ok: false, error: `Workflow "${wf.name}" is disabled.` };
  const run = await runWorkflow(wf, input, userId);
  return { ok: run.status === 'completed', run };
}

// ── Scheduled workflow runner ─────────────────────────────────────────────

export async function tickWorkflows(): Promise<{ ran: number }> {
  ensureTables();
  const db = getDb();
  const nowIso = new Date().toISOString();
  const due = db
    .prepare(
      "SELECT * FROM workflows WHERE enabled = 1 AND schedule != '' AND (next_run_at IS NULL OR next_run_at <= ?) LIMIT 5"
    )
    .all(nowIso) as unknown as WorkflowRow[];
  let ran = 0;
  for (const raw of due) {
    const wf = parseWorkflowRow(raw);
    const next = computeNextRun(wf.schedule) ?? new Date(Date.now() + 3_600_000).toISOString();
    db.prepare('UPDATE workflows SET next_run_at = ? WHERE id = ?').run(next, wf.id);
    try {
      await runWorkflow(wf, {}, wf.userId);
      ran++;
    } catch {
      // Scheduled runs must never crash the tick loop
    }
  }
  return { ran };
}

const globalForWorkflows = globalThis as unknown as {
  __auraWorkflowTimer?: ReturnType<typeof setInterval>;
};

export function ensureWorkflowScheduler(): void {
  if (globalForWorkflows.__auraWorkflowTimer) return;
  globalForWorkflows.__auraWorkflowTimer = setInterval(() => {
    void tickWorkflows().catch(() => {});
  }, 60_000);
}
