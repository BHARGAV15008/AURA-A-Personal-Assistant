'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FlaskConical,
  GitCompare,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { authHeaders } from '@/lib/client-auth';
import type {
  EvalCaseInput,
  EvalComparison,
  EvalMatchMode,
  EvalRun,
  EvalRunSummary,
  EvalSuite,
  ModelTargetOption,
} from '@/lib/types';

interface DraftCase {
  key: string;
  /** Stable eval-case id so comparisons across runs survive suite edits. */
  id?: string;
  input: string;
  expected: string;
  match: EvalMatchMode;
  caseSensitive: boolean;
  mustNotContain: string;
  maxTokens: string;
}

interface DraftSuite {
  name: string;
  description: string;
  systemPrompt: string;
  cases: DraftCase[];
}

interface TargetRow {
  key: string;
  provider: string;
  model: string;
  maxTokens: string;
  temperature: string;
  include: boolean;
}

let keyCounter = 0;
function nextKey(prefix: string): string {
  keyCounter += 1;
  return `${prefix}-${Date.now()}-${keyCounter}`;
}

function emptyCase(): DraftCase {
  return {
    key: nextKey('case'),
    input: '',
    expected: '',
    match: 'contains',
    caseSensitive: false,
    mustNotContain: '',
    maxTokens: '',
  };
}

function emptyDraft(): DraftSuite {
  return { name: '', description: '', systemPrompt: '', cases: [emptyCase()] };
}

function suiteToDraft(suite: EvalSuite): DraftSuite {
  return {
    name: suite.name,
    description: suite.description,
    systemPrompt: suite.systemPrompt,
    cases:
      suite.cases.length > 0
        ? suite.cases.map((c) => ({
            key: nextKey('case'),
            id: c.id,
            input: c.input,
            expected: c.expected ?? '',
            match: c.match,
            caseSensitive: Boolean(c.caseSensitive),
            mustNotContain: (c.mustNotContain ?? []).join(', '),
            maxTokens: c.maxTokens ? String(c.maxTokens) : '',
          }))
        : [emptyCase()],
  };
}

function fmtUsd(n: number): string {
  if (!Number.isFinite(n) || n === 0) return '$0';
  if (Math.abs(n) < 0.01) return `$${n.toFixed(6)}`;
  return `$${n.toFixed(4)}`;
}

function fmtSignedUsd(n: number): string {
  return `${n >= 0 ? '+' : '-'}${fmtUsd(Math.abs(n))}`;
}

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function fmtTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function statusBadge(status: string): string {
  if (status === 'completed') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  if (status === 'budget_exceeded') return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
}

function comparisonBadge(status: EvalComparison['cases'][number]['status']): string {
  switch (status) {
    case 'improved':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'regressed':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    case 'added':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
    case 'removed':
      return 'bg-slate-700/40 text-slate-300 border-slate-600';
    default:
      return 'bg-slate-800 text-slate-400 border-slate-700';
  }
}

