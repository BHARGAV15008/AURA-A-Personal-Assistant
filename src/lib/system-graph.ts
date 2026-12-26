import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { promisify } from 'node:util';
import { getDb } from '@/lib/db';
import {
  APP_DEFS,
  appIconUrl,
  detectAppKey,
  GRAPH_GROUPS,
  getGroupDef,
  resolveAppSpec,
  type AppSpec,
  type GraphGroupKey,
} from '@/lib/app-registry';
import type {
  GraphGroupSummary,
  GraphImpact,
  GraphLink,
  GraphLinkKind,
  GraphNode,
  SystemGraphPayload,
} from '@/lib/system-graph-types';

const execFileAsync = promisify(execFile);

interface ProcInfo {
  pid: number;
  ppid: number;
  cpuPct: number;
  memPct: number;
  rssKb: number;
  rssMb: number;
  user: string;
  stat: string;
  comm: string;
  args: string;
  appKey: string;
}

interface ActivityDraft {
  id: string;
  label: string;
  sublabel: string;
  status: 'active' | 'completed' | 'failed';
  impact: GraphImpact;
  summary: string;
  needs: string[];
  pros: string[];
  cons: string[];
  meta: Record<string, string | number | boolean | undefined>;
  linkedSoftwareId: string;
  reason: string;
}

const MAX_PROCESS_NODES = 96;
const CACHE_TTL_MS = 1200;
const ZOMBIE_RE = /^Z/;
const STOPPED_RE = /^T/;
const RUNNING_RE = /^R/;

/**
 * A live process row: excludes stopped (T/t), zombie (Z/z) and dead (X/x)
 * states. Used for software aggregation because apps keep sleeping workers.
 */
export function isLiveProcess(stat: string): boolean {
  const state = (stat || '').trim().charAt(0);
  if (!state) return false;
  return !/[TtZzXx]/.test(state);
}

/**
 * Strictly running right now: Linux `ps` state R (running or runnable on a
 * CPU). Only these processes get graph nodes — sleeping (S/D/I), stopped
 * (T/t), zombie (Z/z) and dead (X/x) rows are not shown as process nodes.
 */
export function isRunningProcess(stat: string): boolean {
  return RUNNING_RE.test((stat || '').trim());
}

let cache: { at: number; userId: string; payload: SystemGraphPayload } | null = null;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function prettyComm(comm: string): string {
  return comm
    .replace(/^\[|\]$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}

function readComm(pid: number, fallback: string): string {
  try {
    const raw = fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim();
    if (raw) return raw;
  } catch {
    // Non-Linux or restricted /proc: fall back to the argv[0] basename.
  }
  const first = fallback.trim().split(/\s+/)[0] || '';
  return first.split('/').pop() || first;
}

function readDistro(): string {
  try {
    const raw = fs.readFileSync('/etc/os-release', 'utf8');
    const m = raw.match(/^PRETTY_NAME="?([^"\n]+)"?/m);
    if (m) return m[1];
    const name = raw.match(/^NAME="?([^"\n]+)"?/m);
    if (name) return name[1];
  } catch {
    // ignore
  }
  return `${os.type()} ${os.release()}`;
}

async function listProcesses(): Promise<ProcInfo[]> {
  let stdout = '';
  try {
    const out = await execFileAsync(
      'ps',
      ['-eww', '-o', 'pid=,ppid=,pcpu=,pmem=,rss=,user=,stat=,args=', '--sort=-pcpu'],
      { encoding: 'utf8', timeout: 5000, maxBuffer: 8 * 1024 * 1024 }
    );
    stdout = out.stdout;
  } catch {
    return [];
  }

  const cwd = process.cwd();
  const out: ProcInfo[] = [];
  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue;
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s+(\S+)(?:\s+(.*))?$/);
    if (!m) continue;
    const pid = Number(m[1]);
    const ppid = Number(m[2]);
    const cpuPct = Number(m[3]) || 0;
    const memPct = Number(m[4]) || 0;
    const rssKb = Number(m[5]) || 0;
    const user = m[6];
    const stat = m[7];
    const args = (m[8] ?? '').trim();
    if (pid <= 1 || ppid === 2) continue; // skip init & kernel threads
    if (!isLiveProcess(stat)) continue; // skip stopped / zombie / dead processes
    if (stat === 'Z' && args.includes('kworker')) continue;
    // Skip the ps invocation itself.
    if (args.startsWith('ps ') && args.includes('pid=,ppid=')) continue;
    const comm = readComm(pid, args);
    if (comm === 'kthreadd') continue;
    const appKey = detectAppKey(comm, args, cwd);
    out.push({
      pid,
      ppid,
      cpuPct,
      memPct,
      rssKb,
      rssMb: Math.round(rssKb / 1024),
      user,
      stat,
      comm,
      args,
      appKey,
    });
  }
  return out;
}

