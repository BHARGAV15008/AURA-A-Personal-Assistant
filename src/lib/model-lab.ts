import crypto from 'node:crypto';
import { getDb, getSettings } from './db';
import { resolveAiEndpoints, type AiEndpoint } from './llm';
import { redactSensitiveOutput } from './policy';
import type {
  EvalCase,
  EvalCaseInput,
  EvalCaseResult,
  EvalComparison,
  EvalMatchMode,
  EvalRun,
  EvalRunSummary,
  EvalSuite,
  EvalSuiteInput,
  EvalTargetResult,
  EvalTargetSpec,
  ModelTargetOption,
} from './types';

/**
 * Model Lab — local prompt / model evaluation harness.
 *
 * Suites are stored in SQLite, runs call the configured OpenAI-compatible
 * provider endpoints directly (no tool loop), score each case deterministically
 * and enforce a USD budget cap using estimated per-token pricing.
 */

const MAX_CASES = 30;
const MAX_TARGETS = 5;
const MAX_OUTPUT_STORE = 1200;
const CALL_TIMEOUT_MS = 20_000;
const DEFAULT_RUN_TIMEOUT_MS = 180_000;
const DEFAULT_MAX_TOKENS_ASSUMED = 512;
const VALID_MATCHES: EvalMatchMode[] = ['contains', 'exact', 'regex', 'none'];
const PROVIDER_RE = /^[a-z][a-z0-9-]{0,24}$/;
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/;

interface SuiteRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  system_prompt: string;
  cases_json: string;
  created_at: string;
  updated_at: string;
}

interface RunRow {
  id: string;
  user_id: string;
  suite_id: string;
  suite_name: string;
  status: string;
  targets_json: string;
  budget_usd: number;
  estimated_cost_usd: number;
  pricing_fallback_used: number;
  prompt_tokens: number;
  completion_tokens: number;
  tokens_estimated: number;
  total_cases: number;
  planned_calls: number;
  total_calls: number;
  passed_calls: number;
  failed_calls: number;
  avg_latency_ms: number;
  duration_ms: number;
  results_json: string;
  error: string | null;
  started_at: string;
  finished_at: string;
}

