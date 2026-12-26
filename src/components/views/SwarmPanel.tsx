'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Layers,
  Loader2,
  Network,
  Play,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { authHeaders } from '@/lib/client-auth';
import MarkdownMessage from '@/components/MarkdownMessage';

type SwarmCategory = 'cyber' | 'aiml' | 'core';

interface SwarmAgent {
  id: string;
  name: string;
  role: string;
  category: SwarmCategory;
  group: string;
  accent: string;
  topology?: string;
  tools: string[];
}

interface SwarmGroup {
  id: string;
  label: string;
  category: SwarmCategory;
  accent: string;
  description: string;
  agentCount?: number;
}

interface SwarmToolRun {
  tool: string;
  source: 'arsenal' | 'aura' | 'inline' | 'unavailable';
  ok: boolean;
  badge?: string;
  ms: number;
  findings: string[];
  summary: string;
  error?: string;
}

interface SwarmTask {
  id: string;
  agentId: string;
  agentName: string;
  role: string;
  category: SwarmCategory;
  group: string;
  accent: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  durationMs: number;
  toolsUsed: SwarmToolRun[];
  findings: string[];
  summary: string;
  error?: string;
}

interface SwarmMission {
  id: string;
  goal: string;
  target: string;
  status: 'running' | 'completed' | 'failed';
  createdAt: string;
  finishedAt?: string;
  tasks: SwarmTask[];
  reportMd: string;
  totals: {
    agents: number;
    groups: number;
    completed: number;
    failed: number;
    realToolRuns: number;
    findings: number;
  };
}

interface MissionSummary {
  id: string;
  goal: string;
  target: string;
  status: string;
  createdAt: string;
  totals: SwarmMission['totals'];
}

interface CatalogResponse {
  missions: MissionSummary[];
  counts: {
    total: number;
    cyber: number;
    aiml: number;
    core: number;
    groups: number;
    toolsReferenced: number;
    arsenalTools: number;
  };
  groups: SwarmGroup[];
  agents: SwarmAgent[];
}