function processImpact(p: ProcInfo): { impact: GraphImpact; summary: string } {
  if (ZOMBIE_RE.test(p.stat)) {
    return { impact: 'critical', summary: 'Zombie / defunct process — must be reaped by its parent.' };
  }
  if (STOPPED_RE.test(p.stat)) {
    return { impact: 'warn', summary: 'Stopped by signal — not servicing work.' };
  }
  if (p.cpuPct >= 60 || p.memPct >= 20) {
    return { impact: 'critical', summary: 'Resource hotspot — corrupting or stopping it strongly affects the app.' };
  }
  if (p.cpuPct >= 20 || p.memPct >= 6) {
    return { impact: 'warn', summary: 'Active worker with noticeable CPU / memory load.' };
  }
  return { impact: 'safe', summary: 'Auxiliary or idle worker — low blast radius if it stops.' };
}

function processNeedsCons(
  p: ProcInfo,
  appLabel: string,
  parentLabel: string,
  primary: boolean
): { needs: string[]; pros: string[]; cons: string[] } {
  const needs = [
    `Parent: ${parentLabel}`,
    `${p.rssMb} MB RSS · ${round1(p.memPct)}% RAM`,
    `${round1(p.cpuPct)}% CPU · user ${p.user}`,
  ];
  const pros: string[] = [];
  const cons: string[] = [];
  if (round1(p.cpuPct) < 20) pros.push('Light CPU footprint right now.');
  if (p.stat.includes('l')) pros.push('Multi-threaded worker — handles parallel work.');
  if (/^[SI]/.test(p.stat)) pros.push('Sleeping / idle, not spinning the CPU.');
  if (pros.length === 0) pros.push(`Active member of ${appLabel}; scheduler can preempt it fairly.`);

  if (ZOMBIE_RE.test(p.stat)) cons.push('Zombie / defunct — holds a PID slot until the parent reaps it.');
  if (STOPPED_RE.test(p.stat)) cons.push('Stopped by signal — not servicing requests.');
  if (p.cpuPct >= 40) cons.push('CPU hotspot — stopping it frees a core but may stall app work.');
  if (p.memPct >= 5) cons.push('Significant memory consumer — contributes to RAM pressure.');
  if (primary) cons.push(`Primary worker of ${appLabel} — stopping it degrades or kills the app.`);
  if (p.ppid === 1) cons.push('Orphaned / adopted by init — parent exited earlier.');
  if (cons.length === 0) cons.push('If it stops, the app loses this worker until it is respawned.');
  return { needs, pros, cons };
}

function softwareNeedsCons(
  app: AppSpec,
  stats: {
    instances: number;
    running: number;
    sleeping: number;
    zombies: number;
    cpuPct: number;
    memPct: number;
    rssMb: number;
    topComm: string;
  }
): { needs: string[]; pros: string[]; cons: string[] } {
  const needs = [
    `${stats.instances} process instance${stats.instances === 1 ? '' : 's'} (${stats.running} running)`,
    `${stats.rssMb} MB RAM · ${round1(stats.cpuPct)}% CPU`,
    `Supervisor: ${stats.topComm || 'init'} · ${app.group}`,
  ];
  const pros: string[] = [];
  const cons: string[] = [];
  if (stats.instances > 1) pros.push('Multi-process isolation — one helper crash will not take down the whole app.');
  if (stats.cpuPct < 15) pros.push('Low CPU pressure — leaves headroom for other software.');
  if (stats.memPct < 5) pros.push('Compact memory profile.');
  if (stats.zombies === 0) pros.push('Healthy process tree with no zombie children.');
  if (pros.length === 0) pros.push('Actively working and occupying resources as expected.');

  if (stats.cpuPct >= 40) cons.push('CPU-heavy right now — foreground work may stutter.');
  if (stats.memPct >= 10) cons.push('High memory use — a major contributor to RAM pressure.');
  if (stats.instances === 1) cons.push('Single process — if it stops, the entire software goes offline.');
  if (stats.zombies > 0) cons.push(`${stats.zombies} zombie helper${stats.zombies === 1 ? '' : 's'} waiting to be reaped.`);
  if (stats.running === 0) cons.push('All workers are sleeping — may not respond immediately.');
  if (cons.length === 0) cons.push('Auxiliary helpers exit automatically when the main process stops.');
  return { needs, pros, cons };
}

type LinkRel =
  | { label: string; reason: string; impact: GraphImpact };

function safeAll<T>(sql: string, ...params: unknown[]): T[] {
  try {
    return getDb().prepare(sql).all(...(params as never[])) as T[];
  } catch {
    return [];
  }
}