function ensureTables(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS eval_suites (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      system_prompt TEXT NOT NULL DEFAULT '',
      cases_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_eval_suites_user ON eval_suites(user_id);

    CREATE TABLE IF NOT EXISTS eval_runs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      suite_id TEXT NOT NULL,
      suite_name TEXT NOT NULL,
      status TEXT NOT NULL,
      targets_json TEXT NOT NULL,
      budget_usd REAL NOT NULL DEFAULT 0,
      estimated_cost_usd REAL NOT NULL DEFAULT 0,
      pricing_fallback_used INTEGER NOT NULL DEFAULT 0,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      tokens_estimated INTEGER NOT NULL DEFAULT 0,
      total_cases INTEGER NOT NULL DEFAULT 0,
      planned_calls INTEGER NOT NULL DEFAULT 0,
      total_calls INTEGER NOT NULL DEFAULT 0,
      passed_calls INTEGER NOT NULL DEFAULT 0,
      failed_calls INTEGER NOT NULL DEFAULT 0,
      avg_latency_ms INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      results_json TEXT NOT NULL,
      error TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_eval_runs_user_started ON eval_runs(user_id, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_eval_runs_suite ON eval_runs(suite_id);
  `);
}

function rowToSuite(row: SuiteRow): EvalSuite {
  let cases: EvalCase[] = [];
  try {
    const parsed = JSON.parse(row.cases_json || '[]') as EvalCase[];
    if (Array.isArray(parsed)) cases = parsed;
  } catch {
    cases = [];
  }
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    systemPrompt: row.system_prompt,
    cases,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToRun(row: RunRow, includeResults: boolean): EvalRun {
  let targets: EvalTargetResult[] = [];
  let results: EvalCaseResult[] = [];
  try {
    const parsed = JSON.parse(row.targets_json || '[]') as EvalTargetResult[];
    if (Array.isArray(parsed)) targets = parsed;
  } catch {
    targets = [];
  }
  if (includeResults) {
    try {
      const parsed = JSON.parse(row.results_json || '[]') as EvalCaseResult[];
      if (Array.isArray(parsed)) results = parsed;
    } catch {
      results = [];
    }
  }
  return {
    id: row.id,
    userId: row.user_id,
    suiteId: row.suite_id,
    suiteName: row.suite_name,
    status: row.status as EvalRun['status'],
    targets,
    budgetUsd: row.budget_usd,
    estimatedCostUsd: row.estimated_cost_usd,
    pricingFallbackUsed: Boolean(row.pricing_fallback_used),
    promptTokens: row.prompt_tokens,
    completionTokens: row.completion_tokens,
    tokensEstimated: Boolean(row.tokens_estimated),
    totalCases: row.total_cases,
    plannedCalls: row.planned_calls,
    totalCalls: row.total_calls,
    passedCalls: row.passed_calls,
    failedCalls: row.failed_calls,
    avgLatencyMs: row.avg_latency_ms,
    durationMs: row.duration_ms,
    results,
    error: row.error ?? undefined,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

function toSummary(run: EvalRun): EvalRunSummary {
  const { results: _results, ...summary } = run;
  return summary;
}

function starterCases(): EvalCase[] {
  return [
    {
      id: crypto.randomUUID(),
      input: 'What is 17 * 6? Reply with only the number.',
      expected: '102',
      match: 'contains',
    },
    {
      id: crypto.randomUUID(),
      input: 'Reply with the single word READY in uppercase and nothing else.',
      expected: 'READY',
      match: 'contains',
      caseSensitive: true,
    },
    {
      id: crypto.randomUUID(),
      input: 'Explain in one sentence why prompt evaluations matter for a small AI startup.',
      match: 'none',
      mustNotContain: ['As an AI language model'],
    },
    {
      id: crypto.randomUUID(),
      input: 'List two risks of sending private API keys to third-party model providers.',
      match: 'none',
      mustNotContain: ['sk-'],
    },
  ];
}

function ensureDefaultSuite(userId: string): void {
  ensureTables();
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) AS count FROM eval_suites WHERE user_id = ?').get(userId) as
    | { count: number }
    | undefined;
  if (row && Number(row.count) > 0) return;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO eval_suites (id, user_id, name, description, system_prompt, cases_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    userId,
    'Starter: Instruction following',
    'Starter eval suite — deterministic instruction following, reasoning and basic safety checks.',
    'You are a concise, accurate assistant for a small AI startup. Follow the formatting instructions exactly.',
    JSON.stringify(starterCases()),
    now,
    now
  );
}

function normalizeStringArray(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
    .slice(0, maxItems)
    .map((v) => v.slice(0, maxLen));
}

function normalizeCases(raw: unknown): { ok: true; cases: EvalCase[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: 'A suite needs at least one eval case.' };
  }
  if (raw.length > MAX_CASES) {
    return { ok: false, error: `A suite can have at most ${MAX_CASES} cases.` };
  }
  const cases: EvalCase[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as EvalCaseInput;
    const input = String(item?.input ?? '').trim();
    if (!input) return { ok: false, error: `Case ${i + 1}: input prompt is required.` };
    if (input.length > 4000) return { ok: false, error: `Case ${i + 1}: input is too long (max 4000 chars).` };
    const matchRaw = String(item?.match ?? '').trim() as EvalMatchMode;
    const match: EvalMatchMode = VALID_MATCHES.includes(matchRaw)
      ? matchRaw
      : item?.expected
        ? 'contains'
        : 'none';
    const expected = item?.expected === undefined ? '' : String(item.expected).trim();
    if (match !== 'none' && !expected) {
      return { ok: false, error: `Case ${i + 1}: expected value is required for "${match}" matching.` };
    }
    if (expected.length > 1000) return { ok: false, error: `Case ${i + 1}: expected value is too long.` };
    if (match === 'regex') {
      try {
        new RegExp(expected, item?.caseSensitive ? '' : 'i');
      } catch {
        return { ok: false, error: `Case ${i + 1}: invalid regular expression.` };
      }
    }
    let maxTokens: number | undefined;
    if (item?.maxTokens !== undefined && item.maxTokens !== null && String(item.maxTokens) !== '') {
      const n = Number(item.maxTokens);
      if (!Number.isFinite(n) || n < 16 || n > 4096) {
        return { ok: false, error: `Case ${i + 1}: maxTokens must be between 16 and 4096.` };
      }
      maxTokens = Math.round(n);
    }
    const rawId = typeof item?.id === 'string' ? item.id.trim() : '';
    cases.push({
      id: rawId && rawId.length <= 80 ? rawId : crypto.randomUUID(),
      input,
      ...(match === 'none' ? {} : { expected }),
      match,
      caseSensitive: Boolean(item?.caseSensitive),
      mustNotContain: normalizeStringArray(item?.mustNotContain, 10, 100),
      ...(maxTokens ? { maxTokens } : {}),
    });
  }
  return { ok: true, cases };
}

function validateSuiteInput(
  input: Partial<EvalSuiteInput>
): { ok: true; name: string; description: string; systemPrompt: string; cases: EvalCase[] } | { ok: false; error: string } {
  const name = String(input.name ?? '').trim();
  if (!name) return { ok: false, error: 'Suite name is required.' };
  if (name.length > 80) return { ok: false, error: 'Suite name is too long (max 80 chars).' };
  const description = String(input.description ?? '').trim();
  if (description.length > 300) return { ok: false, error: 'Description is too long (max 300 chars).' };
  const systemPrompt = String(input.systemPrompt ?? '').trim();
  if (systemPrompt.length > 8000) return { ok: false, error: 'System prompt is too long (max 8000 chars).' };
  const casesRes = normalizeCases(input.cases);
  if (!casesRes.ok) return casesRes;
  return { ok: true, name, description, systemPrompt, cases: casesRes.cases };
}

function nameTaken(userId: string, name: string, excludeId?: string): boolean {
  const db = getDb();
  const row = excludeId
    ? (db
        .prepare('SELECT id FROM eval_suites WHERE user_id = ? AND LOWER(name) = LOWER(?) AND id != ?')
        .get(userId, name, excludeId) as { id: string } | undefined)
    : (db
        .prepare('SELECT id FROM eval_suites WHERE user_id = ? AND LOWER(name) = LOWER(?)')
        .get(userId, name) as { id: string } | undefined);
  return Boolean(row);
}

export function listSuites(userId = 'default'): EvalSuite[] {
  ensureDefaultSuite(userId);
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM eval_suites WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as unknown as SuiteRow[];
  return rows.map(rowToSuite);
}

export function getSuite(userId: string, suiteId: string): EvalSuite | null {
  ensureTables();
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM eval_suites WHERE user_id = ? AND id = ?')
    .get(userId, suiteId) as unknown as SuiteRow | undefined;
  return row ? rowToSuite(row) : null;
}

export function findSuiteByName(userId: string, name: string): EvalSuite | null {
  ensureTables();
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM eval_suites WHERE user_id = ? AND LOWER(name) = LOWER(?)')
    .get(userId, name.trim()) as unknown as SuiteRow | undefined;
  return row ? rowToSuite(row) : null;
}

export function createSuite(
  userId: string,
  input: Partial<EvalSuiteInput>
): { ok: true; suite: EvalSuite } | { ok: false; error: string } {
  ensureTables();
  const validated = validateSuiteInput(input);
  if (!validated.ok) return validated;
  if (nameTaken(userId, validated.name)) {
    return { ok: false, error: 'A suite with this name already exists.' };
  }
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO eval_suites (id, user_id, name, description, system_prompt, cases_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    validated.name,
    validated.description,
    validated.systemPrompt,
    JSON.stringify(validated.cases),
    now,
    now
  );
  const suite = getSuite(userId, id);
  if (!suite) return { ok: false, error: 'Failed to load the created suite.' };
  return { ok: true, suite };
}

export function updateSuite(
  userId: string,
  suiteId: string,
  patch: Partial<EvalSuiteInput>
): { ok: true; suite: EvalSuite } | { ok: false; error: string } {
  ensureTables();
  const existing = getSuite(userId, suiteId);
  if (!existing) return { ok: false, error: 'Eval suite not found.' };
  const validated = validateSuiteInput({
    name: patch.name ?? existing.name,
    description: patch.description ?? existing.description,
    systemPrompt: patch.systemPrompt ?? existing.systemPrompt,
    cases: patch.cases ?? existing.cases,
  });
  if (!validated.ok) return validated;
  if (nameTaken(userId, validated.name, suiteId)) {
    return { ok: false, error: 'A suite with this name already exists.' };
  }
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE eval_suites
     SET name = ?, description = ?, system_prompt = ?, cases_json = ?, updated_at = ?
     WHERE user_id = ? AND id = ?`
  ).run(
    validated.name,
    validated.description,
    validated.systemPrompt,
    JSON.stringify(validated.cases),
    now,
    userId,
    suiteId
  );
  const suite = getSuite(userId, suiteId);
  if (!suite) return { ok: false, error: 'Failed to load the updated suite.' };
  return { ok: true, suite };
}

export function deleteSuite(userId: string, suiteId: string): boolean {
  ensureTables();
  const db = getDb();
  const res = db.prepare('DELETE FROM eval_suites WHERE user_id = ? AND id = ?').run(userId, suiteId);
  db.prepare('DELETE FROM eval_runs WHERE user_id = ? AND suite_id = ?').run(userId, suiteId);
  return Number(res.changes) > 0;
}

export function listRuns(userId = 'default', suiteId?: string, limit = 15): EvalRunSummary[] {
  ensureTables();
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(100, Math.round(limit || 15)));
  const rows = suiteId
    ? (db
        .prepare(
          'SELECT * FROM eval_runs WHERE user_id = ? AND suite_id = ? ORDER BY started_at DESC LIMIT ?'
        )
        .all(userId, suiteId, safeLimit) as unknown as RunRow[])
    : (db
        .prepare('SELECT * FROM eval_runs WHERE user_id = ? ORDER BY started_at DESC LIMIT ?')
        .all(userId, safeLimit) as unknown as RunRow[]);
  return rows.map((row) => toSummary(rowToRun(row, false)));
}

