'use client';

import { authHeaders } from '@/lib/client-auth';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  LayoutDashboard,
  Play,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Workflow as WorkflowIcon,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { ToolDescriptor } from '@/lib/types';
import type { CustomTool, CustomToolKind } from '@/lib/custom-tools';
import type { Workflow, WorkflowRun } from '@/lib/workflows';
import AuraOrb from '@/components/AuraOrb';
import TaskScanPanel, { type TaskStep } from '@/components/TaskScanPanel';

interface DashSnapshot {
  generatedAt: string;
  runtime: {
    model: string;
    provider: string;
    llmProvider: string;
    mode: string;
    health: { memoryUsageMb: number };
    scheduler: { running: boolean; lockHeld: boolean; tasksArmed: number };
    promptCache: Record<string, unknown>;
    audit: { totalEntries: number; chainValid: boolean };
  };
  counts: Record<string, number>;
  tools: ToolDescriptor[];
  customTools: CustomTool[];
  workflows: Workflow[];
  workflowRuns: WorkflowRun[];
  agents: Array<{ id: string; type: string; status: string; input: string; updatedAt: string }>;
  tasks: Array<{ id: string; title: string; kind: string; schedule: string; nextRunAt: string; enabled: boolean }>;
  notifications: Array<{ id: string; title: string; body: string; read: boolean; createdAt: string }>;
  receipts: Array<{ id: string; tool: string; tier: number; status: string; argsSummary: string; createdAt: string }>;
  securityEvents: Array<{ action: string; target: string; in_scope: number; reason?: string; badge: string; result_summary: string; created_at: string }>;
  recentToolCalls: Array<{ tool: string; tier: number; duration_ms: number; created_at: string }>;
  channels: { telegramConfigured: boolean; telegramChatConfigured: boolean };
}

type Tab = 'overview' | 'custom-tools' | 'workflows' | 'console' | 'activity';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'custom-tools', label: 'Custom Tools' },
  { id: 'workflows', label: 'Workflows' },
  { id: 'console', label: 'Tool Console' },
  { id: 'activity', label: 'Activity & Security' },
];

const CONFIG_PLACEHOLDERS: Record<CustomToolKind, string> = {
  template: '{\n  "expression": "upper(text)"\n}',
  http: '{\n  "url": "https://api.example.com/search?q={{query}}",\n  "method": "GET",\n  "headers": { "Authorization": "Bearer {{env:MY_API_KEY}}" },\n  "body": "{\\"q\\": \\"{{query}}\\"}"\n}',
  shell: '{\n  "command": "echo {{message}}"\n}',
};

const DEFAULT_STEPS_JSON = JSON.stringify(
  [
    { id: 'step1', type: 'tool', tool: 'get_time', args: {} },
    { id: 'step2', type: 'tool', tool: 'text_upper', args: { text: '{{input.text}}' } },
  ],
  null,
  2
);

const KPI = ({ label, value, sub }: { label: string; value: string | number; sub?: string }) => (
  <div className="glass-panel rounded-2xl p-4">
    <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
    <p className="mt-1 truncate text-lg font-semibold text-white" title={String(value)}>
      {value}
    </p>
    {sub && <p className="mt-0.5 truncate text-[11px] text-slate-400">{sub}</p>}
  </div>
);

