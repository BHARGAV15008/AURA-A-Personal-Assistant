'use client';

import { useMemo, type ReactNode } from 'react';
import {
  Activity as ActivityIcon,
  AlertTriangle,
  AppWindow,
  ArrowLeft,
  ArrowRight,
  Boxes,
  CheckCircle2,
  CircleDot,
  Cpu,
  Layers,
  Link2,
  ListChecks,
  Monitor,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { GraphImpact, GraphLink, GraphNode, SystemGraphPayload } from '@/lib/system-graph-types';
import {
  IMPACT_CLASSES,
  IMPACT_HEX,
  IMPACT_LABEL,
  KIND_LABEL,
  formatUptime,
} from './core';

interface Props {
  payload: SystemGraphPayload | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onClose: () => void;
  fullHeight?: boolean;
  simulateStop?: boolean;
  onToggleSimulateStop?: () => void;
}

const IMPACT_ORDER: Record<GraphImpact, number> = { critical: 0, warn: 1, safe: 2 };

function KindIcon({ kind, className = 'h-3.5 w-3.5' }: { kind: GraphNode['kind']; className?: string }) {
  if (kind === 'system') return <Monitor className={className} />;
  if (kind === 'group') return <Layers className={className} />;
  if (kind === 'software') return <AppWindow className={className} />;
  if (kind === 'process') return <Cpu className={className} />;
  return <ActivityIcon className={className} />;
}

function NodeBadge({ node, size = 40 }: { node: GraphNode; size?: number }) {
  const color = node.color || '#818cf8';
  const initial = node.label.replace(/^(Tool|Agent|Workflow|Security) · /, '').charAt(0).toUpperCase() || '?';
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl border"
      style={{
        width: size,
        height: size,
        borderColor: `${color}88`,
        background: `radial-gradient(circle at 30% 20%, ${color}44, rgba(2,6,23,0.92))`,
      }}
    >
      {node.kind === 'process' || node.kind === 'group' || node.kind === 'system' ? (
        <KindIcon kind={node.kind} className="h-5 w-5 text-white/90" />
      ) : (
        <span className="text-sm font-bold text-slate-100">{initial}</span>
      )}
      {node.iconUrl && node.kind !== 'process' && node.kind !== 'group' && node.kind !== 'system' && (
        <img
          src={node.iconUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-contain p-1"
          loading="lazy"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      )}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string | number | boolean }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-800/80 bg-slate-950/50 px-2.5 py-1.5">
      <div className="text-[9px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="truncate text-xs font-semibold text-slate-100" title={String(value)}>
        {String(value)}
      </div>
    </div>
  );
}