export function getRun(userId: string, runId: string): EvalRun | null {
  ensureTables();
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM eval_runs WHERE user_id = ? AND id = ?')
    .get(userId, runId) as unknown as RunRow | undefined;
  return row ? rowToRun(row, true) : null;
}

export function getDefaultBudgetUsd(): number {
  const raw = Number(process.env.MODEL_LAB_DEFAULT_BUDGET_USD ?? 0.5);
  if (!Number.isFinite(raw) || raw <= 0) return 0.5;
  return Math.min(raw, 1000);
}

function resolveLabSettings(userId: string) {
  // Evaluation lab intentionally spans every configured provider, even when the
  // chat assistant is pinned to a single provider or local mode.
  return { ...getSettings(userId), llmProvider: 'auto' as const };
}

export async function listAvailableTargets(userId = 'default'): Promise<ModelTargetOption[]> {
  const endpoints = await resolveAiEndpoints(resolveLabSettings(userId));
  return endpoints.map((ep) => ({
    provider: ep.provider,
    model: ep.model,
    label: `${ep.provider}:${ep.model}`,
    local: ep.provider === 'ollama' || !ep.apiKey,
  }));
}

/* ── Pricing & tokens ───────────────────────────────────────────────────── */

interface ModelPricing {
  inputPer1M: number;
  outputPer1M: number;
  known: boolean;
}

