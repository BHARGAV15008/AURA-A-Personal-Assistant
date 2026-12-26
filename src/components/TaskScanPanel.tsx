'use client';

import { CheckCircle2, Circle, Loader2, XCircle } from 'lucide-react';
import AuraOrb, { type AuraOrbState } from './AuraOrb';

export interface TaskStep {
  id: string;
  label: string;
  status: 'pending' | 'active' | 'done' | 'failed';
  detail?: string;
}

export default function TaskScanPanel({
  state = 'idle',
  steps = [],
  title = 'Live Task Scan',
  subtitle,
  className = '',
}: {
  state?: AuraOrbState;
  steps?: TaskStep[];
  title?: string;
  subtitle?: string;
  className?: string;
}) {
  const done = steps.filter((s) => s.status === 'done').length;
  const progress = steps.length ? Math.round((done / steps.length) * 100) : 0;

  return (
    <div className={`glass-panel flex flex-col gap-3 rounded-2xl p-4 ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-200">{title}</h3>
          <p className="mt-0.5 text-[10px] text-slate-500">{subtitle || '3D task constellation'}</p>
        </div>
        <span
          className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase ${
            state === 'scanning'
              ? 'bg-rose-500/15 text-rose-300'
              : state === 'thinking'
              ? 'bg-amber-500/15 text-amber-300'
              : state === 'speaking'
              ? 'bg-cyan-500/15 text-cyan-300'
              : state === 'listening'
              ? 'bg-emerald-500/15 text-emerald-300'
              : 'bg-slate-800 text-slate-400'
          }`}
        >
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
          {state}
        </span>
      </div>

      <div className="mx-auto w-fit">
        <AuraOrb state={state} showHud={false} size={168} />
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-[10px] text-slate-500">
          <span>Progress</span>
          <span>{progress}%</span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        {steps.length === 0 && (
          <div className="rounded-lg border border-dashed border-slate-800 px-2.5 py-2 text-[10px] text-slate-500">
            Awaiting a task. Ask AURA to research, code, scan, or reason.
          </div>
        )}
        {steps.map((step) => (
          <div
            key={step.id}
            className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
              step.status === 'active'
                ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-100'
                : step.status === 'done'
                ? 'border-emerald-500/20 bg-emerald-500/5 text-slate-300'
                : step.status === 'failed'
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                : 'border-slate-800 bg-slate-900/50 text-slate-400'
            }`}
          >
            {step.status === 'active' ? (
              <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-indigo-300" />
            ) : step.status === 'done' ? (
              <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
            ) : step.status === 'failed' ? (
              <XCircle className="mt-0.5 h-3 w-3 shrink-0 text-rose-400" />
            ) : (
              <Circle className="mt-0.5 h-3 w-3 shrink-0 text-slate-600" />
            )}
            <div className="min-w-0">
              <p className="truncate font-medium">{step.label}</p>
              {step.detail && <p className="truncate text-[9px] text-slate-500">{step.detail}</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