export default function SwarmPanel({ onRefreshStats }: { onRefreshStats?: () => void }) {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [missions, setMissions] = useState<MissionSummary[]>([]);
  const [mission, setMission] = useState<SwarmMission | null>(null);
  const [goal, setGoal] = useState('');
  const [target, setTarget] = useState('');
  const [category, setCategory] = useState<'all' | SwarmCategory>('all');
  const [group, setGroup] = useState('');
  const [maxAgents, setMaxAgents] = useState(6);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    const res = await fetch('/api/agents/swarm');
    if (!res.ok) return;
    const json = (await res.json()) as CatalogResponse;
    setCatalog(json);
    setMissions(json.missions || []);
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const visibleGroups = useMemo(() => {
    if (!catalog) return [];
    return category === 'all' ? catalog.groups : catalog.groups.filter((g) => g.category === category);
  }, [catalog, category]);

  const activeGroup = visibleGroups.some((g) => g.label === group) ? group : '';

  const selectedCount = useMemo(() => {
    if (!catalog) return 0;
    const matching = catalog.agents.filter((a) => {
      const categoryOk = category === 'all' || a.category === category;
      const groupOk = !activeGroup || a.group === activeGroup;
      return categoryOk && groupOk;
    });
    return Math.min(maxAgents, matching.length);
  }, [catalog, category, activeGroup, maxAgents]);

  const openMission = async (id: string) => {
    const res = await fetch(`/api/agents/swarm/${id}`);
    if (!res.ok) return;
    const json = (await res.json()) as { mission: SwarmMission };
    setMission(json.mission);
  };

  const runSwarm = async () => {
    if (!goal.trim() || running) return;
    setRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/agents/swarm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          goal: goal.trim(),
          target: target.trim() || undefined,
          category,
          group: activeGroup || undefined,
          maxAgents,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        mission?: SwarmMission;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.mission) {
        setError(
          res.status === 403
            ? 'Biometric gate: verify your voice or face first (Gesture Control / Voice & Vault) to run a swarm mission.'
            : json.error || `Swarm mission failed (HTTP ${res.status}).`
        );
        return;
      }
      setMission(json.mission);
      await loadCatalog();
      onRefreshStats?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Swarm mission request failed.');
    } finally {
      setRunning(false);
    }
  };

  const groupedTasks = useMemo(() => {
    if (!mission) return [];
    const map = new Map<string, SwarmTask[]>();
    for (const task of mission.tasks) {
      const list = map.get(task.group) ?? [];
      list.push(task);
      map.set(task.group, list);
    }
    return Array.from(map.entries());
  }, [mission]);

  return (
    <div className="space-y-6">
      {/* Mission composer */}
      <div className="glass-elevated rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Network className="h-4 w-4 text-cyan-400" />
              Grouped Agent Swarm Mission
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              50 specialist agents in 11 domain groups (30 cyber security, 17 AI/ML, 3 core) executing real local tools
              concurrently, then producing a grouped execution report.
            </p>
          </div>
          {catalog && (
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-medium text-cyan-300">
                {catalog.counts.cyber} cyber
              </span>
              <span className="rounded-full bg-violet-500/15 px-2 py-0.5 font-medium text-violet-300">
                {catalog.counts.aiml} AI/ML
              </span>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-300">
                {catalog.counts.core} core
              </span>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 font-medium text-slate-300">
                {catalog.counts.groups} groups
              </span>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 font-medium text-slate-300">
                {catalog.counts.arsenalTools} local tools
              </span>
            </div>
          )}
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as 'all' | SwarmCategory);
              setGroup('');
            }}
            className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
          >
            <option value="all">All categories</option>
            <option value="cyber">Cyber security (30)</option>
            <option value="aiml">AI/ML (17)</option>
            <option value="core">Core (3)</option>
          </select>
          <select
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
          >
            <option value="">All groups ({visibleGroups.length})</option>
            {visibleGroups.map((g) => (
              <option key={g.id} value={g.label}>
                {g.label} ({g.agentCount ?? 0})
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-300">
            <span className="whitespace-nowrap text-slate-400">Agents (max)</span>
            <input
              type="number"
              min={1}
              max={50}
              value={maxAgents}
              onChange={(e) => setMaxAgents(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
              className="w-full bg-transparent text-right text-xs text-white outline-none"
            />
          </label>
          <input
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="Optional target (domain, CVE, path)"
            className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runSwarm();
            }}
            placeholder="Mission goal — e.g. Review this repository for SQL injection and auth flaws, or estimate LoRA VRAM for a 7B fine-tune..."
            className="min-w-[240px] flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500"
          />
          <button
            onClick={() => void runSwarm()}
            disabled={running || !goal.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {running ? `Running ${selectedCount} agent(s)...` : `Run Swarm (${selectedCount})`}
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <p className="text-[11px] text-slate-500">
          Deterministic tool engine: no cloud LLM calls are required. Cyber findings are defensive/read-only; active
          network probes stay behind AURA ROE scopes and Tier-2 confirmation. Requires a server-verified voice/face session.
        </p>

        {missions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
            <span className="text-[11px] font-medium text-slate-400">Recent missions:</span>
            {missions.slice(0, 6).map((m) => (
              <button
                key={m.id}
                onClick={() => void openMission(m.id)}
                className={`rounded-lg border px-2.5 py-1 text-[10px] transition ${
                  mission?.id === m.id
                    ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-200'
                    : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                }`}
                title={m.goal}
              >
                {m.id} · {m.totals.completed}/{m.totals.agents} done
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Mission result */}
      {mission && (
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Sparkles className="h-4 w-4 text-cyan-400" />
                Swarm Report <span className="font-mono text-[11px] text-slate-400">{mission.id}</span>
              </h3>
              <p className="mt-0.5 break-words text-xs text-slate-300">{mission.goal}</p>
              {mission.target && (
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Target: <span className="font-mono text-slate-300">{mission.target}</span>
                </p>
              )}
            </div>
            <a
              href={`/api/agents/swarm/${mission.id}?format=md`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:border-cyan-500/50"
            >
              <Download className="h-3.5 w-3.5" />
              Download .md
            </a>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ['Groups', mission.totals.groups],
              ['Agents', mission.totals.agents],
              ['Completed', mission.totals.completed],
              ['Failed', mission.totals.failed],
              ['Real tool runs', mission.totals.realToolRuns],
              ['Findings', mission.totals.findings],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wide text-slate-500">{label}</p>
                <p className="text-base font-semibold text-white">{value}</p>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            {groupedTasks.map(([groupLabel, tasks]) => (
              <div key={groupLabel} className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
                <div className="mb-2 flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5 text-cyan-400" />
                  <p className="text-xs font-semibold text-white">{groupLabel}</p>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
                    {tasks.length} agent{tasks.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="grid gap-2 lg:grid-cols-2">
                  {tasks.map((task) => {
                    const ran = task.toolsUsed.filter((t) => t.ok);
                    return (
                      <div
                        key={task.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/60 p-3"
                        style={{ borderLeftColor: task.accent, borderLeftWidth: 2 }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-white">{task.agentName}</p>
                            <p className="truncate text-[11px] text-slate-400">{task.role}</p>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              task.status === 'completed'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {task.status === 'completed' ? (
                              <CheckCircle2 className="h-2.5 w-2.5" />
                            ) : (
                              <XCircle className="h-2.5 w-2.5" />
                            )}
                            {task.status}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{task.summary}</p>
                        {ran.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {ran.map((t, idx) => (
                              <span
                                key={`${t.tool}-${idx}`}
                                className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300"
                                title={t.summary}
                              >
                                {t.tool} · {t.source}
                              </span>
                            ))}
                          </div>
                        )}
                        {task.findings.length > 0 && (
                          <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-amber-200">
                            {task.findings.slice(0, 4).map((f, idx) => (
                              <li key={idx}>{f}</li>
                            ))}
                          </ul>
                        )}
                        {task.error && (
                          <p className="mt-1 text-[10px] text-slate-500">{task.error}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {mission.reportMd && (
            <details className="rounded-xl border border-slate-800 bg-slate-950/70 p-3" open>
              <summary className="cursor-pointer text-xs font-semibold text-slate-200">
                Grouped execution report (Markdown)
              </summary>
              <div className="mt-2 max-h-[420px] overflow-auto pr-1">
                <MarkdownMessage content={mission.reportMd} />
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