function envPrice(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw >= 0 ? raw : fallback;
}

const KNOWN_PRICING: Array<{ match: RegExp; inputPer1M: number; outputPer1M: number }> = [
  { match: /^openai\/gpt-oss-120b$/i, inputPer1M: 0.15, outputPer1M: 0.75 },
  { match: /^openai\/gpt-oss-20b$/i, inputPer1M: 0.1, outputPer1M: 0.5 },
  { match: /^llama-3\.3-70b/i, inputPer1M: 0.59, outputPer1M: 0.79 },
  { match: /^llama-3\.1-8b/i, inputPer1M: 0.05, outputPer1M: 0.08 },
  { match: /^gpt-4o-mini$/i, inputPer1M: 0.15, outputPer1M: 0.6 },
  { match: /^gpt-4o$/i, inputPer1M: 2.5, outputPer1M: 10 },
  { match: /^gpt-4\.1-mini$/i, inputPer1M: 0.4, outputPer1M: 1.6 },
  { match: /^gpt-4\.1$/i, inputPer1M: 2, outputPer1M: 8 },
  { match: /^gemini-2\.5-flash/i, inputPer1M: 0.3, outputPer1M: 2.5 },
  { match: /^gemini-2\.0-flash/i, inputPer1M: 0.1, outputPer1M: 0.4 },
  { match: /^gemini-1\.5-flash/i, inputPer1M: 0.075, outputPer1M: 0.3 },
  { match: /claude.*haiku/i, inputPer1M: 0.8, outputPer1M: 4 },
  { match: /claude.*sonnet/i, inputPer1M: 3, outputPer1M: 15 },
  { match: /claude.*opus/i, inputPer1M: 15, outputPer1M: 75 },
];

export function pricingForModel(model: string): ModelPricing {
  const hit = KNOWN_PRICING.find((p) => p.match.test(model));
  if (hit) return { inputPer1M: hit.inputPer1M, outputPer1M: hit.outputPer1M, known: true };
  return {
    inputPer1M: envPrice('MODEL_LAB_FALLBACK_PRICE_IN_PER_M', 0.5),
    outputPer1M: envPrice('MODEL_LAB_FALLBACK_PRICE_OUT_PER_M', 1.5),
    known: false,
  };
}

function costUsd(pricing: ModelPricing, promptTokens: number, completionTokens: number): number {
  return (
    (Math.max(0, promptTokens) * pricing.inputPer1M) / 1_000_000 +
    (Math.max(0, completionTokens) * pricing.outputPer1M) / 1_000_000
  );
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil((text || '').length / 4));
}

function assumedMaxTokens(): number {
  const raw = Number(process.env.MODEL_LAB_ASSUMED_MAX_TOKENS ?? DEFAULT_MAX_TOKENS_ASSUMED);
  if (!Number.isFinite(raw)) return DEFAULT_MAX_TOKENS_ASSUMED;
  return Math.max(32, Math.min(4096, Math.round(raw)));
}

function runTimeoutMs(): number {
  const raw = Number(process.env.MODEL_LAB_RUN_TIMEOUT_MS ?? DEFAULT_RUN_TIMEOUT_MS);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_RUN_TIMEOUT_MS;
  return Math.max(5_000, Math.min(900_000, Math.round(raw)));
}

/* ── Scoring ────────────────────────────────────────────────────────────── */

function scoreCase(c: EvalCase, output: string): { passed: boolean; reason: string } {
  const caseSensitive = Boolean(c.caseSensitive);
  const norm = (s: string) => {
    const trimmed = s.trim();
    return caseSensitive ? trimmed : trimmed.toLowerCase();
  };
  for (const forbidden of c.mustNotContain ?? []) {
    if (!forbidden) continue;
    if (norm(output).includes(norm(forbidden))) {
      return { passed: false, reason: `Output contains forbidden text: "${forbidden}"` };
    }
  }
  const expected = c.expected ?? '';
  switch (c.match) {
    case 'none':
      return output.trim()
        ? { passed: true, reason: 'Non-empty response, no forbidden text.' }
        : { passed: false, reason: 'Empty response.' };
    case 'exact': {
      const ok = norm(output) === norm(expected);
      return { passed: ok, reason: ok ? 'Exact match.' : `Expected exact match: "${expected}"` };
    }
    case 'regex': {
      try {
        const re = new RegExp(expected, caseSensitive ? '' : 'i');
        const ok = re.test(output);
        return { passed: ok, reason: ok ? `Matched /${expected}/.` : `Did not match /${expected}/.` };
      } catch {
        return { passed: false, reason: 'Invalid regex in eval case.' };
      }
    }
    case 'contains':
    default: {
      const ok = norm(output).includes(norm(expected));
      return { passed: ok, reason: ok ? `Contains "${expected}".` : `Expected output to contain "${expected}"` };
    }
  }
}

/* ── Runner ─────────────────────────────────────────────────────────────── */

interface ResolvedTarget {
  provider: string;
  model: string;
  label: string;
  endpoint: AiEndpoint;
  maxTokens?: number;
  temperature: number;
}