export default function ModelLabView({ onOpenView }: { onOpenView?: (view: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [suites, setSuites] = useState<EvalSuite[]>([]);
  const [runs, setRuns] = useState<EvalRunSummary[]>([]);
  const [targets, setTargets] = useState<ModelTargetOption[]>([]);
  const [activeSuiteId, setActiveSuiteId] = useState<string | null>(null);
  const activeSuiteIdRef = useRef<string | null>(null);
  const setActiveSuite = useCallback((id: string | null) => {
    activeSuiteIdRef.current = id;
    setActiveSuiteId(id);
  }, []);
  const [draft, setDraft] = useState<DraftSuite>(emptyDraft());
  const [saving, setSaving] = useState(false);
  const [editorMsg, setEditorMsg] = useState<string | null>(null);

  const [targetRows, setTargetRows] = useState<TargetRow[]>([]);
  const [budget, setBudget] = useState('0.5');
  const [running, setRunning] = useState(false);
  const [runMsg, setRunMsg] = useState<{ kind: 'error' | 'info'; text: string; authRequired?: boolean } | null>(null);

  const [activeRun, setActiveRun] = useState<EvalRun | null>(null);
  const [loadingRunId, setLoadingRunId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<{ baseline: string; candidate: string }>({
    baseline: '',
    candidate: '',
  });
  const [comparison, setComparison] = useState<EvalComparison | null>(null);
  const [comparing, setComparing] = useState(false);
  const [compareMsg, setCompareMsg] = useState<string | null>(null);

  const initializedTargets = useRef(false);

  const applyOverview = useCallback(
    (json: {
      suites?: EvalSuite[];
      runs?: EvalRunSummary[];
      targets?: ModelTargetOption[];
      defaults?: { budgetUsd?: number };
    }) => {
      const nextSuites = json.suites ?? [];
      const nextRuns = json.runs ?? [];
      const nextTargets = json.targets ?? [];
      setSuites(nextSuites);
      setRuns(nextRuns);
      setTargets(nextTargets);
      if (json.defaults?.budgetUsd && !initializedTargets.current) {
        setBudget(String(json.defaults.budgetUsd));
      }
      if (!initializedTargets.current) {
        initializedTargets.current = true;
        setTargetRows(
          nextTargets.map((t) => ({
            key: nextKey('target'),
            provider: t.provider,
            model: t.model,
            maxTokens: '',
            temperature: '',
            include: true,
          }))
        );
      }
      return { nextSuites, nextRuns };
    },
    []
  );

  const loadOverview = useCallback(
    async (selectId?: string | null) => {
      const res = await fetch('/api/model-lab');
      if (!res.ok) throw new Error(`Failed to load Model Lab (HTTP ${res.status}).`);
      const json = (await res.json()) as Parameters<typeof applyOverview>[0];
      const { nextSuites } = applyOverview(json);
      const wanted = selectId !== undefined ? selectId : activeSuiteIdRef.current;
      const found = nextSuites.find((s) => s.id === wanted) ?? nextSuites[0] ?? null;
      setActiveSuite(found?.id ?? null);
      setDraft(found ? suiteToDraft(found) : emptyDraft());
    },
    [applyOverview, setActiveSuite]
  );

  useEffect(() => {
    void (async () => {
      try {
        await loadOverview();
      } catch (err) {
        setRunMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to load Model Lab.' });
      } finally {
        setLoading(false);
      }
    })();
  }, [loadOverview]);

  const selectSuite = (suite: EvalSuite) => {
    setActiveSuite(suite.id);
    setDraft(suiteToDraft(suite));
    setEditorMsg(null);
  };

  const newSuite = () => {
    setActiveSuite(null);
    setDraft(emptyDraft());
    setEditorMsg(null);
  };

  const refreshOverview = () => {
    setRunMsg(null);
    void loadOverview(activeSuiteIdRef.current).catch((err) => {
      setRunMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to refresh Model Lab.' });
    });
  };

  const updateCase = (key: string, patch: Partial<DraftCase>) => {
    setDraft((d) => ({ ...d, cases: d.cases.map((c) => (c.key === key ? { ...c, ...patch } : c)) }));
  };

  const saveSuite = async () => {
    setEditorMsg(null);
    if (!draft.name.trim()) {
      setEditorMsg('Suite name is required.');
      return;
    }
    if (draft.cases.length === 0) {
      setEditorMsg('Add at least one eval case.');
      return;
    }
    const cases: EvalCaseInput[] = draft.cases.map((c) => {
      const forbidden = c.mustNotContain
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const maxTokens = c.maxTokens.trim() ? Number(c.maxTokens) : undefined;
      return {
        ...(c.id ? { id: c.id } : {}),
        input: c.input,
        match: c.match,
        ...(c.match !== 'none' ? { expected: c.expected } : {}),
        ...(c.caseSensitive ? { caseSensitive: true } : {}),
        ...(forbidden.length ? { mustNotContain: forbidden } : {}),
        ...(maxTokens && Number.isFinite(maxTokens) ? { maxTokens } : {}),
      };
    });
    const payload = {
      ...(activeSuiteId ? { id: activeSuiteId } : {}),
      name: draft.name,
      description: draft.description,
      systemPrompt: draft.systemPrompt,
      cases,
    };
    setSaving(true);
    try {
      const res = await fetch('/api/model-lab/suites', {
        method: activeSuiteId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok?: boolean; suite?: EvalSuite; error?: string };
      if (!res.ok || !json.suite) {
        setEditorMsg(json.error || `Failed to save suite (HTTP ${res.status}).`);
        return;
      }
      await loadOverview(json.suite.id);
      setEditorMsg(activeSuiteId ? 'Suite updated.' : 'Suite created.');
    } catch (err) {
      setEditorMsg(err instanceof Error ? err.message : 'Failed to save suite.');
    } finally {
      setSaving(false);
    }
  };

  const deleteSuite = async (suite: EvalSuite) => {
    if (!window.confirm(`Delete suite "${suite.name}" and all of its eval runs?`)) return;
    const res = await fetch(`/api/model-lab/suites?id=${encodeURIComponent(suite.id)}`, { method: 'DELETE' });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      setEditorMsg(json.error || 'Failed to delete suite.');
      return;
    }
    await loadOverview(null);
    setEditorMsg(`Deleted "${suite.name}".`);
  };

  const addTargetRow = () => {
    const first = targets[0];
    if (!first) return;
    setTargetRows((rows) => [
      ...rows,
      {
        key: nextKey('target'),
        provider: first.provider,
        model: first.model,
        maxTokens: '',
        temperature: '',
        include: true,
      },
    ]);
  };

  const updateTargetRow = (key: string, patch: Partial<TargetRow>) => {
    setTargetRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const runEvaluation = async () => {
    setRunMsg(null);
    if (!activeSuiteId) {
      setRunMsg({ kind: 'error', text: 'Save a suite before running an evaluation.' });
      return;
    }
    const selected = targetRows.filter((r) => r.include && r.provider.trim() && r.model.trim());
    if (selected.length === 0) {
      setRunMsg({ kind: 'error', text: 'Select at least one model target (provider + model).' });
      return;
    }
    const budgetNum = Number(budget);
    if (!Number.isFinite(budgetNum) || budgetNum <= 0) {
      setRunMsg({ kind: 'error', text: 'Budget cap must be a positive USD amount.' });
      return;
    }
    const requestTargets = selected.map((r) => {
      const maxTokens = r.maxTokens.trim() ? Number(r.maxTokens) : undefined;
      const temperature = r.temperature.trim() ? Number(r.temperature) : undefined;
      return {
        provider: r.provider.trim(),
        model: r.model.trim(),
        ...(maxTokens && Number.isFinite(maxTokens) ? { maxTokens } : {}),
        ...(temperature !== undefined && Number.isFinite(temperature) ? { temperature } : {}),
      };
    });

    setRunning(true);
    try {
      const res = await fetch('/api/model-lab/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ suiteId: activeSuiteId, targets: requestTargets, budgetUsd: budgetNum }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        run?: EvalRun;
        error?: string;
        authRequired?: boolean;
      };
      if (res.status === 403 || json.authRequired) {
        setRunMsg({
          kind: 'error',
          authRequired: true,
          text:
            json.error ||
            'Biometric verification required before running Model Lab evaluations. Verify voice or face first.',
        });
        return;
      }
      if (!res.ok || !json.run) {
        setRunMsg({ kind: 'error', text: json.error || `Evaluation failed (HTTP ${res.status}).` });
        return;
      }
      const run = json.run;
      setActiveRun(run);
      setComparison(null);
      setCompareIds((prev) => ({
        baseline: prev.baseline && prev.baseline !== run.id ? prev.baseline : '',
        candidate: run.id,
      }));
      setRunMsg({
        kind: 'info',
        text: `Run finished: ${run.passedCalls}/${run.totalCalls} passed · ${fmtUsd(run.estimatedCostUsd)} estimated.`,
      });
      await loadOverview(activeSuiteId);
    } catch (err) {
      setRunMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Evaluation failed.' });
    } finally {
      setRunning(false);
    }
  };

  const openRun = async (runId: string) => {
    setLoadingRunId(runId);
    setComparison(null);
    setCompareMsg(null);
    try {
      const res = await fetch(`/api/model-lab/runs?id=${encodeURIComponent(runId)}`);
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; run?: EvalRun; error?: string };
      if (!res.ok || !json.run) {
        setRunMsg({ kind: 'error', text: json.error || 'Failed to load eval run.' });
        return;
      }
      setActiveRun(json.run);
      setCompareIds((prev) => ({
        baseline:
          prev.baseline && prev.baseline !== runId
            ? prev.baseline
            : runs.find((r) => r.id !== runId)?.id ?? '',
        candidate: runId,
      }));
    } finally {
      setLoadingRunId(null);
    }
  };

  const runComparison = async () => {
    setCompareMsg(null);
    if (!compareIds.baseline || !compareIds.candidate) {
      setCompareMsg('Pick a baseline run and a candidate run.');
      return;
    }
    if (compareIds.baseline === compareIds.candidate) {
      setCompareMsg('Pick two different runs to compare.');
      return;
    }
    setComparing(true);
    try {
      const res = await fetch(
        `/api/model-lab/runs?id=${encodeURIComponent(compareIds.candidate)}&compare=${encodeURIComponent(compareIds.baseline)}`
      );
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        comparison?: EvalComparison;
        error?: string;
      };
      if (!res.ok || !json.comparison) {
        setCompareMsg(json.error || 'Failed to compare runs.');
        setComparison(null);
        return;
      }
      setComparison(json.comparison);
    } finally {
      setComparing(false);
    }
  };

  const downloadRun = async (runId: string, format: 'markdown' | 'json') => {
    const res = await fetch(`/api/model-lab/runs?id=${encodeURIComponent(runId)}&format=${format}`);
    if (!res.ok) {
      setRunMsg({ kind: 'error', text: `Export failed (HTTP ${res.status}).` });
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aura-model-lab-${runId}.${format === 'markdown' ? 'md' : 'json'}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const providers = Array.from(new Set(targets.map((t) => t.provider)));

  if (loading) {
    return (
      <div className="glass-panel rounded-2xl p-6 flex items-center gap-3 text-xs text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
        Loading Model Lab…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="glass-elevated rounded-2xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-indigo-400" />
            <h3 className="text-sm font-semibold text-white">Model Lab</h3>
            <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
              local eval harness
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Define prompt/model eval suites, run them across configured providers under a USD budget cap, then compare
            runs for pass-rate, latency, token and cost regressions. Runs require a verified voice/face session.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="rounded-full border border-slate-700 bg-slate-900/70 px-2.5 py-1 text-slate-300">
            {suites.length} suite{suites.length === 1 ? '' : 's'}
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-900/70 px-2.5 py-1 text-slate-300">
            {runs.length} run{runs.length === 1 ? '' : 's'}
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-900/70 px-2.5 py-1 text-slate-300">
            {targets.length} model{targets.length === 1 ? '' : 's'} configured
          </span>
          <button
            onClick={refreshOverview}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-300 hover:border-indigo-500/50"
          >
            <RefreshCw className="h-3 w-3" />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
        <div className="space-y-6">
          {/* Suites */}
          <div className="glass-panel rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-white">Eval suites</h4>
              <button
                onClick={newSuite}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
              >
                <Plus className="h-3 w-3" />
                New
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {suites.length === 0 && <p className="text-[11px] text-slate-500">No suites yet.</p>}
              {suites.map((suite) => (
                <button
                  key={suite.id}
                  onClick={() => selectSuite(suite)}
                  className={`w-full rounded-xl border p-2.5 text-left transition ${
                    activeSuiteId === suite.id
                      ? 'border-indigo-500/60 bg-indigo-500/10'
                      : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white truncate">{suite.name}</span>
                    <span className="shrink-0 text-[10px] text-slate-400">{suite.cases.length} cases</span>
                  </div>
                  {suite.description && (
                    <p className="mt-1 text-[10px] text-slate-400 line-clamp-2">{suite.description}</p>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Run history */}
          <div className="glass-panel rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              <h4 className="text-xs font-semibold text-white">Run history</h4>
            </div>
            <div className="space-y-2 max-h-[28rem] overflow-y-auto pr-1">
              {runs.length === 0 && (
                <p className="text-[11px] text-slate-500">No eval runs yet. Configure a target and press Run.</p>
              )}
              {runs.map((run) => {
                const total = run.passedCalls + run.failedCalls;
                const rate = total > 0 ? run.passedCalls / total : 0;
                return (
                  <button
                    key={run.id}
                    onClick={() => void openRun(run.id)}
                    className={`w-full rounded-xl border p-2.5 text-left transition ${
                      activeRun?.id === run.id
                        ? 'border-indigo-500/60 bg-indigo-500/10'
                        : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-white truncate">{run.suiteName}</span>
                      <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] ${statusBadge(run.status)}`}>
                        {run.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-400">
                      <span>
                        {run.passedCalls}/{total} · {fmtPct(rate)}
                      </span>
                      <span>{fmtUsd(run.estimatedCostUsd)}</span>
                      <span>{run.avgLatencyMs} ms</span>
                    </div>
                    <p className="mt-1 text-[9px] text-slate-500">{fmtTime(run.startedAt)}</p>
                    {loadingRunId === run.id && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-indigo-300">
                        <Loader2 className="h-2.5 w-2.5 animate-spin" /> Loading…
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="space-y-6 min-w-0">
          {/* Suite editor */}
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">{activeSuiteId ? 'Edit eval suite' : 'New eval suite'}</h3>
                <p className="text-[11px] text-slate-400">
                  Evaluation cases are deterministic: contains, exact, regex, or non-empty with forbidden phrases.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {activeSuiteId && (
                  <button
                    onClick={() => {
                      const suite = suites.find((s) => s.id === activeSuiteId);
                      if (suite) void deleteSuite(suite);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                )}
                <button
                  onClick={() => void saveSuite()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save suite
                </button>
              </div>
            </div>

            {editorMsg && (
              <div className="rounded-xl border border-slate-700 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-200">
                {editorMsg}
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Suite name</span>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  placeholder="e.g. Support reply quality"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Description</span>
                <input
                  value={draft.description}
                  onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                  placeholder="What this suite protects against regressing"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-400">System prompt (optional)</span>
              <textarea
                value={draft.systemPrompt}
                onChange={(e) => setDraft((d) => ({ ...d, systemPrompt: e.target.value }))}
                rows={2}
                placeholder="Shared system prompt applied to every case"
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200"
              />
            </label>

            <div className="space-y-3">
              {draft.cases.map((c, idx) => (
                <div key={c.key} className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-300">Case {idx + 1}</span>
                    <button
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          cases: d.cases.length > 1 ? d.cases.filter((x) => x.key !== c.key) : d.cases,
                        }))
                      }
                      disabled={draft.cases.length <= 1}
                      className="rounded-lg p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-300 disabled:opacity-30"
                      aria-label={`Remove case ${idx + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <textarea
                    value={c.input}
                    onChange={(e) => updateCase(c.key, { input: e.target.value })}
                    rows={2}
                    placeholder="Prompt / input sent to the model"
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200"
                  />
                  <div className="grid gap-2 md:grid-cols-4">
                    <label className="block space-y-1">
                      <span className="text-[10px] text-slate-400">Match mode</span>
                      <select
                        value={c.match}
                        onChange={(e) => updateCase(c.key, { match: e.target.value as EvalMatchMode })}
                        className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
                      >
                        <option value="contains">contains</option>
                        <option value="exact">exact</option>
                        <option value="regex">regex</option>
                        <option value="none">non-empty</option>
                      </select>
                    </label>
                    <label className="block space-y-1 md:col-span-2">
                      <span className="text-[10px] text-slate-400">
                        {c.match === 'regex' ? 'Pattern' : c.match === 'none' ? 'Expected (unused)' : 'Expected text'}
                      </span>
                      <input
                        value={c.expected}
                        onChange={(e) => updateCase(c.key, { expected: e.target.value })}
                        disabled={c.match === 'none'}
                        placeholder={c.match === 'regex' ? '\\d{3}' : 'Expected output substring'}
                        className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200 disabled:opacity-40"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] text-slate-400">Max tokens (optional)</span>
                      <input
                        value={c.maxTokens}
                        onChange={(e) => updateCase(c.key, { maxTokens: e.target.value })}
                        inputMode="numeric"
                        placeholder="default"
                        className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
                      />
                    </label>
                  </div>
                  <div className="grid gap-2 md:grid-cols-[1fr_auto] md:items-end">
                    <label className="block space-y-1">
                      <span className="text-[10px] text-slate-400">Must not contain (comma-separated)</span>
                      <input
                        value={c.mustNotContain}
                        onChange={(e) => updateCase(c.key, { mustNotContain: e.target.value })}
                        placeholder="e.g. sk-, As an AI language model"
                        className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
                      />
                    </label>
                    <label className="inline-flex items-center gap-2 pb-1.5 text-[11px] text-slate-400">
                      <input
                        type="checkbox"
                        checked={c.caseSensitive}
                        onChange={(e) => updateCase(c.key, { caseSensitive: e.target.checked })}
                        className="accent-indigo-500"
                      />
                      Case sensitive
                    </label>
                  </div>
                </div>
              ))}
            </div>
            <button
              onClick={() => setDraft((d) => ({ ...d, cases: [...d.cases, emptyCase()] }))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-[11px] text-slate-300 hover:border-indigo-500/40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add case
            </button>
          </div>

          {/* Run configuration */}
          <div className="glass-elevated rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">Run evaluation</h3>
                <p className="text-[11px] text-slate-400">
                  Calls each selected provider/model directly. Budget is checked against worst-case token cost before
                  every request.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[10px] text-amber-300">
                <ShieldAlert className="h-3 w-3" />
                Biometric session required to run
              </span>
            </div>

            {targets.length === 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
                No AI providers are configured. Add a provider API key (Groq, NVIDIA, Anthropic, GLM, OpenAI, …) to
                <code className="mx-1 rounded bg-slate-950 px-1 py-0.5">.env.local</code>
                or start a local Ollama endpoint, then refresh.
              </div>
            )}

            <div className="space-y-2">
              {targetRows.map((row, idx) => (
                <div
                  key={row.key}
                  className="grid gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-2.5 md:grid-cols-[auto_140px_minmax(0,1fr)_90px_80px_auto] md:items-center"
                >
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-400">
                    <input
                      type="checkbox"
                      checked={row.include}
                      onChange={(e) => updateTargetRow(row.key, { include: e.target.checked })}
                      className="accent-indigo-500"
                    />
                    <span className="md:hidden">Target {idx + 1}</span>
                  </label>
                  <select
                    value={row.provider}
                    onChange={(e) => {
                      const opt = targets.find((t) => t.provider === e.target.value);
                      updateTargetRow(row.key, {
                        provider: e.target.value,
                        model: opt && !row.model.trim() ? opt.model : row.model,
                      });
                    }}
                    className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
                  >
                    {Array.from(new Set([...providers, row.provider])).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <input
                    value={row.model}
                    onChange={(e) => updateTargetRow(row.key, { model: e.target.value })}
                    placeholder="model id"
                    className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 font-mono text-[11px] text-slate-200"
                  />
                  <input
                    value={row.maxTokens}
                    onChange={(e) => updateTargetRow(row.key, { maxTokens: e.target.value })}
                    inputMode="numeric"
                    placeholder="max tok"
                    className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
                  />
                  <input
                    value={row.temperature}
                    onChange={(e) => updateTargetRow(row.key, { temperature: e.target.value })}
                    inputMode="decimal"
                    placeholder="temp"
                    className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200"
                  />
                  <button
                    onClick={() => setTargetRows((rows) => rows.filter((r) => r.key !== row.key))}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-rose-300"
                    aria-label={`Remove target ${idx + 1}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <button
                onClick={addTargetRow}
                disabled={targets.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-[11px] text-slate-300 hover:border-indigo-500/40 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Add target model
              </button>
              <label className="block space-y-1">
                <span className="text-[10px] text-slate-400">Budget cap (USD)</span>
                <input
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  inputMode="decimal"
                  className="w-28 rounded-lg border border-slate-800 bg-slate-950 px-2 py-2 text-xs text-slate-200"
                />
              </label>
              <button
                onClick={() => void runEvaluation()}
                disabled={running || !activeSuiteId || targets.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                {running ? 'Running evaluation…' : 'Run evaluation'}
              </button>
              {!activeSuiteId && <span className="text-[11px] text-slate-500">Save the suite first.</span>}
            </div>

            {runMsg && (
              <div
                className={`rounded-xl border p-3 text-[11px] ${
                  runMsg.kind === 'error'
                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                }`}
              >
                <p>{runMsg.text}</p>
                {runMsg.authRequired && onOpenView && (
                  <button
                    onClick={() => onOpenView('voice')}
                    className="mt-2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] text-indigo-300 hover:bg-slate-800"
                  >
                    Open Voice &amp; Vault to verify →
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Run detail */}
          {activeRun && (
            <div className="glass-panel rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-white">{activeRun.suiteName}</h3>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] ${statusBadge(activeRun.status)}`}>
                      {activeRun.status.replace('_', ' ')}
                    </span>
                    {activeRun.pricingFallbackUsed && (
                      <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-400">
                        includes fallback pricing
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">
                    Run {activeRun.id} · {fmtTime(activeRun.startedAt)} · {(activeRun.durationMs / 1000).toFixed(2)}s
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void downloadRun(activeRun.id, 'markdown')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-indigo-500/40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Markdown
                  </button>
                  <button
                    onClick={() => void downloadRun(activeRun.id, 'json')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-indigo-500/40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    JSON
                  </button>
                </div>
              </div>

              {activeRun.error && (
                <div
                  className={`rounded-xl border p-3 text-[11px] ${
                    activeRun.status === 'budget_exceeded'
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                  }`}
                >
                  {activeRun.error}
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <p className="text-[10px] text-slate-400">Pass rate</p>
                  <p className="mt-1 text-sm font-semibold text-white">
                    {fmtPct(
                      activeRun.passedCalls + activeRun.failedCalls > 0
                        ? activeRun.passedCalls / (activeRun.passedCalls + activeRun.failedCalls)
                        : 0
                    )}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {activeRun.passedCalls}/{activeRun.totalCalls} evaluations · {activeRun.totalCalls}/
                    {activeRun.plannedCalls} completed
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <p className="text-[10px] text-slate-400">Estimated cost</p>
                  <p className="mt-1 text-sm font-semibold text-white">{fmtUsd(activeRun.estimatedCostUsd)}</p>
                  <p className="text-[10px] text-slate-500">Budget cap {fmtUsd(activeRun.budgetUsd)}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <p className="text-[10px] text-slate-400">Tokens</p>
                  <p className="mt-1 text-sm font-semibold text-white">
                    {activeRun.promptTokens + activeRun.completionTokens}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {activeRun.promptTokens} in / {activeRun.completionTokens} out
                    {activeRun.tokensEstimated ? ' (est.)' : ''}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <p className="text-[10px] text-slate-400">Avg latency</p>
                  <p className="mt-1 text-sm font-semibold text-white">{activeRun.avgLatencyMs} ms</p>
                  <p className="text-[10px] text-slate-500">{activeRun.totalCases} case(s) in suite</p>
                </div>
              </div>

              <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                {activeRun.targets.map((t) => (
                  <div key={t.label} className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                    <p className="font-mono text-[11px] text-indigo-300 truncate">{t.label}</p>
                    <p className="mt-1 text-xs font-semibold text-white">
                      {t.passed}/{t.total} passed · {fmtPct(t.passRate)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {t.avgLatencyMs} ms avg · {t.promptTokens}/{t.completionTokens} tok · {fmtUsd(t.estimatedCostUsd)}
                      {t.pricingFallbackUsed ? ' *' : ''}
                      {t.errors > 0 ? ` · ${t.errors} error(s)` : ''}
                    </p>
                  </div>
                ))}
              </div>

              {activeRun.results.length === 0 ? (
                <p className="text-[11px] text-slate-500">No completed evaluations in this run.</p>
              ) : (
                <div className="space-y-3">
                  {Array.from(
                    activeRun.results.reduce((map, r) => {
                      const list = map.get(r.caseId) ?? [];
                      list.push(r);
                      map.set(r.caseId, list);
                      return map;
                    }, new Map<string, typeof activeRun.results>())
                  ).map(([caseId, rows]) => {
                    const first = rows[0];
                    return (
                      <div key={caseId} className="rounded-xl border border-slate-800 bg-slate-900/40 p-3 space-y-2">
                        <div>
                          <p className="text-[11px] font-semibold text-slate-200 whitespace-pre-wrap">{first.input}</p>
                          <p className="mt-1 text-[10px] text-slate-500">
                            match <code>{first.match}</code>
                            {first.expected ? ` · expected “${first.expected}”` : ''}
                          </p>
                        </div>
                        {rows.map((r) => (
                          <details
                            key={`${r.caseId}-${r.targetLabel}`}
                            className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
                          >
                            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="inline-flex items-center gap-1.5 font-mono text-indigo-300">
                                {r.passed ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                                ) : (
                                  <XCircle className="h-3.5 w-3.5 text-rose-400" />
                                )}
                                {r.targetLabel}
                              </span>
                              <span className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                                <span className={r.passed ? 'text-emerald-300' : 'text-rose-300'}>
                                  {r.passed ? 'PASS' : 'FAIL'}
                                </span>
                                <span>{r.latencyMs} ms</span>
                                <span>
                                  {r.promptTokens}/{r.completionTokens} tok
                                </span>
                                <span>{fmtUsd(r.estimatedCostUsd)}</span>
                              </span>
                            </summary>
                            <div className="mt-2 space-y-2 text-[11px]">
                              <p className="text-slate-400">{r.reason}</p>
                              {r.error && <p className="text-rose-300">Error: {r.error}</p>}
                              {r.output && (
                                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950 p-2 font-mono text-[10px] text-slate-200">
                                  {r.output}
                                </pre>
                              )}
                            </div>
                          </details>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Compare runs */}
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <GitCompare className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white">Compare runs</h3>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="block space-y-1 min-w-[220px] flex-1">
                <span className="text-[10px] text-slate-400">Baseline run</span>
                <select
                  value={compareIds.baseline}
                  onChange={(e) => setCompareIds((p) => ({ ...p, baseline: e.target.value }))}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-2 text-[11px] text-slate-200"
                >
                  <option value="">Select baseline…</option>
                  {runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.suiteName} · {fmtTime(r.startedAt)} · {fmtPct(r.passedCalls + r.failedCalls > 0 ? r.passedCalls / (r.passedCalls + r.failedCalls) : 0)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 min-w-[220px] flex-1">
                <span className="text-[10px] text-slate-400">Candidate run</span>
                <select
                  value={compareIds.candidate}
                  onChange={(e) => setCompareIds((p) => ({ ...p, candidate: e.target.value }))}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-2 text-[11px] text-slate-200"
                >
                  <option value="">Select candidate…</option>
                  {runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.suiteName} · {fmtTime(r.startedAt)} · {fmtPct(r.passedCalls + r.failedCalls > 0 ? r.passedCalls / (r.passedCalls + r.failedCalls) : 0)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() => void runComparison()}
                disabled={comparing || runs.length < 2}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
              >
                {comparing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GitCompare className="h-3.5 w-3.5" />}
                Compare
              </button>
            </div>
            {runs.length < 2 && (
              <p className="text-[11px] text-slate-500">Run at least two evaluations to compare regressions.</p>
            )}
            {compareMsg && <p className="text-[11px] text-rose-300">{compareMsg}</p>}

            {comparison && (
              <div className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <p className="text-[10px] text-slate-400">Pass-rate delta</p>
                    <p
                      className={`mt-1 text-sm font-semibold ${
                        comparison.delta.passRate >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {comparison.delta.passRate >= 0 ? '+' : ''}
                      {(comparison.delta.passRate * 100).toFixed(1)} pts
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {fmtPct(comparison.baseline.passRate)} → {fmtPct(comparison.candidate.passRate)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <p className="text-[10px] text-slate-400">Latency delta</p>
                    <p
                      className={`mt-1 text-sm font-semibold ${
                        comparison.delta.avgLatencyMs <= 0 ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {comparison.delta.avgLatencyMs >= 0 ? '+' : ''}
                      {comparison.delta.avgLatencyMs} ms
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {comparison.baseline.avgLatencyMs} → {comparison.candidate.avgLatencyMs} ms
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <p className="text-[10px] text-slate-400">Cost delta</p>
                    <p
                      className={`mt-1 text-sm font-semibold ${
                        comparison.delta.estimatedCostUsd <= 0 ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {fmtSignedUsd(comparison.delta.estimatedCostUsd)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {fmtUsd(comparison.baseline.estimatedCostUsd)} → {fmtUsd(comparison.candidate.estimatedCostUsd)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <p className="text-[10px] text-slate-400">Token delta</p>
                    <p className="mt-1 text-sm font-semibold text-white">
                      {comparison.delta.promptTokens + comparison.delta.completionTokens >= 0 ? '+' : ''}
                      {comparison.delta.promptTokens + comparison.delta.completionTokens}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      in {comparison.delta.promptTokens >= 0 ? '+' : ''}
                      {comparison.delta.promptTokens} · out {comparison.delta.completionTokens >= 0 ? '+' : ''}
                      {comparison.delta.completionTokens}
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-900/80 text-[10px] uppercase tracking-wide text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Target</th>
                        <th className="px-3 py-2">Case</th>
                        <th className="px-3 py-2">Baseline</th>
                        <th className="px-3 py-2">Candidate</th>
                        <th className="px-3 py-2">Change</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {comparison.cases.map((c) => (
                        <tr key={c.caseKey} className="align-top">
                          <td className="px-3 py-2 font-mono text-[10px] text-indigo-300">{c.targetLabel}</td>
                          <td className="px-3 py-2 text-slate-300 max-w-md">
                            <span className="line-clamp-2">{c.input}</span>
                            {c.candidateError && <span className="block text-rose-300/80">{c.candidateError}</span>}
                          </td>
                          <td className="px-3 py-2">
                            {c.baselinePassed === null ? '—' : c.baselinePassed ? 'Pass' : 'Fail'}
                          </td>
                          <td className="px-3 py-2">
                            {c.candidatePassed === null ? '—' : c.candidatePassed ? 'Pass' : 'Fail'}
                          </td>
                          <td className="px-3 py-2">
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] ${comparisonBadge(c.status)}`}>
                              {c.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[10px] text-slate-500">
                  Baseline <code>{comparison.baseline.id.slice(0, 8)}</code> → candidate{' '}
                  <code>{comparison.candidate.id.slice(0, 8)}</code>. Costs are estimates from token usage.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