function BulletList({
  title,
  items,
  tone,
  icon,
}: {
  title: string;
  items: string[];
  tone: string;
  icon: ReactNode;
}) {
  if (!items.length) return null;
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em]" style={{ color: tone }}>
        {icon}
        {title}
      </div>
      <ul className="space-y-1">
        {items.map((it, i) => (
          <li key={i} className="flex gap-1.5 text-[11px] leading-relaxed text-slate-300">
            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full" style={{ background: tone }} />
            <span>{it}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MiniList({
  title,
  nodes,
  onSelect,
  icon,
}: {
  title: string;
  nodes: GraphNode[];
  onSelect: (id: string | null) => void;
  icon?: ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
        {icon}
        {title}
      </div>
      <div className="space-y-1">
        {nodes.map((n) => (
          <button
            key={n.id}
            onClick={() => onSelect(n.id)}
            className="flex w-full items-center gap-2 rounded-lg border border-slate-800/80 bg-slate-950/50 px-2 py-1.5 text-left transition hover:border-indigo-500/60 hover:bg-slate-900/80"
          >
            <NodeBadge node={n} size={24} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[11px] font-semibold text-slate-100">{n.label}</span>
              <span className="block truncate text-[9.5px] text-slate-500">{n.sublabel}</span>
            </span>
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: IMPACT_HEX[n.impact] }} />
          </button>
        ))}
      </div>
    </div>
  );
}

function buildStats(node: GraphNode, payload: SystemGraphPayload): Array<[string, string | number | boolean]> {
  const meta = node.meta ?? {};
  if (node.kind === 'system') {
    return [
      ['Host', payload.system.hostname],
      ['CPU threads', payload.system.cpuCount],
      ['RAM', `${payload.system.usedMemMb} / ${payload.system.totalMemMb} MB`],
      ['Load avg', payload.system.loadAvg.map((n) => n.toFixed(2)).join(' / ')],
      ['Uptime', formatUptime(payload.system.uptimeSec)],
      ['Running processes', `${payload.system.visibleProcessCount} shown / ${payload.system.processCount} live`],
    ];
  }
  if (node.kind === 'group') {
    return [
      ['Software', meta.softwareCount ?? 0],
      ['Running processes', meta.processCount ?? 0],
      ['Activities', meta.activityCount ?? 0],
      ['Critical apps', meta.criticalCount ?? 0],
      ['Warning apps', meta.warnCount ?? 0],
      ['Layer key', String(meta.groupKey ?? '—')],
    ];
  }
  if (node.kind === 'software') {
    return [
      ['CPU', `${node.cpuPct ?? 0}%`],
      ['Memory', `${node.rssMb ?? 0} MB (${node.memPct ?? 0}%)`],
      ['Instances (live)', node.instances ?? 0],
      ['Running / sleeping', `${meta.running ?? 0} / ${meta.sleeping ?? 0}`],
      ['Zombies', meta.zombies ?? 0],
      ['Primary PID', meta.primaryPid || '—'],
      ['Layer', String(meta.groupKey ?? node.category)],
      ['Icon', String(meta.iconSource ?? 'auto')],
    ];
  }
  if (node.kind === 'process') {
    return [
      ['PID', node.pid ?? '—'],
      ['PPID', node.ppid ?? '—'],
      ['CPU', `${node.cpuPct ?? 0}%`],
      ['Memory', `${node.rssMb ?? 0} MB (${node.memPct ?? 0}%)`],
      ['User', node.user ?? '—'],
      ['State', String(meta.stat ?? node.state ?? '—')],
      ['Share of app', `${meta.sharePct ?? 0}%`],
      ['Role', meta.primary ? 'Primary worker' : 'Helper / worker'],
    ];
  }
  const created = node.createdAt ? new Date(node.createdAt) : null;
  return [
    ['Status', node.status ?? '—'],
    ['Kind', String(meta.activityKind ?? 'activity')],
    ['Linked app', String(meta.tool ?? meta.workflow ?? meta.target ?? meta.jobType ?? 'AURA')],
    ['Created', created && !Number.isNaN(created.getTime()) ? created.toLocaleString() : '—'],
    ['Group', node.category],
    ['Node id', node.id.slice(0, 22)],
  ];
}

export default function DetailsPanel({
  payload,
  selectedId,
  onSelect,
  onClose,
  fullHeight = false,
  simulateStop = false,
  onToggleSimulateStop,
}: Props) {
  const nodes = payload?.nodes ?? [];
  const selected = useMemo(() => nodes.find((n) => n.id === selectedId) ?? null, [nodes, selectedId]);

  const connections = useMemo(() => {
    if (!payload || !selectedId) return [];
    const map = new Map(payload.nodes.map((n) => [n.id, n]));
    const out: Array<{ link: GraphLink; other: GraphNode; outgoing: boolean }> = [];
    for (const l of payload.links) {
      if (l.source !== selectedId && l.target !== selectedId) continue;
      const outgoing = l.source === selectedId;
      const other = map.get(outgoing ? l.target : l.source);
      if (other) out.push({ link: l, other, outgoing });
    }
    return out.sort((a, b) => IMPACT_ORDER[a.link.impact] - IMPACT_ORDER[b.link.impact]);
  }, [payload, selectedId]);

  const memberSoftware = useMemo(
    () =>
      selected?.kind === 'group'
        ? nodes
            .filter((n) => n.kind === 'software' && n.groupId === selected.id)
            .sort((a, b) => (b.cpuPct ?? 0) + (b.rssMb ?? 0) / 50 - ((a.cpuPct ?? 0) + (a.rssMb ?? 0) / 50))
        : [],
    [nodes, selected]
  );

  const memberProcesses = useMemo(
    () =>
      selected?.kind === 'software'
        ? nodes
            .filter((n) => n.kind === 'process' && n.parentId === selected.id)
            .sort((a, b) => (b.cpuPct ?? 0) - (a.cpuPct ?? 0) || (b.rssMb ?? 0) - (a.rssMb ?? 0))
        : [],
    [nodes, selected]
  );

  const topSoftware = useMemo(
    () =>
      [...nodes]
        .filter((n) => n.kind === 'software')
        .sort((a, b) => (b.cpuPct ?? 0) + (b.rssMb ?? 0) / 45 - ((a.cpuPct ?? 0) + (a.rssMb ?? 0) / 45))
        .slice(0, 7),
    [nodes]
  );

  if (!selected) {
    return (
      <aside
        className={`glass-panel flex flex-col overflow-hidden rounded-2xl ${
          fullHeight ? 'h-full min-h-0' : 'h-[560px] sm:h-[650px]'
        }`}
      >
        <div className="flex items-center gap-2 border-b border-slate-800/80 p-4">
          <CircleDot className="h-4 w-4 text-indigo-300" />
          <div>
            <h4 className="text-sm font-bold text-white">Node Inspector</h4>
            <p className="text-[10px] text-slate-500">Click any node to inspect its needs, pros, cons &amp; blast radius</p>
          </div>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <div className="space-y-2 rounded-xl border border-slate-800/80 bg-slate-950/50 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">Link blast radius</div>
            {(['critical', 'warn', 'safe'] as GraphImpact[]).map((imp) => (
              <div key={imp} className="flex items-start gap-2 text-[11px] leading-snug text-slate-300">
                <span className="mt-0.5 h-1 w-5 shrink-0 rounded-full" style={{ background: IMPACT_HEX[imp] }} />
                <span>
                  <span className="font-semibold" style={{ color: IMPACT_HEX[imp] }}>
                    {IMPACT_LABEL[imp]}
                  </span>{' '}
                  —{' '}
                  {imp === 'critical'
                    ? 'if source stops or corrupts, the target app/layer is strongly affected.'
                    : imp === 'warn'
                      ? 'partial degradation or an unhealthy signal; investigate if it grows.'
                      : 'safe / auxiliary: the target survives if this node stops.'}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-2 rounded-xl border border-slate-800/80 bg-slate-950/50 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">Process visibility</div>
            <p className="text-[11px] leading-relaxed text-slate-300">
              Process nodes only include processes actively <b className="text-slate-100">running</b> (ps state{' '}
              <b className="text-slate-100">R</b>). Sleeping, idle, stopped, zombie and dead processes are hidden;
              software badges still aggregate each app&apos;s live processes.
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-800/80 bg-slate-950/50 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">Node designs by layer</div>
            <div className="grid grid-cols-1 gap-1.5 text-[11px] text-slate-300">
              <div className="flex items-center gap-2"><Monitor className="h-3.5 w-3.5 text-cyan-300" /><span><b className="text-slate-100">Big Bang core</b> — hollow faceted hex stargate with gate arcs &amp; spindle nucleus at the centre</span></div>
              <div className="flex items-center gap-2"><Layers className="h-3.5 w-3.5 text-sky-300" /><span><b className="text-slate-100">Category marker</b> — dashed octagonal halo + glass hexagon on the inner orbit lane</span></div>
              <div className="flex items-center gap-2"><AppWindow className="h-3.5 w-3.5 text-violet-300" /><span><b className="text-slate-100">Software portal</b> — real app icon in a hex frame on the four nested orbit lanes</span></div>
              <div className="flex items-center gap-2"><Cpu className="h-3.5 w-3.5 text-cyan-300" /><span><b className="text-slate-100">Running process satellite</b> — diamond spark with a segmented CPU meter orbiting its app (state R only)</span></div>
              <div className="flex items-center gap-2"><Sparkles className="h-3.5 w-3.5 text-pink-300" /><span><b className="text-slate-100">Activity comet</b> — crystal diamond with double ion tail on the outer orbit lanes (tool call / agent / workflow / audit)</span></div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              <Boxes className="h-3.5 w-3.5" /> Top software by load
            </div>
            <div className="space-y-1">
              {topSoftware.map((n) => (
                <button
                  key={n.id}
                  onClick={() => onSelect(n.id)}
                  className="flex w-full items-center gap-2 rounded-lg border border-transparent px-1.5 py-1 text-left transition hover:border-slate-700 hover:bg-slate-900/70"
                >
                  <NodeBadge node={n} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] font-semibold text-slate-100">{n.label}</span>
                    <span className="block truncate text-[9.5px] text-slate-500">
                      {n.cpuPct ?? 0}% CPU · {n.rssMb ?? 0} MB
                    </span>
                  </span>
                  <span className="h-2 w-2 rounded-full" style={{ background: IMPACT_HEX[n.impact] }} />
                </button>
              ))}
              {topSoftware.length === 0 && <p className="text-[11px] text-slate-500">Waiting for the first live scan…</p>}
            </div>
          </div>
        </div>
      </aside>
    );
  }

  const stats = buildStats(selected, payload!);
  const meta = selected.meta ?? {};

  return (
    <aside className="glass-panel flex h-[560px] flex-col overflow-hidden rounded-2xl sm:h-[650px]">
      <div className="flex items-start gap-3 border-b border-slate-800/80 p-4">
        <NodeBadge node={selected} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            <KindIcon kind={selected.kind} className="h-3 w-3" />
            {KIND_LABEL[selected.kind]} · {selected.category}
          </div>
          <h4 className="truncate text-sm font-bold text-white" title={selected.label}>
            {selected.label}
          </h4>
          <p className="truncate text-[11px] text-slate-400" title={selected.sublabel}>
            {selected.sublabel}
          </p>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg border border-slate-800 p-1.5 text-slate-400 transition hover:border-slate-600 hover:text-slate-100"
          aria-label="Close inspector"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${IMPACT_CLASSES[selected.impact]}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {IMPACT_LABEL[selected.impact]}
          </span>
          {Boolean(meta.isSelf) && (
            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
              <Sparkles className="h-2.5 w-2.5" /> AURA runtime
            </span>
          )}
          {Boolean(meta.primary) && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
              Primary worker
            </span>
          )}
          {meta.inScope === false && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
              Out of scope
            </span>
          )}
        </div>

        <p className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-[11px] leading-relaxed text-slate-300">
          {selected.impactSummary}
        </p>

        {onToggleSimulateStop && (
          <button
            type="button"
            onClick={onToggleSimulateStop}
            className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition ${
              simulateStop
                ? 'border-rose-400 bg-rose-500/25 text-rose-200'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400/60'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {simulateStop ? 'Stop Simulation Active' : 'Simulate Stop / Corrupt Impact'}
          </button>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          {stats.map(([label, value]) => (
            <Stat key={label} label={label} value={value} />
          ))}
        </div>

        {selected.command && (
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              <Cpu className="h-3 w-3" /> Command
            </div>
            <pre className="max-h-24 overflow-y-auto whitespace-pre-wrap break-all rounded-lg border border-slate-800/80 bg-slate-950/70 p-2.5 text-[10px] leading-relaxed text-slate-400">
              {selected.command}
            </pre>
          </div>
        )}

        <BulletList title="Needs" items={selected.needs ?? []} tone="#7dd3fc" icon={<ListChecks className="h-3 w-3" />} />
        <BulletList title="Pros" items={selected.pros ?? []} tone="#34d399" icon={<CheckCircle2 className="h-3 w-3" />} />
        <BulletList title="Cons" items={selected.cons ?? []} tone="#fb7185" icon={<AlertTriangle className="h-3 w-3" />} />

        {memberSoftware.length > 0 && (
          <MiniList
            title={`Software in this layer (${memberSoftware.length})`}
            nodes={memberSoftware}
            onSelect={onSelect}
            icon={<AppWindow className="h-3 w-3" />}
          />
        )}
        {memberProcesses.length > 0 && (
          <MiniList
            title={`Processes of ${selected.label} (${memberProcesses.length})`}
            nodes={memberProcesses}
            onSelect={onSelect}
            icon={<Cpu className="h-3 w-3" />}
          />
        )}

        {connections.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              <Link2 className="h-3 w-3" /> Connections ({connections.length})
            </div>
            <div className="space-y-1">
              {connections.map(({ link, other, outgoing }) => (
                <button
                  key={link.id}
                  onClick={() => onSelect(other.id)}
                  className="flex w-full items-start gap-2 rounded-lg border border-slate-800/80 bg-slate-950/50 px-2 py-1.5 text-left transition hover:border-indigo-500/60 hover:bg-slate-900/80"
                >
                  <span
                    className="mt-1 h-2 w-2 shrink-0 rounded-full"
                    style={{ background: IMPACT_HEX[link.impact] }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-100">
                      {outgoing ? <ArrowRight className="h-3 w-3 text-slate-500" /> : <ArrowLeft className="h-3 w-3 text-slate-500" />}
                      <span className="truncate">{other.label}</span>
                      <span className="ml-1 shrink-0 text-[9px] font-medium uppercase tracking-wide text-slate-500">
                        {link.label ?? link.kind}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-snug text-slate-400">{link.reason}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