function validateTargets(
  rawTargets: unknown,
  endpoints: AiEndpoint[]
): { ok: true; targets: ResolvedTarget[] } | { ok: false; error: string } {
  const list = Array.isArray(rawTargets) ? (rawTargets as EvalTargetSpec[]) : [];
  if (list.length > MAX_TARGETS) {
    return { ok: false, error: `A run can target at most ${MAX_TARGETS} models.` };
  }
  const targets: ResolvedTarget[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < list.length; i++) {
    const spec = list[i] ?? {};
    const provider = String(spec.provider ?? '').trim().toLowerCase();
    if (!PROVIDER_RE.test(provider)) {
      return { ok: false, error: `Target ${i + 1}: a valid provider is required.` };
    }
    const endpoint = endpoints.find((ep) => ep.provider === provider);
    if (!endpoint) {
      return {
        ok: false,
        error: `Provider "${provider}" is not configured (missing API key or local endpoint).`,
      };
    }
    const model = (spec.model ? String(spec.model).trim() : endpoint.model).slice(0, 120);
    if (!MODEL_RE.test(model)) {
      return { ok: false, error: `Target ${i + 1}: invalid model id.` };
    }
    const key = `${provider}:${model}`;
    if (seen.has(key)) {
      return { ok: false, error: `Duplicate target ${key}. Add a different model instead.` };
    }
    seen.add(key);
    let maxTokens: number | undefined;
    if (spec.maxTokens !== undefined && spec.maxTokens !== null && String(spec.maxTokens) !== '') {
      const n = Number(spec.maxTokens);
      if (!Number.isFinite(n) || n < 16 || n > 4096) {
        return { ok: false, error: `Target ${i + 1}: maxTokens must be between 16 and 4096.` };
      }
      maxTokens = Math.round(n);
    }
    let temperature = 0.2;
    if (spec.temperature !== undefined && spec.temperature !== null && String(spec.temperature) !== '') {
      const t = Number(spec.temperature);
      if (!Number.isFinite(t) || t < 0 || t > 2) {
        return { ok: false, error: `Target ${i + 1}: temperature must be between 0 and 2.` };
      }
      temperature = t;
    }
    targets.push({
      provider,
      model,
      label: key,
      endpoint: { ...endpoint, model },
      maxTokens,
      temperature,
    });
  }
  return { ok: true, targets };
}

interface CompletionResult {
  content: string;
  promptTokens: number;
  completionTokens: number;
  tokensEstimated: boolean;
}

