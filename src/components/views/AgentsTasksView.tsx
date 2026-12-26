'use client';

import { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Clock, Loader2, Play, Trash2 } from 'lucide-react';
import type { AgentJob, LiveTask } from '@/lib/types';
import SwarmPanel from './SwarmPanel';

export default function AgentsTasksView({ onRefreshStats }: { onRefreshStats: () => void }) {
  const [jobs, setJobs] = useState<AgentJob[]>([]);
  const [agentType, setAgentType] = useState<AgentJob['type']>('research');
  const [agentInput, setAgentInput] = useState('');

  const [tasks, setTasks] = useState<LiveTask[]>([]);
  const [runs, setRuns] = useState<Array<{ id: string; taskId: string; status: string; summary: string; firedAt: string }>>([]);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskKind, setTaskKind] = useState<LiveTask['kind']>('reminder');
  const [taskSchedule, setTaskSchedule] = useState('in:10s');

  const loadAll = async () => {
    const [aRes, tRes] = await Promise.all([fetch('/api/agents'), fetch('/api/tasks')]);
    if (aRes.ok) {
      const aj = (await aRes.json()) as { jobs: AgentJob[] };
      setJobs(aj.jobs || []);
    }
    if (tRes.ok) {
      const tj = (await tRes.json()) as { tasks: LiveTask[]; runs: typeof runs };
      setTasks(tj.tasks || []);
      setRuns(tj.runs || []);
    }
  };

  useEffect(() => {
    void loadAll();
    const timer = setInterval(() => void loadAll(), 2000);
    return () => clearInterval(timer);
  }, []);

  const spawnAgent = async () => {
    if (!agentInput.trim()) return;
    await fetch('/api/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: agentType, input: agentInput }),
    });
    setAgentInput('');
    await loadAll();
    onRefreshStats();
  };

  const createTask = async () => {
    if (!taskTitle.trim()) return;
    await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: taskTitle, kind: taskKind, schedule: taskSchedule }),
    });
    setTaskTitle('');
    await loadAll();
    onRefreshStats();
  };

  return (
    <div className="space-y-6">
      {/* 50-Agent Grouped Swarm (Dhiyami port) */}
      <SwarmPanel onRefreshStats={onRefreshStats} />

      {/* Background Agents */}
      <div className="glass-elevated rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Background Agents</h3>
            <p className="text-xs text-slate-400">
              Staged asynchronous workers: research, coding-note, daily-plan, code-review, and ROE-gated recon-report.
            </p>
          </div>
          <Bot className="h-4 w-4 text-indigo-400" />
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={agentType}
            onChange={(e) => setAgentType(e.target.value as AgentJob['type'])}
            className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
          >
            <option value="research">research</option>
            <option value="coding-note">coding-note</option>
            <option value="daily-plan">daily-plan</option>
            <option value="code-review">code-review</option>
            <option value="recon-report">recon-report (ROE-gated)</option>
          </select>
          <input
            value={agentInput}
            onChange={(e) => setAgentInput(e.target.value)}
            placeholder={
              agentType === 'code-review'
                ? 'Paste code snippet to audit...'
                : agentType === 'recon-report'
                ? 'Target domain or CVE ID...'
                : 'Topic or goal for background agent...'
            }
            className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
          />
          <button
            onClick={() => void spawnAgent()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Play className="h-3.5 w-3.5" />
            Spawn Agent
          </button>
        </div>

        <div className="space-y-3">
          {jobs.map((job) => (
            <div key={job.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-300">
                    {job.type}
                  </span>
                  <span className="text-xs font-medium text-white">{job.input.slice(0, 80)}</span>
                </div>
                <div className="flex items-center gap-2">
                  {job.stages.map((st) => (
                    <span
                      key={st.name}
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] ${
                        st.status === 'done'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : st.status === 'running'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {st.status === 'running' ? (
                        <Loader2 className="h-2.5 w-2.5 animate-spin" />
                      ) : st.status === 'done' ? (
                        <CheckCircle2 className="h-2.5 w-2.5" />
                      ) : null}
                      {st.name}
                    </span>
                  ))}
                </div>
              </div>
              {job.reportMd && (
                <pre className="max-h-56 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300 whitespace-pre-wrap">
                  {job.reportMd}
                </pre>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Real-Time Task Engine */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Real-Time Task Engine (Reminders &amp; Monitors)</h3>
            <p className="text-xs text-slate-400">
              Persisted SQLite scheduler supporting <code>in:10s</code>, <code>in:10m</code>, <code>every:1h</code>, or ISO timestamps.
            </p>
          </div>
          <Clock className="h-4 w-4 text-emerald-400" />
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={taskKind}
            onChange={(e) => setTaskKind(e.target.value as LiveTask['kind'])}
            className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
          >
            <option value="reminder">reminder</option>
            <option value="monitor">monitor</option>
            <option value="recon-check">recon-check</option>
          </select>
          <input
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            placeholder="e.g. Rotate API keys or Watch CVE-2026"
            className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
          />
          <input
            value={taskSchedule}
            onChange={(e) => setTaskSchedule(e.target.value)}
            placeholder="in:10s or every:1m"
            className="w-36 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
          />
          <button
            onClick={() => void createTask()}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
          >
            Schedule Task
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-300">Scheduled Jobs ({tasks.length})</p>
            {tasks.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-medium text-white">
                    [{t.kind}] {t.title}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {t.schedule} &middot; {t.enabled ? `Next: ${new Date(t.nextRunAt).toLocaleTimeString()}` : 'Completed'}
                  </p>
                </div>
                <button
                  onClick={async () => {
                    await fetch(`/api/tasks?id=${t.id}`, { method: 'DELETE' });
                    await loadAll();
                  }}
                  className="rounded p-1 text-slate-500 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-300">Recent Executions ({runs.length})</p>
            {runs.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-800 bg-slate-900/40 px-3 py-2 text-xs">
                <p className="text-emerald-300">{r.summary}</p>
                <p className="text-[10px] text-slate-500">{new Date(r.firedAt).toLocaleString()}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
