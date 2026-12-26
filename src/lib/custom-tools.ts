import crypto from 'node:crypto';
import { exec as execCb } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { getDb } from './db';
import { evaluateExpression } from './safe-expr';
import type { PermissionTier, ToolDescriptor, ToolResult } from './types';

const execAsync = promisify(execCb);

export type CustomToolKind = 'template' | 'http' | 'shell';

export interface CustomTool {
  id: string;
  userId: string;
  name: string;
  category: string;
  description: string;
  tier: PermissionTier;
  costEstimate: string;
  parameters: Record<string, unknown>;
  kind: CustomToolKind;
  config: Record<string, unknown>;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomToolInput {
  id?: string;
  name: string;
  category?: string;
  description: string;
  tier?: PermissionTier;
  costEstimate?: string;
  parameters?: Record<string, unknown>;
  kind: CustomToolKind;
  config: Record<string, unknown>;
  enabled?: boolean;
}

/** Built-in tool names a custom tool may not shadow. */
export const BUILTIN_TOOL_NAMES = new Set([
  'get_time',
  'calculator',
  'web_search',
  'remember_fact',
  'recall_memory',
  'search_knowledge',
  'smart_home_control',
  'open_app',
  'cve_lookup',
  'check_scope',
  'set_reminder',
  'digitalise_document',
  'inspect_artifact',
  'network_diagnostics',
  'system_telemetry',
  'generate_report',
  'weather',
  'http_request',
  'fetch_url',
  'file_read',
  'file_write',
  'file_list',
  'shell_exec',
  'think',
  'morning_brief',
  'run_workflow',
  'send_telegram',
  'arxiv_search',
  'dataset_search',
  'repo_scan',
  'code_review',
  'secret_scan',
  'run_tests',
  'security_headers',
  'tls_inspect',
  'dns_recon',
  'ip_intel',
  'port_scan',
  'network_monitor',
  'ioc_extract',
  'log_analyze',
  'threat_model',
  'pentest_plan',
  'password_audit',
]);

const NAME_RE = /^[a-z][a-z0-9_]{2,40}$/;
const VALID_KINDS: CustomToolKind[] = ['template', 'http', 'shell'];

function ensureTables() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS custom_tools (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'custom.user',
      description TEXT NOT NULL,
      tier INTEGER NOT NULL DEFAULT 1,
      cost_estimate TEXT NOT NULL DEFAULT '$0',
      parameters_json TEXT NOT NULL,
      kind TEXT NOT NULL,
      config_json TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, name)
    );
  `);
}

interface SeedTemplate {
  name: string;
  category: string;
  description: string;
  parameters: Record<string, unknown>;
  config: Record<string, unknown>;
}

export const BUILTIN_CUSTOM_TEMPLATES: SeedTemplate[] = [
  {
    name: 'text_upper',
    category: 'utility.text',
    description: 'Convert text to UPPERCASE.',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', description: 'Text to convert.' } },
      required: ['text'],
    },
    config: { expression: 'upper(text)' },
  },
  {
    name: 'text_lower',
    category: 'utility.text',
    description: 'Convert text to lowercase.',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', description: 'Text to convert.' } },
      required: ['text'],
    },
    config: { expression: 'lower(text)' },
  },
  {
    name: 'text_reverse',
    category: 'utility.text',
    description: 'Reverse the characters of a string.',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', description: 'Text to reverse.' } },
      required: ['text'],
    },
    config: { expression: 'reverse(text)' },
  },
  {
    name: 'text_length',
    category: 'utility.text',
    description: 'Count the characters in a string.',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', description: 'Text to measure.' } },
      required: ['text'],
    },
    config: { expression: 'len(text)' },
  },
  {
    name: 'regex_extract',
    category: 'utility.text',
    description: 'Extract the first regex match (group defaults to 1, 0 for full match).',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Input text.' },
        pattern: { type: 'string', description: 'Regular expression pattern.' },
        group: { type: 'number', description: 'Capture group index (default 1).' },
      },
      required: ['text', 'pattern'],
    },
    config: { expression: 'regex_extract(text, pattern, group)' },
  },
  {
    name: 'json_transform',
    category: 'utility.data',
    description: 'Extract a dotted path (e.g. "user.name" or "items[0].id") from a JSON string and pretty-print it.',
    parameters: {
      type: 'object',
      properties: {
        json: { type: 'string', description: 'JSON string to read.' },
        path: { type: 'string', description: 'Dotted path (empty for the whole document).' },
      },
      required: ['json'],
    },
    config: { expression: 'json_encode(json_get(json, path), 2)' },
  },
  {
    name: 'hash_compute',
    category: 'utility.crypto',
    description: 'Compute sha256, sha512, sha1, or md5 hash of text (hex digest).',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Input text.' },
        algorithm: { type: 'string', enum: ['sha256', 'sha512', 'sha1', 'md5'] },
      },
      required: ['text'],
    },
    config: { expression: 'hash(text, algorithm)' },
  },
  {
    name: 'base64_encode',
    category: 'utility.crypto',
    description: 'Base64-encode UTF-8 text.',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', description: 'Text to encode.' } },
      required: ['text'],
    },
    config: { expression: 'b64encode(text)' },
  },
  {
    name: 'base64_decode',
    category: 'utility.crypto',
    description: 'Decode Base64 text to UTF-8.',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', description: 'Base64 string to decode.' } },
      required: ['text'],
    },
    config: { expression: 'b64decode(text)' },
  },
  {
    name: 'date_info',
    category: 'utility.time',
    description: 'Return structured date/time fields for an ISO timestamp (or now if omitted).',
    parameters: {
      type: 'object',
      properties: { iso: { type: 'string', description: 'ISO date/time; defaults to now.' } },
    },
    config: { expression: 'json_encode(date_info(iso))' },
  },
  {
    name: 'unit_convert',
    category: 'utility.convert',
    description: 'Convert between common length (km/m/cm/mm/mi/ft/in), mass (kg/g/lb/oz), volume (l/ml/gal), or temperature (c/f/k) units.',
    parameters: {
      type: 'object',
      properties: {
        value: { type: 'number', description: 'Value to convert.' },
        from_unit: { type: 'string', description: 'Source unit.' },
        to_unit: { type: 'string', description: 'Target unit.' },
      },
      required: ['value', 'from_unit', 'to_unit'],
    },
    config: { expression: 'round(unit_convert(value, from_unit, to_unit), 6)' },
  },
];

function ensureSeeded(userId: string) {
  ensureTables();
  const db = getDb();
  const marker = db
    .prepare('SELECT value_json FROM settings WHERE user_id = ? AND key = ?')
    .get(userId, 'custom_tools_seeded') as { value_json: string } | undefined;
  if (marker) return;

  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO custom_tools
      (id, user_id, name, category, description, tier, cost_estimate, parameters_json, kind, config_json, enabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  for (const tpl of BUILTIN_CUSTOM_TEMPLATES) {
    insert.run(
      crypto.randomUUID(),
      userId,
      tpl.name,
      tpl.category,
      tpl.description,
      0,
      '$0',
      JSON.stringify(tpl.parameters),
      'template',
      JSON.stringify(tpl.config),
      now,
      now
    );
  }
  db.prepare('INSERT OR REPLACE INTO settings (user_id, key, value_json) VALUES (?, ?, ?)').run(
    userId,
    'custom_tools_seeded',
    'true'
  );
}

interface CustomToolRow {
  id: string;
  user_id: string;
  name: string;
  category: string;
  description: string;
  tier: number;
  cost_estimate: string;
  parameters_json: string;
  kind: string;
  config_json: string;
  enabled: number;
  created_at: string;
  updated_at: string;
}

function parseRow(r: CustomToolRow): CustomTool {
  let parameters: Record<string, unknown> = { type: 'object', properties: {} };
  let config: Record<string, unknown> = {};
  try {
    parameters = JSON.parse(r.parameters_json);
  } catch {
    // keep default schema
  }
  try {
    config = JSON.parse(r.config_json);
  } catch {
    // keep empty config
  }
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    category: r.category,
    description: r.description,
    tier: (r.tier as PermissionTier) ?? 1,
    costEstimate: r.cost_estimate,
    parameters,
    kind: (VALID_KINDS.includes(r.kind as CustomToolKind) ? r.kind : 'template') as CustomToolKind,
    config,
    enabled: Boolean(r.enabled),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function validateCustomTool(input: Partial<CustomToolInput>): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const name = String(input.name ?? '').trim();
  if (!NAME_RE.test(name)) {
    errors.push('Name must be lowercase snake_case, 3-41 chars, starting with a letter.');
  } else if (BUILTIN_TOOL_NAMES.has(name) || name.startsWith('sec_')) {
    errors.push(`Name "${name}" is reserved by a built-in tool.`);
  }
  if (!input.description || String(input.description).trim().length < 8) {
    errors.push('Description must be at least 8 characters.');
  }
  if (input.kind && !VALID_KINDS.includes(input.kind)) {
    errors.push(`Kind must be one of: ${VALID_KINDS.join(', ')}.`);
  }
  const parameters = input.parameters;
  if (parameters !== undefined) {
    if (typeof parameters !== 'object' || parameters === null || (parameters as { type?: unknown }).type !== 'object') {
      errors.push('Parameters must be a JSON Schema with type "object".');
    }
  }
  const config = (input.config ?? {}) as Record<string, unknown>;
  if (input.kind === 'template') {
    if (typeof config.expression !== 'string' || !config.expression.trim()) {
      errors.push('Template tools require config.expression (e.g. "upper(text)").');
    } else {
      try {
        evaluateExpression(config.expression, {});
      } catch (err) {
        // Unknown identifiers resolve to null, so syntax errors surface here.
        const msg = err instanceof Error ? err.message : 'invalid expression';
        if (/Unknown function|Unexpected|Expected|Unterminated|Invalid number|characters/.test(msg)) {
          errors.push(`Template expression error: ${msg}`);
        }
      }
    }
  }
  if (input.kind === 'http') {
    const url = String(config.url ?? '');
    if (!/^https?:\/\//i.test(url)) {
      errors.push('HTTP tools require config.url starting with http:// or https://.');
    }
    if (config.method && !['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(String(config.method).toUpperCase())) {
      errors.push('config.method must be GET, POST, PUT, PATCH, DELETE, or HEAD.');
    }
  }
  if (input.kind === 'shell') {
    if (typeof config.command !== 'string' || !config.command.trim()) {
      errors.push('Shell tools require config.command.');
    }
  }
  return { ok: errors.length === 0, errors };
}

function effectiveTier(kind: CustomToolKind, tier: number | undefined): PermissionTier {
  const base = tier === 0 || tier === 1 || tier === 2 ? tier : 1;
  if (kind === 'shell') return 2;
  if (kind === 'http') return Math.max(1, base) as PermissionTier;
  return base as PermissionTier;
}

export function listCustomTools(userId = 'default'): CustomTool[] {
  ensureSeeded(userId);
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM custom_tools WHERE user_id = ? ORDER BY enabled DESC, category ASC, name ASC')
    .all(userId) as unknown as CustomToolRow[];
  return rows.map(parseRow);
}

export function getCustomTool(userId: string, nameOrId: string): CustomTool | null {
  ensureSeeded(userId);
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM custom_tools WHERE user_id = ? AND (id = ? OR name = ?)')
    .get(userId, nameOrId, nameOrId) as unknown as CustomToolRow | undefined;
  return row ? parseRow(row) : null;
}

export function createCustomTool(userId: string, input: CustomToolInput): { ok: true; tool: CustomTool } | { ok: false; errors: string[] } {
  ensureSeeded(userId);
  const name = String(input.name ?? '').trim();
  const kind = input.kind;
  const parameters = input.parameters ?? { type: 'object', properties: {} };
  const payload: CustomToolInput = {
    ...input,
    name,
    kind,
    category: (input.category || 'custom.user').trim(),
    parameters,
    config: input.config ?? {},
    costEstimate: input.costEstimate || '$0',
  };
  const validation = validateCustomTool(payload);
  if (!validation.ok) return { ok: false, errors: validation.errors };

  const db = getDb();
  const now = new Date().toISOString();
  const existing = db
    .prepare('SELECT id FROM custom_tools WHERE user_id = ? AND name = ?')
    .get(userId, name) as { id: string } | undefined;
  if (existing && existing.id !== input.id) {
    return { ok: false, errors: [`A custom tool named "${name}" already exists.`] };
  }

  const id = input.id || crypto.randomUUID();
  db.prepare(
    `INSERT OR REPLACE INTO custom_tools
      (id, user_id, name, category, description, tier, cost_estimate, parameters_json, kind, config_json, enabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    name,
    payload.category || 'custom.user',
    String(payload.description).trim(),
    effectiveTier(kind, payload.tier),
    payload.costEstimate || '$0',
    JSON.stringify(parameters),
    kind,
    JSON.stringify(payload.config),
    input.enabled === false ? 0 : 1,
    now,
    now
  );
  const tool = getCustomTool(userId, id) as CustomTool;
  return { ok: true, tool };
}