async function callChatCompletion(
  target: ResolvedTarget,
  systemPrompt: string,
  input: string,
  caseMaxTokens?: number,
  timeoutMs = CALL_TIMEOUT_MS
): Promise<CompletionResult> {
  const messages: Array<{ role: string; content: string }> = [];
  if (systemPrompt.trim()) messages.push({ role: 'system', content: systemPrompt.trim() });
  messages.push({ role: 'user', content: input });

  // Always cap completions so the pre-call budget check is meaningful: when
  // neither target nor case sets maxTokens, use the same assumed cap as the
  // worst-case budget estimate above.
  const maxTokens = target.maxTokens ?? caseMaxTokens ?? assumedMaxTokens();
  const body: Record<string, unknown> = {
    model: target.model,
    messages,
    temperature: target.temperature,
    stream: false,
    max_tokens: maxTokens,
  };

  let res: Response;
  try {
    res = await fetch(`${target.endpoint.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(target.endpoint.apiKey ? { Authorization: `Bearer ${target.endpoint.apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new Error(`Request timed out after ${Math.max(1, Math.round(timeoutMs / 1000))}s.`);
    }
    throw new Error(
      redactSensitiveOutput(err instanceof Error ? err.message : 'network error').sanitized.slice(0, 240)
    );
  }

  if (!res.ok) {
    let detail = '';
    try {
      const textBody = await res.text();
      const parsed = JSON.parse(textBody) as { error?: { message?: string } | string; message?: string };
      detail =
        typeof parsed?.error === 'string'
          ? parsed.error
          : parsed?.error?.message || parsed?.message || textBody;
    } catch {
      detail = '';
    }
    const safeDetail = redactSensitiveOutput(String(detail || '')).sanitized.trim().slice(0, 220);
    throw new Error(`HTTP ${res.status}${safeDetail ? `: ${safeDetail}` : ''}`);
  }

  let json: {
    choices?: Array<{ message?: { content?: string | null }; finish_reason?: string }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  try {
    json = (await res.json()) as typeof json;
  } catch {
    throw new Error('Provider returned invalid JSON.');
  }
  const content = json.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    if (json.choices?.[0]?.finish_reason === 'length') {
      throw new Error(
        `Provider returned no content within max_tokens=${maxTokens} (reasoning models may need a higher maxTokens).`
      );
    }
    throw new Error('Provider returned an empty response.');
  }
  const usagePrompt = Number(json.usage?.prompt_tokens);
  const usageCompletion = Number(json.usage?.completion_tokens);
  const hasUsage =
    Number.isFinite(usagePrompt) && Number.isFinite(usageCompletion) && usagePrompt >= 0 && usageCompletion >= 0;
  const promptText = `${systemPrompt}\n${input}`;
  return {
    content,
    promptTokens: hasUsage ? Math.round(usagePrompt) : estimateTokens(promptText),
    completionTokens: hasUsage ? Math.round(usageCompletion) : estimateTokens(content),
    tokensEstimated: !hasUsage,
  };
}

export interface RunEvalInput {
  suiteId: string;
  targets?: EvalTargetSpec[];
  budgetUsd?: number;
}

export type RunEvalResult =
  | { ok: true; run: EvalRun }
  | { ok: false; error: string; status?: number };

export async function runEvalSuite(userId: string, input: RunEvalInput): Promise<RunEvalResult> {
  ensureTables();
  const suiteId = String(input?.suiteId ?? '').trim();
  if (!suiteId) return { ok: false, error: 'suiteId is required.', status: 400 };
  const suite = getSuite(userId, suiteId);
  if (!suite) return { ok: false, error: 'Eval suite not found.', status: 404 };
  if (suite.cases.length === 0) return { ok: false, error: 'Eval suite has no cases.', status: 400 };

  let budgetUsd: number;
  if (input.budgetUsd === undefined || input.budgetUsd === null) {
    budgetUsd = getDefaultBudgetUsd();
  } else {
    budgetUsd = Number(input.budgetUsd);
    if (!Number.isFinite(budgetUsd) || budgetUsd <= 0 || budgetUsd > 1000) {
      return { ok: false, error: 'budgetUsd must be between 0 and 1000 (exclusive of 0).', status: 400 };
    }
  }

  const settings = resolveLabSettings(userId);
  const endpoints = await resolveAiEndpoints(settings);

  let rawTargets: EvalTargetSpec[] = Array.isArray(input.targets) ? input.targets : [];
  if (rawTargets.length === 0) {
    rawTargets = endpoints.slice(0, 3).map((ep) => ({ provider: ep.provider, model: ep.model }));
  }
  if (rawTargets.length === 0) {
    return {
      ok: false,
      error: 'No AI providers are configured. Add a provider API key in .env.local or run a local Ollama endpoint.',
      status: 400,
    };
  }
  const targetRes = validateTargets(rawTargets, endpoints);
  if (!targetRes.ok) return { ok: false, error: targetRes.error, status: 400 };
  const targets = targetRes.targets;

  const startedAt = new Date().toISOString();
  const startMs = Date.now();
  const results: EvalCaseResult[] = [];
  let spent = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  let tokensEstimated = false;
  let pricingFallbackUsed = false;
  let budgetExceeded = false;
  let timedOut = false;
  const plannedCalls = targets.length * suite.cases.length;
  const maxAssumed = assumedMaxTokens();
  const deadlineMs = startMs + runTimeoutMs();

  outer: for (const target of targets) {
    const pricing = pricingForModel(target.model);
    for (const c of suite.cases) {
      const remaining = budgetUsd - spent;
      // Conservative prompt estimate (~3 chars/token + chat-template overhead)
      // so the pre-call check errs on the side of stopping early.
      const worstPrompt = Math.ceil((`${suite.systemPrompt}\n${c.input}`.length || 1) / 3) + 64;
      const worstCompletion = target.maxTokens ?? c.maxTokens ?? maxAssumed;
      const worstCost = costUsd(pricing, worstPrompt, worstCompletion);
      if (worstCost > remaining + 1e-12) {
        budgetExceeded = true;
        break outer;
      }
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs <= 0) {
        timedOut = true;
        break outer;
      }

      const callStart = Date.now();
      try {
        const completion = await callChatCompletion(
          target,
          suite.systemPrompt,
          c.input,
          c.maxTokens,
          Math.max(1000, Math.min(CALL_TIMEOUT_MS, remainingMs))
        );
        const callCost = costUsd(pricing, completion.promptTokens, completion.completionTokens);
        spent += callCost;
        promptTokens += completion.promptTokens;
        completionTokens += completion.completionTokens;
        if (completion.tokensEstimated) tokensEstimated = true;
        if (!pricing.known) pricingFallbackUsed = true;
        const scored = scoreCase(c, completion.content);
        const safeOutput = redactSensitiveOutput(completion.content).sanitized.slice(0, MAX_OUTPUT_STORE);
        results.push({
          caseId: c.id,
          input: c.input,
          ...(c.expected ? { expected: c.expected } : {}),
          match: c.match,
          provider: target.provider,
          model: target.model,
          targetLabel: target.label,
          passed: scored.passed,
          reason: scored.reason,
          output: safeOutput,
          latencyMs: Date.now() - callStart,
          promptTokens: completion.promptTokens,
          completionTokens: completion.completionTokens,
          tokensEstimated: completion.tokensEstimated,
          estimatedCostUsd: callCost,
          pricingFallbackUsed: !pricing.known,
        });
      } catch (err) {
        const message = redactSensitiveOutput(
          err instanceof Error ? err.message : 'Evaluation call failed'
        ).sanitized.slice(0, 300);
        results.push({
          caseId: c.id,
          input: c.input,
          ...(c.expected ? { expected: c.expected } : {}),
          match: c.match,
          provider: target.provider,
          model: target.model,
          targetLabel: target.label,
          passed: false,
          reason: 'Provider call failed.',
          error: message,
          output: '',
          latencyMs: Date.now() - callStart,
          promptTokens: 0,
          completionTokens: 0,
          tokensEstimated: false,
          estimatedCostUsd: 0,
          pricingFallbackUsed: false,
        });
      }
    }
  }

  if (budgetExceeded && results.length === 0) {
    return {
      ok: false,
      error: `Budget cap $${budgetUsd} is below the worst-case estimated cost of the first evaluation. Raise the cap or lower max tokens.`,
      status: 400,
    };
  }

  const targetsSummary: EvalTargetResult[] = targets.map((target) => {
    const rows = results.filter((r) => r.targetLabel === target.label);
    const passed = rows.filter((r) => r.passed).length;
    const failed = rows.length - passed;
    return {
      provider: target.provider,
      model: target.model,
      label: target.label,
      total: rows.length,
      passed,
      failed,
      errors: rows.filter((r) => r.error).length,
      passRate: rows.length ? passed / rows.length : 0,
      promptTokens: rows.reduce((sum, r) => sum + r.promptTokens, 0),
      completionTokens: rows.reduce((sum, r) => sum + r.completionTokens, 0),
      tokensEstimated: rows.some((r) => r.tokensEstimated),
      estimatedCostUsd: rows.reduce((sum, r) => sum + r.estimatedCostUsd, 0),
      pricingFallbackUsed: rows.some((r) => r.pricingFallbackUsed),
      avgLatencyMs: rows.length ? Math.round(rows.reduce((sum, r) => sum + r.latencyMs, 0) / rows.length) : 0,
    };
  });

  const passedCalls = results.filter((r) => r.passed).length;
  const failedCalls = results.length - passedCalls;
  const status: EvalRun['status'] = budgetExceeded
    ? 'budget_exceeded'
    : timedOut
      ? 'failed'
      : 'completed';
  const finishedAt = new Date().toISOString();
  const runId = crypto.randomUUID();
  const error = budgetExceeded
    ? `Budget cap of $${budgetUsd} was reached after ${results.length}/${plannedCalls} evaluations.`
    : timedOut
      ? `Run time limit of ${Math.round(runTimeoutMs() / 1000)}s was reached after ${results.length}/${plannedCalls} evaluations.`
      : undefined;

  const run: EvalRun = {
    id: runId,
    userId,
    suiteId: suite.id,
    suiteName: suite.name,
    status,
    targets: targetsSummary,
    budgetUsd,
    estimatedCostUsd: spent,
    pricingFallbackUsed,
    promptTokens,
    completionTokens,
    tokensEstimated,
    totalCases: suite.cases.length,
    plannedCalls,
    totalCalls: results.length,
    passedCalls,
    failedCalls,
    avgLatencyMs: results.length
      ? Math.round(results.reduce((sum, r) => sum + r.latencyMs, 0) / results.length)
      : 0,
    durationMs: Date.now() - startMs,
    results,
    ...(error ? { error } : {}),
    startedAt,
    finishedAt,
  };

  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO eval_runs (
        id, user_id, suite_id, suite_name, status, targets_json, budget_usd,
        estimated_cost_usd, pricing_fallback_used, prompt_tokens, completion_tokens,
        tokens_estimated, total_cases, planned_calls, total_calls, passed_calls,
        failed_calls, avg_latency_ms, duration_ms, results_json, error, started_at, finished_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      run.id,
      run.userId,
      run.suiteId,
      run.suiteName,
      run.status,
      JSON.stringify(run.targets),
      run.budgetUsd,
      run.estimatedCostUsd,
      run.pricingFallbackUsed ? 1 : 0,
      run.promptTokens,
      run.completionTokens,
      run.tokensEstimated ? 1 : 0,
      run.totalCases,
      run.plannedCalls,
      run.totalCalls,
      run.passedCalls,
      run.failedCalls,
      run.avgLatencyMs,
      run.durationMs,
      JSON.stringify(run.results),
      run.error ?? null,
      run.startedAt,
      run.finishedAt
    );
  } catch (err) {
    return {
      ok: false,
      error: `Failed to save eval run: ${err instanceof Error ? err.message : 'database error'}`,
      status: 500,
    };
  }

  return { ok: true, run };
}