export default function DashboardView({ onRefreshStats }: { onRefreshStats?: () => void }) {
  const [snapshot, setSnapshot] = useState<DashSnapshot | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  // Custom tool form
  const [ctId, setCtId] = useState<string | null>(null);
  const [ctName, setCtName] = useState('');
  const [ctCategory, setCtCategory] = useState('custom.user');
  const [ctDescription, setCtDescription] = useState('');
  const [ctKind, setCtKind] = useState<CustomToolKind>('template');
  const [ctTier, setCtTier] = useState(0);
  const [ctParams, setCtParams] = useState('{\n  "type": "object",\n  "properties": {\n    "text": { "type": "string" }\n  },\n  "required": ["text"]\n}');
  const [ctConfig, setCtConfig] = useState(CONFIG_PLACEHOLDERS.template);
  const [ctErrors, setCtErrors] = useState<string[]>([]);

  // Workflow form
  const [wfName, setWfName] = useState('');
  const [wfDescription, setWfDescription] = useState('');
  const [wfSchedule, setWfSchedule] = useState('');
  const [wfSteps, setWfSteps] = useState(DEFAULT_STEPS_JSON);
  const [wfNotify, setWfNotify] = useState(false);
  const [wfErrors, setWfErrors] = useState<string[]>([]);
  const [runInput, setRunInput] = useState('{}');
  const [lastRun, setLastRun] = useState<WorkflowRun | null>(null);

  // Console
  const [consoleTool, setConsoleTool] = useState('get_time');
  const [consoleArgs, setConsoleArgs] = useState('{}');
  const [consoleOut, setConsoleOut] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard');
      if (!res.ok) throw new Error(`Dashboard request failed (${res.status})`);
      const data = (await res.json()) as DashSnapshot;
      setSnapshot(data);
      setError('');
      if (data.tools.length > 0 && !data.tools.some((t) => t.name === consoleTool)) {
        setConsoleTool(data.tools[0].name);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    }
  }, [consoleTool]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 10000);
    return () => clearInterval(timer);
  }, [load]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const runAction = async (action: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { ok: boolean; snapshot?: DashSnapshot; error?: string; result?: { data?: { markdown?: string } } };
      if (json.snapshot) setSnapshot(json.snapshot);
      if (!json.ok) throw new Error(json.error || 'Action failed');
      if (action === 'run-brief' && json.result?.data?.markdown) {
        setConsoleOut(json.result.data.markdown);
        setTab('console');
      }
      flash(action === 'tick-scheduler' ? 'Scheduler tick complete.' : action === 'run-brief' ? 'Morning brief generated.' : 'Refreshed.');
      onRefreshStats?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const resetCustomToolForm = () => {
    setCtId(null);
    setCtName('');
    setCtCategory('custom.user');
    setCtDescription('');
    setCtKind('template');
    setCtTier(0);
    setCtParams('{\n  "type": "object",\n  "properties": {\n    "text": { "type": "string" }\n  },\n  "required": ["text"]\n}');
    setCtConfig(CONFIG_PLACEHOLDERS.template);
    setCtErrors([]);
  };

  const saveCustomTool = async () => {
    setCtErrors([]);
    let parameters: Record<string, unknown>;
    let config: Record<string, unknown>;
    try {
      parameters = JSON.parse(ctParams || '{}') as Record<string, unknown>;
    } catch {
      setCtErrors(['Parameters must be valid JSON.']);
      return;
    }
    try {
      config = JSON.parse(ctConfig || '{}') as Record<string, unknown>;
    } catch {
      setCtErrors(['Config must be valid JSON.']);
      return;
    }
    const payload: Record<string, unknown> = {
      name: ctName.trim(),
      category: ctCategory.trim() || 'custom.user',
      description: ctDescription.trim(),
      kind: ctKind,
      tier: ctKind === 'shell' ? 2 : ctKind === 'http' ? Math.max(1, ctTier) : ctTier,
      parameters,
      config,
    };
    if (ctId) payload.id = ctId;
    const res = await fetch('/api/tools/custom', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { ok: boolean; errors?: string[]; error?: string; tool?: CustomTool };
    if (!json.ok) {
      setCtErrors(json.errors || [json.error || 'Save failed.']);
      return;
    }
    flash(ctId ? `Updated custom tool "${json.tool?.name}".` : `Created custom tool "${json.tool?.name}".`);
    resetCustomToolForm();
    await load();
    onRefreshStats?.();
  };

  const editCustomTool = (t: CustomTool) => {
    setCtId(t.id);
    setCtName(t.name);
    setCtCategory(t.category);
    setCtDescription(t.description);
    setCtKind(t.kind);
    setCtTier(t.tier);
    setCtParams(JSON.stringify(t.parameters, null, 2));
    setCtConfig(JSON.stringify(t.config, null, 2));
    setCtErrors([]);
  };

  const deleteCustomTool = async (id: string) => {
    await fetch(`/api/tools/custom?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    await load();
    onRefreshStats?.();
  };

  const toggleCustomTool = async (t: CustomTool) => {
    await fetch('/api/tools/custom', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: t.id, enabled: !t.enabled }),
    });
    await load();
    onRefreshStats?.();
  };

  const testCustomTool = async (t: CustomTool) => {
    setConsoleTool(t.name);
    const props = (t.parameters.properties ?? {}) as Record<string, unknown>;
    const sample: Record<string, unknown> = {};
    for (const key of Object.keys(props)) {
      if (key.includes('text') || key.includes('pattern') || key.includes('path') || key.includes('json')) sample[key] = 'hello aura';
    }
    setConsoleArgs(JSON.stringify(sample, null, 2));
    setTab('console');
  };

  const saveWorkflow = async () => {
    setWfErrors([]);
    let steps: unknown;
    try {
      steps = JSON.parse(wfSteps);
    } catch {
      setWfErrors(['Steps must be valid JSON.']);
      return;
    }
    const res = await fetch('/api/workflows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: wfName.trim(),
        description: wfDescription.trim(),
        schedule: wfSchedule.trim(),
        steps,
        notifyOnComplete: wfNotify,
      }),
    });
    const json = (await res.json()) as { ok: boolean; errors?: string[]; workflow?: Workflow };
    if (!json.ok) {
      setWfErrors(json.errors || ['Save failed.']);
      return;
    }
    flash(`Created workflow "${json.workflow?.name}".`);
    setWfName('');
    setWfDescription('');
    setWfSchedule('');
    setWfSteps(DEFAULT_STEPS_JSON);
    setWfNotify(false);
    await load();
  };

  const deleteWorkflow = async (id: string) => {
    await fetch(`/api/workflows?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    await load();
  };

  const runWorkflow = async (wf: Workflow) => {
    setWfErrors([]);
    let input: Record<string, unknown> = {};
    try {
      input = JSON.parse(runInput || '{}') as Record<string, unknown>;
    } catch {
      setWfErrors(['Workflow input must be valid JSON.']);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/workflows/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: wf.id, input }),
      });
      const json = (await res.json()) as { ok: boolean; run?: WorkflowRun; error?: string };
      if (json.run) setLastRun(json.run);
      if (!json.ok) flash(json.error || json.run?.output || `Workflow "${wf.name}" failed.`);
      else flash(`Workflow "${wf.name}" completed in ${json.run?.durationMs}ms.`);
      await load();
      onRefreshStats?.();
    } finally {
      setBusy(false);
    }
  };

  const executeConsole = async () => {
    setConsoleOut('');
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(consoleArgs || '{}') as Record<string, unknown>;
    } catch {
      setConsoleOut('Invalid JSON arguments.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/tools/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ tool: consoleTool, args }),
      });
      const json = await res.json();
      setConsoleOut(JSON.stringify(json, null, 2));
      await load();
    } catch (err) {
      setConsoleOut(err instanceof Error ? err.message : 'Execution failed.');
    } finally {
      setBusy(false);
    }
  };

  const c = snapshot?.counts ?? {};
  const customToolNames = useMemo(() => new Set((snapshot?.customTools ?? []).map((t) => t.name)), [snapshot]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/20 text-indigo-300">
            <LayoutDashboard className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Operations Dashboard</h2>
            <p className="text-xs text-slate-400">
              Custom tools, workflows, channels, and runtime control in one place.
              {snapshot ? ` Updated ${new Date(snapshot.generatedAt).toLocaleTimeString()}.` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void runAction('run-brief')}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" /> Run Morning Brief
          </button>
          <button
            onClick={() => void runAction('tick-scheduler')}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:border-indigo-500/50 disabled:opacity-50"
          >
            <Clock className="h-3.5 w-3.5" /> Tick Scheduler
          </button>
          <button
            onClick={() => void load()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:border-indigo-500/50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Neural core strip */}
      <div className="glass-elevated grid gap-4 rounded-2xl p-4 md:grid-cols-[160px_minmax(0,1fr)] md:items-start">
        <div className="relative self-start overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70">
          <div className="aura-grid absolute inset-0 opacity-60" aria-hidden />
          <AuraOrb
            state={snapshot?.runtime.scheduler.running ? 'scanning' : 'idle'}
            label={snapshot?.runtime.scheduler.running ? 'SCHEDULER LIVE' : 'STANDBY'}
            showHud={false}
            size={150}
          />
        </div>
        <TaskScanPanel
          state={snapshot?.runtime.scheduler.running ? 'scanning' : 'idle'}
          title="Operations Constellation"
          subtitle="Recent tool executions and workflow state"
          steps={(
            [
              {
                id: 'scheduler',
                label: 'Scheduler',
                detail: snapshot
                  ? `${snapshot.runtime.scheduler.tasksArmed} task(s) armed · lock ${snapshot.runtime.scheduler.lockHeld ? 'held' : 'free'}`
                  : 'loading runtime…',
                status: snapshot ? (snapshot.runtime.scheduler.running ? 'done' : 'pending') : 'active',
              },
              ...(snapshot?.recentToolCalls ?? []).slice(0, 4).map((t, i) => ({
                id: `recent-${t.tool}-${i}`,
                label: t.tool,
                detail: `Tier ${t.tier} · ${t.duration_ms} ms · ${new Date(t.created_at).toLocaleTimeString()}`,
                status: 'done' as const,
              })),
            ] satisfies TaskStep[]
          )}
        />
      </div>

      {(error || notice) && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            error
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {error || notice}
        </div>
      )}

      {/* KPI cards */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KPI label="Active Model" value={snapshot?.runtime.model ?? '...'} sub={`${snapshot?.runtime.mode ?? ''} mode · ${snapshot?.runtime.llmProvider ?? ''}`} />
        <KPI
          label="Tools"
          value={c.tools ?? 0}
          sub={`${c.builtinTools ?? 0} built-in · ${c.customTools ?? 0} custom enabled`}
        />
        <KPI label="Workflows" value={c.workflows ?? 0} sub={`${c.workflowRuns ?? 0} total runs`} />
        <KPI label="Live Tasks" value={c.activeTasks ?? 0} sub={`${c.liveTasks ?? 0} total · ${c.agentJobs ?? 0} agent jobs`} />
        <KPI label="Memory & KB" value={`${c.memories ?? 0} / ${c.kbDocs ?? 0}`} sub="memory nodes / KB documents" />
        <KPI label="Notifications" value={c.unreadNotifications ?? 0} sub={`${c.notifications ?? 0} stored`} />
        <KPI
          label="Audit Chain"
          value={snapshot?.runtime.audit.chainValid ? 'Valid' : '...'}
          sub={`${snapshot?.runtime.audit.totalEntries ?? 0} entries · ${c.securityEvents ?? 0} security events`}
        />
        <KPI
          label="Channels"
          value={snapshot?.channels.telegramConfigured ? 'Telegram ✓' : 'Telegram off'}
          sub={snapshot?.channels.telegramConfigured ? (snapshot.channels.telegramChatConfigured ? 'chat configured' : 'set TELEGRAM_CHAT_ID') : 'set TELEGRAM_BOT_TOKEN'}
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
              tab === t.id
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === 'overview' && snapshot && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="glass-panel space-y-3 rounded-2xl p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-indigo-400" /> Runtime
            </h3>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <dt className="text-slate-400">Model gateway</dt>
              <dd className="truncate text-slate-200">{snapshot.runtime.model}</dd>
              <dt className="text-slate-400">Scheduler</dt>
              <dd className="text-slate-200">{snapshot.runtime.scheduler.running ? 'Running' : 'Stopped'} · {snapshot.runtime.scheduler.tasksArmed} armed</dd>
              <dt className="text-slate-400">Heap usage</dt>
              <dd className="text-slate-200">{snapshot.runtime.health.memoryUsageMb} MB</dd>
              <dt className="text-slate-400">Prompt cache</dt>
              <dd className="truncate text-slate-200">{JSON.stringify(snapshot.runtime.promptCache).slice(0, 80)}</dd>
              <dt className="text-slate-400">Telegram channel</dt>
              <dd className="text-slate-200">{snapshot.runtime ? (snapshot.channels.telegramConfigured ? 'configured' : 'not configured') : ''}</dd>
            </dl>
          </div>

          <div className="glass-panel space-y-3 rounded-2xl p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Clock className="h-4 w-4 text-cyan-400" /> Upcoming Tasks & Agents
            </h3>
            <div className="max-h-64 space-y-2 overflow-auto pr-1">
              {snapshot.tasks.length === 0 && snapshot.agents.length === 0 ? (
                <p className="text-xs text-slate-500">No live tasks or agent jobs yet.</p>
              ) : (
                <>
                  {snapshot.tasks.map((t) => (
                    <div key={t.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-200">{t.title}</span>
                        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">{t.kind}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {t.schedule} · next {new Date(t.nextRunAt).toLocaleString()} · {t.enabled ? 'active' : 'done'}
                      </p>
                    </div>
                  ))}
                  {snapshot.agents.map((a) => (
                    <div key={a.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-200">{a.type}</span>
                        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">{a.status}</span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-400">{a.input}</p>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>

          <div className="glass-panel space-y-3 rounded-2xl p-5 lg:col-span-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Wrench className="h-4 w-4 text-indigo-400" /> Registered Tools ({snapshot.tools.length})
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {snapshot.tools.map((t) => (
                <span
                  key={t.name}
                  title={`${t.description} (T${t.tier})`}
                  className={`rounded-lg border px-2 py-1 text-[11px] ${
                    customToolNames.has(t.name)
                      ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-200'
                      : 'border-slate-800 bg-slate-900/60 text-slate-300'
                  }`}
                >
                  {t.name} <span className="text-slate-500">T{t.tier}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Custom tools */}
      {tab === 'custom-tools' && (
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="glass-panel space-y-3 rounded-2xl p-5 lg:col-span-3">
            <h3 className="text-sm font-semibold text-white">Custom Tools ({snapshot?.customTools.length ?? 0})</h3>
            <p className="text-xs text-slate-400">
              Template tools run a safe allowlisted expression. HTTP tools call a webhook with <code>{'{{arg}}'}</code> placeholders
              (URL values are encoded; use <code>{'{{env:VAR}}'}</code> in headers for secrets). Shell tools run in the workspace with T2.
            </p>
            <div className="max-h-[520px] space-y-2 overflow-auto pr-1">
              {(snapshot?.customTools ?? []).map((t) => (
                <div key={t.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-white">{t.name}</span>
                      <span className="ml-2 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                        {t.kind} · T{t.tier} · {t.category}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => void toggleCustomTool(t)} title={t.enabled ? 'Disable' : 'Enable'} className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:border-indigo-500/50">
                        <Power className={`h-3.5 w-3.5 ${t.enabled ? 'text-emerald-400' : 'text-slate-500'}`} />
                      </button>
                      <button onClick={() => testCustomTool(t)} title="Test in console" className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:border-indigo-500/50">
                        <Play className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => editCustomTool(t)} title="Edit" className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:border-indigo-500/50">
                        Edit
                      </button>
                      <button onClick={() => void deleteCustomTool(t.id)} title="Delete" className="rounded-lg border border-slate-700 p-1.5 text-rose-300 hover:border-rose-500/50">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{t.description}</p>
                  <pre className="mt-1.5 max-h-24 overflow-auto rounded-lg bg-slate-950 p-2 font-mono text-[10px] text-slate-400">
                    {JSON.stringify(t.config)}
                  </pre>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-elevated h-fit space-y-3 rounded-2xl p-5 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">{ctId ? 'Edit Custom Tool' : 'New Custom Tool'}</h3>
              {ctId && (
                <button onClick={resetCustomToolForm} className="text-[11px] text-indigo-300 hover:text-indigo-200">
                  Cancel edit
                </button>
              )}
            </div>
            <div className="space-y-2 text-xs">
              <input value={ctName} onChange={(e) => setCtName(e.target.value)} placeholder="tool_name (snake_case)" className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-200" />
              <input value={ctCategory} onChange={(e) => setCtCategory(e.target.value)} placeholder="custom.user" className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-200" />
              <textarea value={ctDescription} onChange={(e) => setCtDescription(e.target.value)} placeholder="What does this tool do?" rows={2} className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-200" />
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-slate-400">
                  Kind
                  <select
                    value={ctKind}
                    onChange={(e) => {
                      const kind = e.target.value as CustomToolKind;
                      setCtKind(kind);
                      setCtConfig(CONFIG_PLACEHOLDERS[kind]);
                      setCtTier(kind === 'shell' ? 2 : kind === 'http' ? 1 : 0);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-200"
                  >
                    <option value="template">Template expression</option>
                    <option value="http">HTTP webhook</option>
                    <option value="shell">Shell command (T2)</option>
                  </select>
                </label>
                <label className="block text-slate-400">
                  Tier
                  <select value={ctTier} onChange={(e) => setCtTier(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-200">
                    <option value={0}>T0 silent</option>
                    <option value={1}>T1 confirm once</option>
                    <option value={2}>T2 confirm always</option>
                  </select>
                </label>
              </div>
              <label className="block text-slate-400">
                Parameters (JSON Schema)
                <textarea value={ctParams} onChange={(e) => setCtParams(e.target.value)} rows={6} className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-200" />
              </label>
              <label className="block text-slate-400">
                Config (JSON)
                <textarea value={ctConfig} onChange={(e) => setCtConfig(e.target.value)} rows={7} className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-200" />
              </label>
              <p className="text-[10px] leading-relaxed text-slate-500">
                Template functions: upper, lower, reverse, len, trim, split, join, replace, contains, regex_extract, regex_replace, regex_match,
                json_encode, json_decode, json_get, b64encode, b64decode, hash, sha256, md5, now, date_info, date_part, unit_convert, round, min, max, sorted.
              </p>
              {ctErrors.length > 0 && (
                <ul className="space-y-0.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-300">
                  {ctErrors.map((e) => (
                    <li key={e}>• {e}</li>
                  ))}
                </ul>
              )}
              <button onClick={() => void saveCustomTool()} className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500">
                {ctId ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {ctId ? 'Save Changes' : 'Create Tool'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Workflows */}
      {tab === 'workflows' && (
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="glass-panel space-y-3 rounded-2xl p-5 lg:col-span-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <WorkflowIcon className="h-4 w-4 text-indigo-400" /> Workflows ({snapshot?.workflows.length ?? 0})
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-[11px] text-slate-400">
                Run input (JSON, shared)
                <input value={runInput} onChange={(e) => setRunInput(e.target.value)} placeholder='{"query":"AI news"}' className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 font-mono text-[11px] text-slate-200" />
              </label>
              <div className="flex items-end text-[11px] text-slate-500">
                Placeholders: <code className="mx-1">{'{{input.field}}'}</code>, <code className="mx-1">{'{{steps.id.data.field}}'}</code>
              </div>
            </div>
            <div className="space-y-2">
              {(snapshot?.workflows ?? []).map((wf) => (
                <div key={wf.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-white">{wf.name}</span>
                      <span className="ml-2 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                        {wf.steps.length} steps · {wf.schedule || 'manual'}
                        {wf.enabled ? '' : ' · disabled'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => void runWorkflow(wf)}
                        disabled={busy}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                      >
                        <Play className="h-3 w-3" /> Run
                      </button>
                      <button onClick={() => void deleteWorkflow(wf.id)} className="rounded-lg border border-slate-700 p-1.5 text-rose-300 hover:border-rose-500/50">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {wf.description && <p className="mt-1 text-xs text-slate-400">{wf.description}</p>}
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {wf.steps.map((s) => (
                      <span key={s.id} className="rounded-md border border-slate-800 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-400">
                        {s.id}: {s.type === 'tool' ? s.tool : 'agent'}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {lastRun && (
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">
                    Last run: {lastRun.workflowName}
                  </span>
                  <span className={lastRun.status === 'completed' ? 'text-emerald-400' : 'text-rose-400'}>
                    {lastRun.status} · {lastRun.durationMs}ms
                  </span>
                </div>
                <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-slate-300">{lastRun.output}</pre>
              </div>
            )}
          </div>

          <div className="space-y-4 lg:col-span-2">
            <div className="glass-elevated space-y-2.5 rounded-2xl p-5 text-xs">
              <h3 className="text-sm font-semibold text-white">New Workflow</h3>
              <input value={wfName} onChange={(e) => setWfName(e.target.value)} placeholder="workflow-name" className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-200" />
              <input value={wfDescription} onChange={(e) => setWfDescription(e.target.value)} placeholder="Description" className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-200" />
              <input value={wfSchedule} onChange={(e) => setWfSchedule(e.target.value)} placeholder="Schedule: empty, every:1h, or ISO time" className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-200" />
              <label className="block text-slate-400">
                Steps (JSON array)
                <textarea value={wfSteps} onChange={(e) => setWfSteps(e.target.value)} rows={12} className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-200" />
              </label>
              <label className="flex items-center gap-2 text-slate-300">
                <input type="checkbox" checked={wfNotify} onChange={(e) => setWfNotify(e.target.checked)} /> Notify when complete
              </label>
              {wfErrors.length > 0 && (
                <ul className="space-y-0.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-300">
                  {wfErrors.map((e) => (
                    <li key={e}>• {e}</li>
                  ))}
                </ul>
              )}
              <button onClick={() => void saveWorkflow()} className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500">
                <Plus className="h-3.5 w-3.5" /> Create Workflow
              </button>
            </div>

            <div className="glass-panel space-y-2 rounded-2xl p-5">
              <h3 className="text-sm font-semibold text-white">Recent Runs</h3>
              <div className="max-h-64 space-y-1.5 overflow-auto pr-1">
                {(snapshot?.workflowRuns ?? []).length === 0 && <p className="text-xs text-slate-500">No runs yet.</p>}
                {(snapshot?.workflowRuns ?? []).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setLastRun(r)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-1.5 text-left text-[11px] hover:border-indigo-500/40"
                  >
                    <span className="truncate text-slate-200">{r.workflowName}</span>
                    <span className={r.status === 'completed' ? 'text-emerald-400' : 'text-rose-400'}>
                      {r.status} · {r.durationMs}ms
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tool console */}
      {tab === 'console' && (
        <div className="glass-panel space-y-3 rounded-2xl p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Terminal className="h-4 w-4 text-emerald-400" /> Tool Console
          </h3>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-2">
              <label className="block text-[11px] text-slate-400">Tool</label>
              <select
                value={consoleTool}
                onChange={(e) => setConsoleTool(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200"
              >
                {(snapshot?.tools ?? []).map((t) => (
                  <option key={t.name} value={t.name}>
                    {customToolNames.has(t.name) ? '★ ' : ''}{t.name} (T{t.tier})
                  </option>
                ))}
              </select>
              <button
                onClick={() => void executeConsole()}
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" /> Execute
              </button>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] text-slate-400">Arguments (JSON)</label>
              <textarea
                value={consoleArgs}
                onChange={(e) => setConsoleArgs(e.target.value)}
                rows={6}
                className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-200"
              />
            </div>
          </div>
          {consoleOut && (
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
              {consoleOut}
            </pre>
          )}
        </div>
      )}

      {/* Activity & security */}
      {tab === 'activity' && snapshot && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="glass-panel space-y-2 rounded-2xl p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Wrench className="h-4 w-4 text-indigo-400" /> Recent Tool Calls
            </h3>
            <div className="max-h-72 space-y-1.5 overflow-auto pr-1">
              {snapshot.recentToolCalls.length === 0 && <p className="text-xs text-slate-500">No tool calls yet.</p>}
              {snapshot.recentToolCalls.map((t, i) => (
                <div key={`${t.created_at}-${i}`} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-1.5 text-[11px]">
                  <span className="text-slate-200">
                    {t.tool} <span className="text-slate-500">T{t.tier}</span>
                  </span>
                  <span className="text-slate-400">
                    {t.duration_ms}ms · {new Date(t.created_at).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-panel space-y-2 rounded-2xl p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-amber-400" /> Security Audit Events
            </h3>
            <div className="max-h-72 space-y-1.5 overflow-auto pr-1">
              {snapshot.securityEvents.length === 0 && <p className="text-xs text-slate-500">No security events logged.</p>}
              {snapshot.securityEvents.map((e, i) => (
                <div key={`${e.created_at}-${i}`} className="rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-200">{e.action}</span>
                    <span className={e.in_scope ? 'text-emerald-400' : 'text-rose-400'}>
                      {e.in_scope ? 'IN SCOPE' : 'OUT OF SCOPE'} · {e.badge}
                    </span>
                  </div>
                  <p className="truncate text-slate-500">
                    {e.target} — {e.result_summary}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-panel space-y-2 rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-white">Action Receipts</h3>
            <div className="max-h-56 space-y-1.5 overflow-auto pr-1">
              {snapshot.receipts.length === 0 && <p className="text-xs text-slate-500">No action receipts.</p>}
              {snapshot.receipts.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-1.5 text-[11px]">
                  <span className="truncate text-slate-200">
                    {r.tool} <span className="text-slate-500">T{r.tier}</span> — {r.argsSummary}
                  </span>
                  <span className="shrink-0 text-slate-400">{r.status}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-panel space-y-2 rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-white">Notifications</h3>
            <div className="max-h-56 space-y-1.5 overflow-auto pr-1">
              {snapshot.notifications.length === 0 && <p className="text-xs text-slate-500">No notifications.</p>}
              {snapshot.notifications.map((n) => (
                <div key={n.id} className="rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-200">{n.title}</span>
                    {n.read ? (
                      <CheckCircle2 className="h-3 w-3 text-slate-500" />
                    ) : (
                      <XCircle className="h-3 w-3 text-indigo-400" />
                    )}
                  </div>
                  <p className="truncate text-slate-500">{n.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