export function updateCustomTool(
  userId: string,
  id: string,
  patch: Partial<CustomToolInput>
): { ok: true; tool: CustomTool } | { ok: false; errors: string[] } {
  const existing = getCustomTool(userId, id);
  if (!existing || existing.id !== id) {
    return { ok: false, errors: ['Custom tool not found.'] };
  }
  const merged: CustomToolInput = {
    id: existing.id,
    name: patch.name ?? existing.name,
    category: patch.category ?? existing.category,
    description: patch.description ?? existing.description,
    tier: patch.tier ?? existing.tier,
    costEstimate: patch.costEstimate ?? existing.costEstimate,
    parameters: patch.parameters ?? existing.parameters,
    kind: patch.kind ?? existing.kind,
    config: patch.config ?? existing.config,
    enabled: patch.enabled ?? existing.enabled,
  };
  const validation = validateCustomTool(merged);
  if (!validation.ok) return { ok: false, errors: validation.errors };

  const db = getDb();
  const now = new Date().toISOString();
  const nameTaken = db
    .prepare('SELECT id FROM custom_tools WHERE user_id = ? AND name = ? AND id != ?')
    .get(userId, merged.name, id) as { id: string } | undefined;
  if (nameTaken) return { ok: false, errors: [`A custom tool named "${merged.name}" already exists.`] };

  db.prepare(
    `UPDATE custom_tools SET name = ?, category = ?, description = ?, tier = ?, cost_estimate = ?,
      parameters_json = ?, kind = ?, config_json = ?, enabled = ?, updated_at = ? WHERE id = ? AND user_id = ?`
  ).run(
    merged.name,
    (merged.category || 'custom.user').trim(),
    String(merged.description).trim(),
    effectiveTier(merged.kind, merged.tier),
    merged.costEstimate || '$0',
    JSON.stringify(merged.parameters ?? { type: 'object', properties: {} }),
    merged.kind,
    JSON.stringify(merged.config ?? {}),
    merged.enabled === false ? 0 : 1,
    now,
    id,
    userId
  );
  return { ok: true, tool: getCustomTool(userId, id) as CustomTool };
}

