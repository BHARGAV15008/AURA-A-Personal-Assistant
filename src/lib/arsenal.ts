import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ARSENAL_TOOLS, ARSENAL_TOOL_COUNT, type ArsenalToolMeta } from './arsenal-data';
import type { ToolDescriptor, ToolResult } from './types';

/**
 * Python-backed deterministic Cyber & AI/ML tool packs (ported from Dhiyami).
 *
 * 105 defensive cybersecurity scanners/analyzers + 56 AI/ML engineering
 * calculators/auditors. Every tool is read-only and local-first: it inspects
 * text you pass in, computes a deterministic result, or scans files inside the
 * AURA workspace. Execution goes through `scripts/arsenal/bridge.py` (stdlib
 * Python only, no third-party packages, no network calls).
 *
 * When Python 3 is unavailable, the tools stay listed but return an explicit
 * `ok: false` error instead of pretending to run.
 */

export type { ArsenalToolMeta };
export { ARSENAL_TOOLS, ARSENAL_TOOL_COUNT };

const BY_NAME = new Map<string, ArsenalToolMeta>(ARSENAL_TOOLS.map((t) => [t.name, t]));

export function isArsenalTool(name: string): boolean {
  return BY_NAME.has(name);
}

export function getArsenalToolMeta(name: string): ArsenalToolMeta | undefined {
  return BY_NAME.get(name);
}

function groupSlug(group: string): string {
  return (
    group
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'general'
  );
}

/** Descriptor list for the tool registry UI, MCP catalog, stats and swarm. */
export function getArsenalDescriptors(): ToolDescriptor[] {
  return ARSENAL_TOOLS.map((t) => ({
    name: t.name,
    category: `arsenal.${t.category}.${groupSlug(t.group)}`,
    description: `[${t.category === 'cyber' ? 'Cyber' : 'AI/ML'} · ${t.group}] ${t.description}`,
    tier: 0,
    costEstimate: '$0',
    parameters: t.parameters,
  }));
}

export function arsenalBridgePath(): string {
  const override = process.env.AURA_ARSENAL_BRIDGE?.trim();
  if (override) return path.resolve(override);
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const candidates = [
    process.env.AURA_ARSENAL_BRIDGE_ROOT
      ? path.join(process.env.AURA_ARSENAL_BRIDGE_ROOT, 'scripts', 'arsenal', 'bridge.py')
      : '',
    path.join(process.cwd(), 'scripts', 'arsenal', 'bridge.py'),
    // `next start` / standalone server.js runs with cwd=.next/standalone; the
    // repo-relative scripts live two directories up.
    path.join(process.cwd(), '..', '..', 'scripts', 'arsenal', 'bridge.py'),
    resources ? path.join(resources, 'arsenal', 'bridge.py') : '',
    resources ? path.join(resources, 'scripts', 'arsenal', 'bridge.py') : '',
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? candidates[0];
}

function pythonBin(): string {
  return process.env.AURA_PYTHON_BIN?.trim() || 'python3';
}

function runBridge(
  args: string[],
  stdin: string | undefined,
  timeoutMs: number
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      pythonBin(),
      args,
      {
        cwd: process.cwd(),
        timeout: timeoutMs,
        maxBuffer: 6 * 1024 * 1024,
        env: {
          ...process.env,
          PYTHONIOENCODING: 'utf-8',
          AURA_WORKSPACE_ROOT: process.env.AURA_WORKSPACE_ROOT?.trim() || process.cwd(),
        },
      },
      (err, stdout, stderr) => {
        if (err) {
          const e = Object.assign(new Error(err.message), {
            code: (err as NodeJS.ErrnoException).code,
            killed: err.killed,
            stdout,
            stderr,
          });
          reject(e);
          return;
        }
        resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
      }
    );
    if (stdin !== undefined) {
      child.stdin?.end(stdin);
    }
  });
}

/**
 * Run one arsenal tool. Never throws: returns `{ ok: false, error }` with a
 * concrete reason when Python, the bridge, or the tool itself fails.
 */
export async function runArsenalTool(
  name: string,
  args: Record<string, unknown> = {},
  timeoutMs = 20000
): Promise<ToolResult> {
  if (!isArsenalTool(name)) {
    return { ok: false, error: `Unknown arsenal tool: ${name}` };
  }
  const bridge = arsenalBridgePath();
  if (!fs.existsSync(bridge)) {
    return {
      ok: false,
      error: `Arsenal bridge not found at ${bridge}. Set AURA_ARSENAL_BRIDGE or run from the project root.`,
    };
  }
  try {
    const { stdout } = await runBridge([bridge, 'run', name], JSON.stringify(args ?? {}), timeoutMs);
    let parsed: { ok?: boolean; data?: unknown; error?: string };
    try {
      parsed = JSON.parse(stdout.trim()) as typeof parsed;
    } catch {
      return {
        ok: false,
        error: `Arsenal bridge returned non-JSON output for "${name}".`,
        data: { raw: stdout.slice(0, 400) },
      };
    }
    if (!parsed.ok) {
      return { ok: false, error: parsed.error || `Arsenal tool "${name}" failed.` };
    }
    const inner = (parsed.data ?? {}) as { ok?: boolean; error?: string };
    if (inner && inner.ok === false) {
      return { ok: false, error: inner.error || `Arsenal tool "${name}" reported failure.`, badge: 'REAL' };
    }
    return { ok: true, badge: 'REAL', data: parsed.data };
  } catch (err) {
    const e = err as NodeJS.ErrnoException & { killed?: boolean; stderr?: string };
    if (e.code === 'ENOENT') {
      return {
        ok: false,
        error: `Python 3 is required for arsenal tools but "${pythonBin()}" was not found. Install Python 3 or set AURA_PYTHON_BIN.`,
      };
    }
    if (e.killed) {
      return { ok: false, error: `Arsenal tool "${name}" timed out after ${timeoutMs}ms.` };
    }
    return {
      ok: false,
      error: `Arsenal tool "${name}" failed: ${e.message}`,
      data: e.stderr ? { stderr: e.stderr.slice(0, 400) } : undefined,
    };
  }
}