function collectActivities(): ActivityDraft[] {
  const out: ActivityDraft[] = [];
  const auraId = 'sw:aura';

  const tools = safeAll<{
    id: string;
    tool: string;
    tier: number;
    duration_ms: number;
    result_json: string;
    created_at: string;
  }>(
    'SELECT id, tool, tier, duration_ms, result_json, created_at FROM tool_calls ORDER BY created_at DESC LIMIT 8'
  );
  for (const row of tools) {
    let ok = true;
    try {
      const parsed = JSON.parse(row.result_json) as { ok?: boolean };
      if (parsed && parsed.ok === false) ok = false;
    } catch {
      // ignore malformed result payloads
    }
    const slow = (row.duration_ms ?? 0) >= 2500;
    const impact: GraphImpact = !ok ? 'critical' : slow ? 'warn' : 'safe';
    out.push({
      id: `act:tool:${row.id}`,
      label: `Tool · ${row.tool}`,
      sublabel: `${row.duration_ms ?? 0} ms · tier ${row.tier} · ${ok ? 'completed' : 'failed'}`,
      status: ok ? 'completed' : 'failed',
      impact,
      summary: ok
        ? `AURA executed the ${row.tool} tool successfully in ${row.duration_ms ?? 0} ms.`
        : `AURA tool call ${row.tool} failed — inspect the recorded result and retry.`,
      needs: ['AURA runtime', `Tool contract tier ${row.tier}`, `${row.duration_ms ?? 0} ms execution`],
      pros: ok ? ['Completed without error.'] : [],
      cons: ok
        ? [slow ? 'Slow execution — investigate latency if it recurs.' : 'One-shot execution: no persistent runtime footprint.']
        : ['Tool call failed — check logs and retry with corrected arguments.'],
      meta: {
        softwareId: auraId,
        activityKind: 'tool',
        tool: row.tool,
        tier: row.tier,
        durationMs: row.duration_ms ?? 0,
        createdAt: row.created_at,
        status: ok ? 'completed' : 'failed',
      },
      linkedSoftwareId: auraId,
      reason: !ok
        ? 'A failed tool call degrades AURA task reliability until retried.'
        : slow
          ? 'Completed, but elevated latency is a warning sign for this workflow.'
          : 'Completed cleanly — no ongoing runtime dependency on this activity.',
    });
  }

  const jobs = safeAll<{
    id: string;
    type: string;
    input: string;
    status: string;
    created_at: string;
  }>('SELECT id, type, input, status, created_at FROM agent_jobs ORDER BY created_at DESC LIMIT 4');
  for (const job of jobs) {
    const failed = /fail|error|cancel/i.test(job.status);
    const active = !failed && !/complete|done|success/i.test(job.status);
    const status: ActivityDraft['status'] = failed ? 'failed' : active ? 'active' : 'completed';
    const impact: GraphImpact = failed ? 'critical' : active ? 'warn' : 'safe';
    const goal = (job.input || '').trim().slice(0, 90) || 'agent task';
    out.push({
      id: `act:agent:${job.id}`,
      label: `Agent · ${job.type}`,
      sublabel: `${job.status} · ${goal}`,
      status,
      impact,
      summary: `Agent job "${job.type}" is ${job.status}: ${goal}`,
      needs: ['AURA runtime', 'Agent loop', 'LLM provider'],
      pros: status === 'completed' ? ['Finished its multi-stage pipeline.'] : [],
      cons: [
        status === 'failed'
          ? 'Job failed — review its report and stage trace.'
          : status === 'active'
            ? 'Still running — stopping the runtime cancels remaining stages.'
            : 'One-shot job: nothing keeps running after completion.',
      ],
      meta: {
        softwareId: auraId,
        activityKind: 'agent',
        jobType: job.type,
        jobStatus: job.status,
        createdAt: job.created_at,
        status,
      },
      linkedSoftwareId: auraId,
      reason:
        status === 'failed'
          ? 'Failed job means the requested outcome was not delivered.'
          : status === 'active'
            ? 'In-flight job depends on the AURA runtime staying up.'
            : 'Completed job has no ongoing dependency on AURA.',
    });
  }

  const runs = safeAll<{
    id: string;
    workflow_name: string;
    status: string;
    duration_ms: number;
    started_at: string;
  }>(
    'SELECT id, workflow_name, status, duration_ms, started_at FROM workflow_runs ORDER BY started_at DESC LIMIT 4'
  );
  for (const run of runs) {
    const failed = /fail|error/i.test(run.status);
    const active = !failed && !/complete|done|success/i.test(run.status);
    const status: ActivityDraft['status'] = failed ? 'failed' : active ? 'active' : 'completed';
    const impact: GraphImpact = failed ? 'critical' : active ? 'warn' : 'safe';
    out.push({
      id: `act:workflow:${run.id}`,
      label: `Workflow · ${run.workflow_name}`,
      sublabel: `${run.status} · ${run.duration_ms ?? 0} ms`,
      status,
      impact,
      summary: `Workflow "${run.workflow_name}" ${run.status} in ${run.duration_ms ?? 0} ms.`,
      needs: ['AURA runtime', 'Workflow scheduler', 'Registered tools'],
      pros: status === 'completed' ? ['All workflow steps completed.'] : [],
      cons: [
        status === 'failed'
          ? 'A workflow step failed — inspect run log for the failing step.'
          : status === 'active'
            ? 'Workflow still executing — stopping AURA aborts remaining steps.'
            : 'One-shot run: no persistent runtime footprint.',
      ],
      meta: {
        softwareId: auraId,
        activityKind: 'workflow',
        workflow: run.workflow_name,
        workflowStatus: run.status,
        durationMs: run.duration_ms ?? 0,
        createdAt: run.started_at,
        status,
      },
      linkedSoftwareId: auraId,
      reason:
        status === 'failed'
          ? 'Failed workflow run did not deliver its intended automation.'
          : status === 'active'
            ? 'Running workflow depends on the AURA runtime.'
            : 'Completed run has no ongoing dependency on AURA.',
    });
  }

  const audits = safeAll<{
    action: string;
    target: string;
    in_scope: number;
    badge: string;
    reason: string;
    created_at: string;
  }>(
    'SELECT action, target, in_scope, badge, reason, created_at FROM security_audit_logs ORDER BY created_at DESC LIMIT 4'
  );
  for (const audit of audits) {
    const inScope = Boolean(audit.in_scope);
    const status: ActivityDraft['status'] = inScope ? 'completed' : 'failed';
    const impact: GraphImpact = inScope ? 'safe' : 'critical';
    const created = audit.created_at || String(Math.random());
    out.push({
      id: `act:security:${audit.action}:${created}`,
      label: `Security · ${audit.action}`,
      sublabel: `${audit.target}${inScope ? '' : ' · OUT OF SCOPE'}`,
      status,
      impact,
      summary: inScope
        ? `${audit.action} ran against ${audit.target} inside an authorized ROE scope (${audit.badge}).`
        : `${audit.action} against ${audit.target} was blocked/flagged: ${audit.reason}`,
      needs: ['AURA runtime', `Target ${audit.target}`, 'ROE scope gate'],
      pros: inScope ? ['Authorized within an active Rules-of-Engagement scope.'] : [],
      cons: [
        inScope
          ? 'One-shot audit entry — no persistent target state.'
          : 'Out-of-scope security probe flagged — review ROE targets and policy immediately.',
      ],
      meta: {
        softwareId: auraId,
        activityKind: 'security',
        action: audit.action,
        target: audit.target,
        inScope,
        badge: audit.badge,
        createdAt: audit.created_at,
        status,
      },
      linkedSoftwareId: auraId,
      reason: inScope
        ? 'Authorized audit completed; no ongoing runtime dependency.'
        : 'Scope violation / policy alert — strongly impacts trust and must be reviewed.',
    });
  }

  return out;
}