export function deleteCustomTool(userId: string, id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM custom_tools WHERE user_id = ? AND id = ?').run(userId, id);
  return res.changes > 0;
}

export function customToolToDescriptor(t: CustomTool): ToolDescriptor {
  return {
    name: t.name,
    category: t.category,
    description: `[custom:${t.kind}] ${t.description}`,
    tier: t.tier,
    costEstimate: t.costEstimate,
    parameters: t.parameters,
  };
}

export function listEnabledCustomToolDescriptors(userId = 'default'): ToolDescriptor[] {
  try {
    return listCustomTools(userId)
      .filter((t) => t.enabled)
      .map(customToolToDescriptor);
  } catch {
    return [];
  }
}

function valueToText(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function substitute(template: string, args: Record<string, unknown>, mode: 'raw' | 'url' | 'json' | 'shell'): string {
  return template.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (_m, key: string) => {
    const s = valueToText(args[key]);
    if (mode === 'url') return encodeURIComponent(s);
    if (mode === 'json') return JSON.stringify(s).slice(1, -1);
    if (mode === 'shell') return `'${s.replace(/'/g, `'\\''`)}'`;
    return s;
  });
}

function substituteHeaders(headers: Record<string, unknown>, args: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(headers)) {
    let text = substitute(String(val ?? ''), args, 'raw');
    text = text.replace(/\{\{\s*env:([A-Z0-9_]+)\s*\}\}/g, (_m, name: string) => process.env[name] ?? '');
    out[key] = text;
  }
  return out;
}

function workspaceDir(): string {
  const dir = path.join(process.cwd(), 'data', 'workspace');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const MAX_TEXT = 12000;

export async function executeCustomTool(
  userId: string,
  nameOrId: string,
  args: Record<string, unknown> = {}
): Promise<{ result: ToolResult; tier: PermissionTier }> {
  const tool = getCustomTool(userId, nameOrId);
  if (!tool) {
    return { result: { ok: false, error: `Unknown custom tool: ${nameOrId}` }, tier: 1 };
  }
  if (!tool.enabled) {
    return { result: { ok: false, error: `Custom tool "${tool.name}" is disabled.` }, tier: tool.tier };
  }

  try {
    if (tool.kind === 'template') {
      const expr = String(tool.config.expression ?? '');
      const value = evaluateExpression(expr, args);
      return {
        result: {
          ok: true,
          badge: 'REAL',
          data: {
            result: value,
            output: typeof value === 'object' && value !== null ? JSON.stringify(value) : valueToText(value),
          },
        },
        tier: tool.tier,
      };
    }

    if (tool.kind === 'http') {
      const rawUrl = String(tool.config.url ?? '');
      const url = substitute(rawUrl, args, 'url');
      if (!/^https?:\/\//i.test(url)) {
        return { result: { ok: false, error: 'Custom HTTP tool URL must use http(s).' }, tier: tool.tier };
      }
      const method = String(tool.config.method ?? 'GET').toUpperCase();
      const headers: Record<string, string> = {
        ...(tool.config.headers && typeof tool.config.headers === 'object'
          ? substituteHeaders(tool.config.headers as Record<string, unknown>, args)
          : {}),
      };
      let body: string | undefined;
      if (tool.config.body !== undefined && method !== 'GET' && method !== 'HEAD') {
        body = substitute(String(tool.config.body), args, 'json');
        if (!Object.keys(headers).some((h) => h.toLowerCase() === 'content-type')) {
          headers['Content-Type'] = 'application/json';
        }
      }
      const timeoutMs = Math.max(1000, Math.min(30000, Number(tool.config.timeoutMs) || 12000));
      const res = await fetch(url, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = (await res.text()).slice(0, MAX_TEXT);
      let parsed: unknown = text;
      if ((res.headers.get('content-type') || '').includes('json')) {
        try {
          parsed = JSON.parse(text);
        } catch {
          // keep text
        }
      }
      return {
        result: res.ok
          ? { ok: true, badge: 'REAL', data: { status: res.status, body: parsed } }
          : { ok: false, error: `HTTP ${res.status}`, data: { status: res.status, body: parsed } },
        tier: tool.tier,
      };
    }

    // shell
    const command = substitute(String(tool.config.command ?? ''), args, 'shell');
    const timeoutMs = Math.max(1000, Math.min(30000, Number(tool.config.timeoutMs) || 12000));
    const shell = process.platform === 'win32' ? process.env.ComSpec || 'cmd.exe' : '/bin/bash';
    try {
      const { stdout, stderr } = await execAsync(command, {
        cwd: workspaceDir(),
        timeout: timeoutMs,
        maxBuffer: 1024 * 1024,
        shell,
      });
      return {
        result: {
          ok: true,
          badge: 'REAL',
          data: {
            command,
            exitCode: 0,
            stdout: stdout.slice(0, MAX_TEXT),
            stderr: stderr.slice(0, 2000),
          },
        },
        tier: tool.tier,
      };
    } catch (err) {
      const e = err as { code?: number | string; stdout?: string; stderr?: string; message?: string; killed?: boolean };
      return {
        result: {
          ok: false,
          error: e.killed ? `Shell command timed out after ${timeoutMs}ms.` : `Shell command failed (exit ${e.code ?? 'unknown'}).`,
          data: {
            command,
            exitCode: typeof e.code === 'number' ? e.code : 1,
            stdout: (e.stdout ?? '').slice(0, MAX_TEXT),
            stderr: (e.stderr ?? e.message ?? '').slice(0, 2000),
          },
        },
        tier: tool.tier,
      };
    }
  } catch (err) {
    return {
      result: { ok: false, error: err instanceof Error ? err.message : 'Custom tool execution failed.' },
      tier: tool.tier,
    };
  }
}