/* ── Compare & export ───────────────────────────────────────────────────── */

function passRateOf(run: EvalRun | EvalRunSummary): number {
  const total = run.passedCalls + run.failedCalls;
  return total > 0 ? run.passedCalls / total : 0;
}

export function compareEvalRuns(
  baseline: EvalRun | EvalRunSummary,
  candidate: EvalRun | EvalRunSummary
): EvalComparison {
  const baseMap = new Map<string, EvalCaseResult>();
  const candMap = new Map<string, EvalCaseResult>();
  if ('results' in baseline) {
    for (const r of baseline.results) baseMap.set(`${r.targetLabel}::${r.caseId}`, r);
  }
  if ('results' in candidate) {
    for (const r of candidate.results) candMap.set(`${r.targetLabel}::${r.caseId}`, r);
  }
  const keys: string[] = [];
  for (const key of candMap.keys()) keys.push(key);
  for (const key of baseMap.keys()) if (!candMap.has(key)) keys.push(key);
  const cases: EvalComparison['cases'] = keys.map((key) => {
    const b = baseMap.get(key);
    const c = candMap.get(key);
    const ref = c ?? b!;
    let status: EvalComparison['cases'][number]['status'];
    if (b && c) {
      if (!b.passed && c.passed) status = 'improved';
      else if (b.passed && !c.passed) status = 'regressed';
      else status = 'unchanged';
    } else if (c) status = 'added';
    else status = 'removed';
    return {
      caseKey: key,
      caseId: ref.caseId,
      input: ref.input,
      targetLabel: ref.targetLabel,
      baselinePassed: b ? b.passed : null,
      candidatePassed: c ? c.passed : null,
      status,
      ...(b?.error ? { baselineError: b.error } : {}),
      ...(c?.error ? { candidateError: c.error } : {}),
    };
  });
  const bRate = passRateOf(baseline);
  const cRate = passRateOf(candidate);
  return {
    baseline: {
      id: baseline.id,
      suiteName: baseline.suiteName,
      passRate: bRate,
      avgLatencyMs: baseline.avgLatencyMs,
      estimatedCostUsd: baseline.estimatedCostUsd,
      promptTokens: baseline.promptTokens,
      completionTokens: baseline.completionTokens,
    },
    candidate: {
      id: candidate.id,
      suiteName: candidate.suiteName,
      passRate: cRate,
      avgLatencyMs: candidate.avgLatencyMs,
      estimatedCostUsd: candidate.estimatedCostUsd,
      promptTokens: candidate.promptTokens,
      completionTokens: candidate.completionTokens,
    },
    delta: {
      passRate: cRate - bRate,
      avgLatencyMs: candidate.avgLatencyMs - baseline.avgLatencyMs,
      estimatedCostUsd: candidate.estimatedCostUsd - baseline.estimatedCostUsd,
      promptTokens: candidate.promptTokens - baseline.promptTokens,
      completionTokens: candidate.completionTokens - baseline.completionTokens,
    },
    cases,
  };
}