export async function buildSystemGraph(userId = 'default'): Promise<SystemGraphPayload> {
  const started = Date.now();
  if (cache && cache.userId === userId && started - cache.at < CACHE_TTL_MS) {
    return { ...cache.payload, scanMs: Date.now() - started };
  }

  const procs = await listProcesses();
  const hostname = os.hostname() || 'localhost';
  const totalMemMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
  const cpuCount = Math.max(1, os.cpus().length);
  const loadAvg = os.loadavg().map((n) => round1(n));

  // Group processes into software buckets.
  const buckets = new Map<string, ProcInfo[]>();
  const ensured = new Map<string, AppSpec>();
  for (const p of procs) {
    const spec = resolveAppSpec(p.appKey);
    ensured.set(p.appKey, spec);
    const list = buckets.get(p.appKey) ?? [];
    list.push(p);
    buckets.set(p.appKey, list);
  }
  if (!buckets.has('aura')) {
    buckets.set('aura', []);
    ensured.set('aura', resolveAppSpec('aura'));
  }

  // Only processes actively running right now (ps state R) become process
  // nodes; sleeping/idle/stopped workers are not drawn. Live non-running
  // processes still feed software aggregates so installed apps stay visible.
  const procScore = (p: ProcInfo) => p.cpuPct * 4 + p.memPct * 3 + (p.rssKb / 1024) * 0.01;
  const runningProcs = procs.filter((p) => isRunningProcess(p.stat));
  const selectedProcs = [...runningProcs]
    .sort((a, b) => procScore(b) - procScore(a))
    .slice(0, MAX_PROCESS_NODES);
  const selectedPids = new Set(selectedProcs.map((p) => p.pid));

  const nodes: GraphNode[] = [];
  const links: GraphLink[] = [];
  const linkSeen = new Set<string>();
  const addLink = (
    source: string,
    target: string,
    kind: GraphLinkKind,
    impact: GraphImpact,
    label: string,
    reason: string
  ) => {
    const key = `${kind}:${source}->${target}`;
    if (linkSeen.has(key) || source === target) return;
    linkSeen.add(key);
    links.push({ id: key, source, target, kind, impact, label, reason });
  };

  const sysId = `sys:${hostname}`;

  // Activities first so group counters can include them.
  let activities: ActivityDraft[] = [];
  try {
    activities = collectActivities();
  } catch {
    activities = [];
  }

  // Software aggregates (from all processes, not just the rendered subset).
  interface SoftwareAgg {
    spec: AppSpec;
    procs: ProcInfo[];
    cpuPct: number;
    memPct: number;
    rssMb: number;
    running: number;
    sleeping: number;
    zombies: number;
    primaryPid: number;
    impact: GraphImpact;
    impactSummary: string;
    shareCpu: number;
    shareRss: number;
    groupCpu: number;
    groupRss: number;
  }
  const softwareAggs: SoftwareAgg[] = [];
  for (const [appKey, list] of buckets) {
    const spec = ensured.get(appKey) ?? resolveAppSpec(appKey);
    let cpuPct = 0;
    let memPct = 0;
    let rssMb = 0;
    let running = 0;
    let sleeping = 0;
    let zombies = 0;
    let primaryPid = 0;
    let bestScore = -1;
    const runningInApp = list.filter((p) => isRunningProcess(p.stat));
    // Prefer a currently running worker as the app's primary process so the
    // Primary PID always points at a process node visible on the graph.
    const primaryPool = runningInApp.length > 0 ? runningInApp : list;
    for (const p of list) {
      cpuPct += p.cpuPct;
      memPct += p.memPct;
      rssMb += p.rssMb;
      if (ZOMBIE_RE.test(p.stat)) zombies += 1;
      else if (isRunningProcess(p.stat)) running += 1;
      else sleeping += 1;
    }
    for (const p of primaryPool) {
      const s = procScore(p);
      if (s > bestScore) {
        bestScore = s;
        primaryPid = p.pid;
      }
    }
    cpuPct = round1(cpuPct);
    memPct = round1(memPct);
    let impact: GraphImpact = 'safe';
    let impactSummary = `${spec.label} is healthy with a low blast radius.`;
    if (cpuPct >= 80 || memPct >= 25 || (list.length === 1 && list[0] && processImpact(list[0]).impact === 'critical')) {
      impact = 'critical';
      impactSummary = `${spec.label} is under heavy load or has a critical process — losing it strongly affects the desktop.`;
    } else if (cpuPct >= 30 || memPct >= 8 || zombies > 0) {
      impact = 'warn';
      impactSummary = `${spec.label} shows resource pressure or unhealthy helpers — partial impact if it stops.`;
    }
    softwareAggs.push({
      spec,
      procs: list,
      cpuPct,
      memPct,
      rssMb,
      running,
      sleeping,
      zombies,
      primaryPid,
      impact,
      impactSummary,
      shareCpu: 0,
      shareRss: 0,
      groupCpu: 0,
      groupRss: 0,
    });
  }

  // Group aggregates.
  const groupKeys: GraphGroupKey[] = [];
  for (const g of GRAPH_GROUPS) {
    if (softwareAggs.some((s) => s.spec.group === g.key)) groupKeys.push(g.key);
  }
  const groupStats = new Map<
    GraphGroupKey,
    { software: SoftwareAgg[]; cpu: number; rss: number; procCount: number; actCount: number }
  >();
  for (const gk of groupKeys) {
    const sws = softwareAggs.filter((s) => s.spec.group === gk);
    const cpu = sws.reduce((a, s) => a + s.cpuPct, 0);
    const rss = sws.reduce((a, s) => a + s.rssMb, 0);
    // Count only actively running processes that are rendered on the graph.
    const procCount = sws.reduce(
      (a, s) => a + s.procs.filter((p) => isRunningProcess(p.stat)).length,
      0
    );
    const actCount = activities.filter((a) => (a.meta.softwareId as string)?.startsWith('sw:') && resolveAppSpec(String(a.meta.softwareId).slice(3)).group === gk).length;
    groupStats.set(gk, { software: sws, cpu, rss, procCount, actCount });
    for (const s of sws) {
      s.groupCpu = cpu;
      s.groupRss = rss;
      s.shareCpu = cpu > 0 ? s.cpuPct / cpu : 0;
      s.shareRss = rss > 0 ? s.rssMb / rss : 0;
    }
  }

  // Root system node.
  const load1 = loadAvg[0] ?? 0;
  const sysImpact: GraphImpact = load1 > cpuCount * 2 ? 'critical' : load1 > cpuCount ? 'warn' : 'safe';
  const usedMemMb = totalMemMb - freeMemMb;
  nodes.push({
    id: sysId,
    label: hostname,
    sublabel: `${readDistro()} · ${cpuCount} CPU · ${totalMemMb} MB RAM`,
    kind: 'system',
    category: 'Host',
    color: '#6366f1',
    impact: sysImpact,
    impactSummary:
      sysImpact === 'critical'
        ? 'Host overloaded — every layer is at risk if the core stalls.'
        : sysImpact === 'warn'
          ? 'Host load above CPU count — layers may slow down.'
          : 'Host healthy — core services and layers are stable.',
    needs: [`${cpuCount} CPU threads`, `${totalMemMb} MB RAM (${Math.round((usedMemMb / Math.max(1, totalMemMb)) * 100)}% used)`, `Load ${loadAvg.map((n) => n.toFixed(2)).join(' / ')}`],
    pros: [
      load1 <= cpuCount ? 'CPU load within available cores.' : 'Still responsive despite elevated load.',
      `${runningProcs.length} running process${runningProcs.length === 1 ? '' : 'es'} shown of ${procs.length} live.`,
    ],
    cons: [
      sysImpact === 'critical' ? 'Overloaded: processes will stall or be OOM-killed.' : 'Single host — losing it takes down every software layer.',
    ],
    meta: { cpuCount, totalMemMb, usedMemMb, uptimeSec: Math.round(os.uptime()), platform: os.platform(), load1 },
  });

  // Software nodes + links to their group layer.
  const swIdOf = (appKey: string) => `sw:${appKey}`;
  for (const sw of softwareAggs) {
    const app = sw.spec;
    const top = sw.procs.find((p) => p.pid === sw.primaryPid) ?? sw.procs[0];
    const parentProc = top ? procs.find((p) => p.pid === top.ppid) : undefined;
    const { needs, pros, cons } = softwareNeedsCons(app, {
      instances: sw.procs.length,
      running: sw.running,
      sleeping: sw.sleeping,
      zombies: sw.zombies,
      cpuPct: sw.cpuPct,
      memPct: sw.memPct,
      rssMb: sw.rssMb,
      topComm: top ? prettyComm(parentProc?.comm ?? top.comm) : 'init',
    });
    const groupDef = getGroupDef(app.group);
    const groupId = `grp:${app.group}`;
    nodes.push({
      id: swIdOf(app.key),
      label: app.label,
      sublabel: `${sw.procs.length} proc · ${sw.cpuPct}% CPU · ${sw.rssMb} MB`,
      kind: 'software',
      category: groupDef.label,
      groupId,
      iconUrl: `${appIconUrl(app.key)}${
        app.key.startsWith('dyn:') && (sw.procs.length >= 2 || sw.cpuPct >= 1 || sw.rssMb >= 40) ? '&search=1' : ''
      }`,
      color: app.color,
      appKey: app.key,
      cpuPct: sw.cpuPct,
      memPct: sw.memPct,
      rssMb: sw.rssMb,
      instances: sw.procs.length,
      status: sw.procs.length > 0 ? 'running' : 'unknown',
      impact: sw.impact,
      impactSummary: sw.impactSummary,
      needs,
      pros,
      cons,
      meta: {
        groupKey: app.group,
        instances: sw.procs.length,
        running: sw.running,
        sleeping: sw.sleeping,
        zombies: sw.zombies,
        primaryPid: sw.primaryPid,
        topComm: top ? prettyComm(top.comm) : '—',
        iconSource: app.localIcons?.length ? 'local / downloaded pack' : app.simpleIcon || app.iconify ? 'icon pack (online)' : 'searched online',
        isSelf: app.key === 'aura' ? true : undefined,
      },
    });

    // Software -> group link: blast radius of losing this app inside its layer.
    const gs = groupStats.get(app.group);
    const swCount = gs?.software.length ?? 1;
    const share = Math.max(sw.shareCpu, sw.shareRss);
    const sharePct = Math.round(share * 100);
    const groupImpact: GraphImpact = 'safe';
    const groupReason = `${app.label} is a minor share of ${groupDef.label} (${sharePct}%) — losing it leaves the layer healthy.`;
    const groupRel: LinkRel = { label: 'belongs to', reason: groupReason, impact: groupImpact };
    if (swCount <= 1) {
      groupRel.impact = 'critical';
      groupRel.reason = `${app.label} is the only software in ${groupDef.label} — losing it empties the whole layer.`;
    } else if (share >= 0.55 || sw.impact === 'critical') {
      groupRel.impact = 'critical';
      groupRel.reason = `${app.label} dominates ${groupDef.label} (${sharePct}% of layer resources) — losing it strongly degrades the layer.`;
    } else if (share >= 0.22 || sw.impact === 'warn') {
      groupRel.impact = 'warn';
      groupRel.reason = `${app.label} carries ${sharePct}% of ${groupDef.label} resources — losing it causes partial degradation.`;
    }
    addLink(swIdOf(app.key), groupId, 'hierarchy', groupRel.impact, groupRel.label, groupRel.reason);
  }

  // Group layer nodes + system -> group links.
  const groups: GraphGroupSummary[] = [];
  for (const gk of groupKeys) {
    const gs = groupStats.get(gk)!;
    const def = getGroupDef(gk);
    const criticalSws = gs.software.filter((s) => s.impact === 'critical').length;
    const warnSws = gs.software.filter((s) => s.impact === 'warn').length;
    const impact: GraphImpact = criticalSws > 0 ? 'critical' : warnSws > 0 ? 'warn' : 'safe';
    groups.push({
      id: `grp:${gk}`,
      key: gk,
      label: def.label,
      color: def.color,
      count: gs.software.length + gs.procCount + gs.actCount,
      processCount: gs.procCount,
      softwareCount: gs.software.length,
      activityCount: gs.actCount,
    });
    nodes.push({
      id: `grp:${gk}`,
      label: def.label,
      sublabel: `${gs.software.length} apps · ${gs.procCount} running · ${gs.cpu.toFixed(1)}% CPU`,
      kind: 'group',
      category: 'Layer',
      color: def.color,
      impact,
      impactSummary: `${def.label} layer aggregates ${gs.software.length} software app(s) and ${gs.procCount} running process(es).`,
      needs: [`${gs.software.length} software app${gs.software.length === 1 ? '' : 's'}`, `${gs.procCount} running process${gs.procCount === 1 ? '' : 'es'}`, `${gs.rss} MB RAM · ${gs.cpu.toFixed(1)}% CPU`],
      pros: [
        criticalSws === 0 ? 'No critical software in this layer right now.' : `${gs.software.length - criticalSws} software app(s) are healthy.`,
        def.description,
      ],
      cons: [
        criticalSws > 0
          ? `${criticalSws} software app(s) are critical — losing them heavily degrades this layer.`
          : warnSws > 0
            ? `${warnSws} software app(s) warn of pressure in this layer.`
            : 'Layer dependency: all apps rely on the shared host runtime.',
      ],
      meta: {
        groupKey: gk,
        softwareCount: gs.software.length,
        processCount: gs.procCount,
        activityCount: gs.actCount,
        criticalCount: criticalSws,
        warnCount: warnSws,
      },
    });
    addLink(
      sysId,
      `grp:${gk}`,
      'hierarchy',
      'critical',
      'governs',
      `Host failure removes the entire ${def.label} layer — critical dependency.`
    );
  }

  // Process nodes + instance / parent links.
  const selectedById = new Map(selectedProcs.map((p) => [p.pid, p]));
  for (const sw of softwareAggs) {
    const app = sw.spec;
    const groupDef = getGroupDef(app.group);
    const list = sw.procs.filter((p) => selectedPids.has(p.pid));
    for (const p of list) {
      const parentProc = procs.find((x) => x.pid === p.ppid);
      const parentLabel = p.ppid === 0 ? 'kernel' : parentProc ? `${prettyComm(parentProc.comm)} (PID ${p.ppid})` : `PID ${p.ppid}`;
      const primary = p.pid === sw.primaryPid;
      const imp = processImpact(p);
      const { needs, pros, cons } = processNeedsCons(p, app.label, parentLabel, primary);
      const cpuShare = sw.cpuPct > 0 ? p.cpuPct / sw.cpuPct : 1 / Math.max(1, sw.procs.length);
      const rssShare = sw.rssMb > 0 ? p.rssMb / sw.rssMb : 1 / Math.max(1, sw.procs.length);
      const share = Math.max(cpuShare, rssShare);
      nodes.push({
        id: `proc:${p.pid}`,
        label: prettyComm(p.comm),
        sublabel: `PID ${p.pid} · ${p.cpuPct.toFixed(1)}% CPU · ${p.rssMb} MB`,
        kind: 'process',
        category: app.label,
        groupId: `grp:${app.group}`,
        parentId: swIdOf(app.key),
        appKey: app.key,
        pid: p.pid,
        ppid: p.ppid,
        cpuPct: round1(p.cpuPct),
        memPct: round1(p.memPct),
        rssMb: p.rssMb,
        user: p.user,
        state: p.stat,
        status: 'running',
        color: app.color,
        impact: imp.impact,
        impactSummary: imp.summary,
        needs,
        pros,
        cons,
        command: p.args.slice(0, 420),
        meta: {
          appLabel: app.label,
          appKey: app.key,
          groupKey: app.group,
          stat: p.stat,
          primary,
          threads: p.stat.includes('l') ? 'multi-threaded' : 'single-threaded',
          sharePct: Math.round(share * 100),
          isSelf: p.pid === process.pid ? true : undefined,
        },
      });

      // Process -> software link: impact on the app if this process stops/corrupts.
      let linkImpact: GraphImpact;
      let linkReason: string;
      if (primary || share >= 0.55 || sw.procs.length === 1) {
        linkImpact = 'critical';
        linkReason = `Primary worker (${Math.round(share * 100)}% of ${app.label}'s footprint) — stopping or corrupting it takes down / strongly degrades the app.`;
      } else if (share >= 0.18 || sw.procs.length <= 2) {
        linkImpact = 'warn';
        linkReason = `Supporting worker (${Math.round(share * 100)}% of ${app.label}'s footprint) — losing it causes partial degradation.`;
      } else {
        linkImpact = 'safe';
        linkReason = `Auxiliary helper (${Math.round(share * 100)}% of ${app.label}'s footprint) — the app survives losing it.`;
      }
      addLink(`proc:${p.pid}`, swIdOf(app.key), 'instance', linkImpact, 'instance of', linkReason);

      // Process -> parent process link (only if parent node is visible).
      if (selectedById.has(p.ppid)) {
        let parentImpact: GraphImpact = 'safe';
        let parentReason = `Auxiliary child — ${prettyComm(parentProc?.comm ?? 'parent')} keeps running if PID ${p.pid} stops.`;
        if (p.cpuPct >= 40 || p.memPct >= 15) {
          parentImpact = 'critical';
          parentReason = `Heavy child (${p.cpuPct.toFixed(1)}% CPU, ${p.memPct.toFixed(1)}% RAM) — losing it strongly affects parent PID ${p.ppid}.`;
        } else if (p.cpuPct >= 15 || p.memPct >= 5) {
          parentImpact = 'warn';
          parentReason = `Active child — parent PID ${p.ppid} loses partial work if this process stops.`;
        }
        addLink(`proc:${p.pid}`, `proc:${p.ppid}`, 'parent', parentImpact, 'spawned by', parentReason);
      }
    }
  }

  // Activity nodes + runtime links to AURA.
  for (const a of activities) {
    nodes.push({
      id: a.id,
      label: a.label,
      sublabel: a.sublabel,
      kind: 'activity',
      category: 'Activity',
      groupId: 'grp:ai',
      color: a.impact === 'critical' ? '#fb7185' : a.status === 'active' ? '#fbbf24' : '#34d399',
      iconUrl: appIconUrl('aura'),
      impact: a.impact,
      impactSummary: a.summary,
      status: a.status,
      needs: a.needs,
      pros: a.pros,
      cons: a.cons,
      createdAt: String(a.meta.createdAt ?? ''),
      meta: a.meta,
    });
    addLink(a.id, a.linkedSoftwareId, 'runtime', a.impact, 'runs in', a.reason);
  }

  // Prune links whose endpoints are missing (e.g. group 'ai' without software).
  const nodeIds = new Set(nodes.map((n) => n.id));
  const validLinks = links.filter((l) => nodeIds.has(l.source) && nodeIds.has(l.target));

  // Also ensure every activity with status failed/active raises its linked aura software's cons? handled via impact colors.

  const payload: SystemGraphPayload = {
    generatedAt: new Date().toISOString(),
    scanMs: Date.now() - started,
    system: {
      hostname,
      platform: os.platform(),
      distro: readDistro(),
      cpuCount,
      loadAvg,
      totalMemMb,
      usedMemMb,
      uptimeSec: Math.round(os.uptime()),
      processCount: procs.length,
      visibleProcessCount: selectedProcs.length,
    },
    groups,
    nodes,
    links: validLinks,
    stats: {
      software: softwareAggs.length,
      processes: selectedProcs.length,
      activities: activities.length,
      groups: groups.length,
      linksCritical: validLinks.filter((l) => l.impact === 'critical').length,
      linksWarn: validLinks.filter((l) => l.impact === 'warn').length,
      linksSafe: validLinks.filter((l) => l.impact === 'safe').length,
    },
  };

  cache = { at: started, userId, payload };
  return payload;
}

export function invalidateSystemGraphCache(): void {
  cache = null;
}

export { APP_DEFS };