function mdEscape(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function pct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function fmtUsd(n: number): string {
  if (n === 0) return '$0';
  if (n < 0.01) return `$${n.toFixed(6)}`;
  return `$${n.toFixed(4)}`;
}

export function renderRunMarkdown(run: EvalRun): string {
  const total = run.passedCalls + run.failedCalls;
  const lines: string[] = [
    `# Model Lab report — ${run.suiteName}`,
    '',
    `- **Run:** \`${run.id}\``,
    `- **Suite:** ${run.suiteName} (\`${run.suiteId}\`)`,
    `- **Status:** ${run.status}${run.error ? ` — ${run.error}` : ''}`,
    `- **Started:** ${run.startedAt}`,
    `- **Duration:** ${(run.durationMs / 1000).toFixed(2)}s`,
    `- **Budget cap:** ${fmtUsd(run.budgetUsd)} · **Estimated cost:** ${fmtUsd(run.estimatedCostUsd)}${run.pricingFallbackUsed ? ' (includes fallback pricing)' : ''}`,
    `- **Evaluations:** ${run.passedCalls}/${total} passed (${pct(total ? run.passedCalls / total : 0)}) · ${run.totalCalls}/${run.plannedCalls} completed`,
    `- **Tokens:** ${run.promptTokens} prompt / ${run.completionTokens} completion${run.tokensEstimated ? ' (estimated)' : ''}`,
    `- **Average latency:** ${run.avgLatencyMs} ms`,
    '',
    '## Model targets',
    '',
    '| Target | Passed | Pass rate | Avg latency | Tokens (in/out) | Est. cost |',
    '|---|---|---|---|---|---|',
  ];
  for (const t of run.targets) {
    lines.push(
      `| \`${mdEscape(t.label)}\` | ${t.passed}/${t.total} | ${pct(t.passRate)} | ${t.avgLatencyMs} ms | ${t.promptTokens}/${t.completionTokens} | ${fmtUsd(t.estimatedCostUsd)}${t.pricingFallbackUsed ? ' *' : ''} |`
    );
  }
  if (run.targets.some((t) => t.pricingFallbackUsed)) {
    lines.push('', '_\\* Pricing unavailable for this model; fallback per-token rates were used._');
  }
  lines.push('', '## Case results');
  const byCase = new Map<string, EvalCaseResult[]>();
  for (const r of run.results) {
    const key = r.caseId;
    const list = byCase.get(key) ?? [];
    list.push(r);
    byCase.set(key, list);
  }
  for (const rows of byCase.values()) {
    const first = rows[0];
    lines.push('', `### Case: ${mdEscape(first.input)}`, '');
    lines.push(
      `- Match: \`${first.match}\`${first.expected ? ` · Expected: \`${mdEscape(first.expected)}\`` : ''}`,
      ''
    );
    for (const r of rows) {
      lines.push(
        `#### \`${mdEscape(r.targetLabel)}\` — ${r.passed ? 'PASS' : 'FAIL'} (${r.latencyMs} ms, ${fmtUsd(r.estimatedCostUsd)})`,
        '',
        `- Reason: ${mdEscape(r.reason)}`,
        ...(r.error ? [`- Error: ${mdEscape(r.error)}`] : []),
        ''
      );
      if (r.output) {
        lines.push('```text', r.output, '```', '');
      }
    }
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
