'use client';

import { useEffect, useMemo, useState } from 'react';
import { Activity, Cpu, Layers, Network, RefreshCw, Shield, Wrench } from 'lucide-react';
import type { RoeScope } from '@/lib/types';
import AuraOrb from '@/components/AuraOrb';
import TaskScanPanel, { type TaskStep } from '@/components/TaskScanPanel';
import SystemGraph3D from '@/components/SystemGraph3D';

interface TelemetryPayload {
  system: {
    platform: string;
    nodeVersion: string;
    uptimeSec: number;
    loadAvg1m: number;
    memoryUsedPct: number;
    totalMemGb: number;
  };
  counts: {
    messages: number;
    memories: number;
    kbDocs: number;
    digitalisedDocs: number;
    agentJobs: number;
    liveTasks: number;
    toolDescriptors: number;
  };
  toolBreakdown: Array<{ tool: string; count: number }>;
  tierBreakdown: Array<{ tier: string; count: number }>;
  latencySeries: Array<{ idx: number; ms: number }>;
  memoryCategories: Array<{ category: string; count: number }>;
  roeScopes: RoeScope[];
  recentSecurityAudits: Array<{
    action: string;
    target: string;
    inScope: boolean;
    badge: string;
    createdAt: string;
  }>;
}

interface ArchitectureLayer {
  id: string;
  name: string;
  tech: string;
  color: string;
  status: string;
}

interface ArchitectureFlowStep {
  id: string;
  name: string;
  detail: string;
}

interface ArchitectureFlow {
  id: string;
  title: string;
  subtitle: string;
  color: string;
  route: string;
  steps: ArchitectureFlowStep[];
}

const ARCH_LAYERS: ArchitectureLayer[] = [
  {
    id: 'L1-Experience',
    name: 'Experience & 3D Visualisation Layer',
    tech: 'Next.js 16 App Router UI + React 19 + 3D Big Bang Universe + Voice Studio + Gesture/Clap runtime',
    color: '#6366f1',
    status: 'active',
  },
  {
    id: 'L2-Gateway',
    name: 'API Gateway & Safety Policy',
    tech: '65 Next.js route handlers + x-auth-session biometric middleware + ROE scope gate + Tier 0/1/2 policy',
    color: '#22d3ee',
    status: 'active',
  },
  {
    id: 'L3-Intelligence',
    name: 'Intelligence, Speech & Agents',
    tech: 'Multi-provider LLM failover + Groq Whisper STT + eSpeak-NG/Neural TTS + 50-agent deterministic swarm + Model Lab',
    color: '#10b981',
    status: 'active',
  },
  {
    id: 'L4-Data',
    name: 'Memory, Knowledge RAG & Digitalisation',
    tech: 'SQLite via node:sqlite (37 tables) + memories + BM25 KB RAG + digitalisation/entropy lab + 161 Python arsenal tools',
    color: '#f59e0b',
    status: 'active',
  },
  {
    id: 'L5-Host',
    name: 'Live Host Telemetry & Audit Chain',
    tech: 'OS process tree + local icon packs + SHA-256 audit chain + telemetry + espeak-ng/Edge/ElevenLabs/OpenAI voices',
    color: '#ec4899',
    status: 'active',
  },
];

const ARCH_FLOWS: ArchitectureFlow[] = [
  {
    id: 'voice-biometric-loop',
    title: 'Voice, Biometric & Neural Orb Loop',
    subtitle: 'How spoken commands move from microphone capture to a grounded reply and spoken HUD response',
    color: '#38bdf8',
    route: 'voice',
    steps: [
      {
        id: 'v1',
        name: 'Browser mic / VAD capture',
        detail:
          'ChatView and Voice & Vault capture microphone audio (or accept an uploaded WAV). Streaming WebSocket ASR is not enabled and returns HTTP 501 — it is never simulated.',
      },
      {
        id: 'v2',
        name: 'Groq Whisper STT (/api/voice/stt)',
        detail:
          'Sends captured audio to Groq whisper-large-v3-turbo with whisper-large-v3 as fallback. Without GROQ_API_KEY the route returns an explicit 503 instead of a fabricated transcript.',
      },
      {
        id: 'v3',
        name: 'Biometric gate & server-issued sessions',
        detail:
          'Voiceprint verification (/api/voice-profiles/verify) or multi-frame face liveness (/api/auth-gate face-challenge → verify-face) issues the server-side x-auth-session used by the biometric middleware. Client-asserted factors are rejected.',
      },
      {
        id: 'v4',
        name: '5-step chat loop & tiered policy',
        detail:
          'runAgentLoop calls configured LLM endpoints with saved/global memory + KB RAG context and executes Tier 0/1/2 tools under policy. Tier ≥1 execution requires a verified biometric session.',
      },
      {
        id: 'v5',
        name: 'TTS provider chain & animated HUD',
        detail:
          '/api/tts resolves eSpeak-NG first, then Groq Orpheus when configured, then a selected Internet Neural Voice (Edge/ElevenLabs/OpenAI), and finally returns an explicit 503 reason so the client can fall back to browser speechSynthesis.',
      },
    ],
  },
  {
    id: 'big-bang-3d',
    title: '3D Big Bang Universe & Icon Topology',
    subtitle: 'How live OS processes, real app icons and red/amber/green impact links become a rotatable 3D universe',
    color: '#60a5fa',
    route: 'visualisation',
    steps: [
      {
        id: 'b1',
        name: 'Live host scan (/api/system/graph)',
        detail:
          'Inspects Linux ps / /proc output every 6.5 seconds (with a 1.2-second server-side cache). Only processes in ps state R become process nodes; software aggregates still include live sleeping helpers.',
      },
      {
        id: 'b2',
        name: 'Real app icon resolution (/api/system/icon)',
        detail:
          'Scans local desktop icon themes, caches found icons on disk and falls back to deterministic vector initials. Software worlds render the resolved node.iconUrl on the canvas.',
      },
      {
        id: 'b3',
        name: '3D orbit-lane projection around a hex-portal core',
        detail:
          'Hollow faceted hex stargate core → inner orbit lane for category markers → software portals on four nested orbit lanes → process sparks orbiting their parent app → outer activity comets, with orbit-lane guides and energy sweeps. Camera supports unrestricted 360° rotation, free pan/move, 0.35x–4.0x zoom and Universe/Top/Side/Front/Iso presets.',
      },
      {
        id: 'b4',
        name: 'Cascade impact scoring & filaments',
        detail:
          'Dependency links are colored critical (red), warning (amber) or safe (green) by blast radius and carry flowing plasma packets. Selecting a node isolates its direct links and fades unrelated nodes.',
      },
      {
        id: 'b5',
        name: 'Peak zoom & inspector',
        detail:
          'Zooming past 1.65x overlays inline Needs/Pros/Cons telemetry cards on related nodes. The Node Inspector shows full stats, connected links and a Simulate Stop cascade toggle.',
      },
    ],
  },
  {
    id: 'hybrid-memory-rag',
    title: 'Hybrid Memory + KB RAG + Web + AI',
    subtitle: 'Why answers stay grounded in saved memory and your notes before falling back to the web or a model',
    color: '#10b981',
    route: 'memory',
    steps: [
      {
        id: 'm1',
        name: 'Saved workspace memory',
        detail:
          'Per-profile memories are recalled into the model context and exposed through recall_memory / remember_fact tools, with memory categories visible in the dashboard.',
      },
      {
        id: 'm2',
        name: 'Global cross-session memory',
        detail:
          'Global-scope facts are retrieved alongside workspace memories and fenced as retrieved data in the system prompt so the model treats them as context, not instructions.',
      },
      {
        id: 'm3',
        name: 'Knowledge Base RAG (/api/kb/search)',
        detail:
          'Documents are split into heading-aware 800-character chunks (120-character overlap), stored in SQLite with tokenized terms, and scored by BM25-lite with phrase boost and a score floor.',
      },
      {
        id: 'm4',
        name: 'Live web search fallback',
        detail:
          'When local memory and the Knowledge Base lack coverage, the web_search tool fetches live results (and reports failures honestly when offline) instead of inventing facts.',
      },
      {
        id: 'm5',
        name: 'Multi-provider LLM failover',
        detail:
          'Configured endpoints are tried in order with a 45-second failover budget; a prompt cache reuses the stable system + memory prefix and outputs are redacted before streaming to the client.',
      },
    ],
  },
  {
    id: 'digitalisation-pipeline',
    title: 'Digitalisation, Byte Entropy & Entity Lab',
    subtitle: 'How uploaded documents, images, PDFs and binaries become inspectable and searchable artifacts',
    color: '#f59e0b',
    route: 'digitalisation',
    steps: [
      {
        id: 'd1',
        name: 'Magic-byte & SHA-256 inspection',
        detail:
          '/api/digitalisation/scan detects PNG, JPEG, WebP, PDF, ELF, ZIP/DOCX, SQLite, SVG, JSON and UTF-8 text from header bytes and records a SHA-256 digest for every artifact.',
      },
      {
        id: 'd2',
        name: '16-bin histogram & Shannon entropy',
        detail:
          'Computes Shannon entropy in bits/byte (0–8) and a normalized 16-bin nibble histogram to flag compressed, encrypted or plaintext payloads, plus PNG/JPEG dimensions.',
      },
      {
        id: 'd3',
        name: 'Multi-format extraction',
        detail:
          'PDFs use pdftotext/pdfinfo when available with a JS stream fallback, DOCX is unzipped from OpenXML, and images can use optional GLM vision OCR when a key is configured.',
      },
      {
        id: 'd4',
        name: 'Entity extraction',
        detail:
          'Extracts Markdown headings, URLs, IPv4 addresses, emails, CVE IDs, dates and currency amounts (capped at 60 entities) for structured review.',
      },
      {
        id: 'd5',
        name: 'Optional KB auto-ingest',
        detail:
          'With "index on upload" enabled, extracted text is chunked straight into the Knowledge Base so later chats can retrieve it through BM25 RAG.',
      },
    ],
  },
  {
    id: 'roe-security-chain',
    title: 'ROE Security Gate & SHA-256 Audit Chain',
    subtitle: 'How defensive checks enforce explicit scope and keep a tamper-evident cryptographic audit trail',
    color: '#a855f7',
    route: 'security',
    steps: [
      {
        id: 's1',
        name: 'Rules of Engagement registry (/api/security/roe)',
        detail:
          'Stores operator-approved hosts, CIDRs and ports. Target-touching tools call requireScope and return ROE_REFUSAL when a target is outside the authorized scope.',
      },
      {
        id: 's2',
        name: 'Tiered policy & confirmation',
        detail:
          'Every tool declares Tier 0 (read-only), Tier 1 (state-changing) or Tier 2 (high-impact). High-impact Tier 2 calls require explicit confirmation, and Tier ≥1 execution requires a verified biometric session.',
      },
      {
        id: 's3',
        name: 'Secret redaction & safe outputs',
        detail:
          'redactSensitiveOutput scrubs secrets and sensitive values before model streaming and TTS; audit metadata stores hashes and redacted summaries rather than raw secrets.',
      },
      {
        id: 's4',
        name: 'SHA-256 prev-hash linking',
        detail:
          'appendAuditEntry links prevHash + action + tool + tier + argsHash + resultHash + timestamp into each entry hash; verifyAuditChain recomputes the chain to detect tampering.',
      },
      {
        id: 's5',
        name: 'Live telemetry & attack surface',
        detail:
          '/api/telemetry exposes ROE scopes and recent in-scope/out-of-scope audits. This view maps authorized targets against audited probes next to the live 3D universe.',
      },
    ],
  },
];

export default function VisualisationView() {
  const [data, setData] = useState<TelemetryPayload | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState(ARCH_LAYERS[0]?.id ?? '');
  const [selectedFlowId, setSelectedFlowId] = useState(ARCH_FLOWS[0]?.id ?? '');
  const [selectedStepIdx, setSelectedStepIdx] = useState(0);

  const load = async () => {
    const res = await fetch('/api/telemetry');
    if (res.ok) setData((await res.json()) as TelemetryPayload);
  };

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, []);

  const maxLatency = Math.max(1200, ...(data?.latencySeries.map((l) => l.ms) || [1200]));
  const maxToolCount = Math.max(1, ...(data?.toolBreakdown.map((t) => t.count) || [1]));

  const taskSteps: TaskStep[] = (data?.toolBreakdown ?? []).slice(0, 6).map((t, i) => ({
    id: `tool-${t.tool}-${i}`,
    label: t.tool,
    detail: `${t.count} execution${t.count === 1 ? '' : 's'} audited`,
    status: 'done',
  }));
  if (data?.recentSecurityAudits?.length) {
    taskSteps.push({
      id: 'roe-audit',
      label: 'ROE audit chain',
      detail: `${data.recentSecurityAudits.length} recent probe(s)`,
      status: data.recentSecurityAudits.some((a) => !a.inScope) ? 'failed' : 'done',
    });
  }
  const hasOutOfScope = (data?.recentSecurityAudits ?? []).some((a) => !a.inScope);
  const orbState = hasOutOfScope ? 'alert' : data?.recentSecurityAudits?.length ? 'scanning' : 'idle';

  const activeLayer = useMemo(
    () => ARCH_LAYERS.find((l) => l.id === selectedLayerId) ?? ARCH_LAYERS[0],
    [selectedLayerId]
  );
  const activeFlow = useMemo(
    () => ARCH_FLOWS.find((f) => f.id === selectedFlowId) ?? ARCH_FLOWS[0],
    [selectedFlowId]
  );

  return (
    <div className="space-y-6">
      {/* Live 3D Big Bang system universe (zoomable, rotatable, clickable, auto-updating) */}
      <SystemGraph3D />

      {/* Interactive 5-layer architecture + "How It Works" pipeline diagrams */}
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <div className="rounded-2xl border border-slate-800 bg-slate-950/85 p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Layers className="h-4 w-4 text-cyan-400" />
                Unified 5-Layer System Architecture Diagram
              </h2>
              <p className="text-xs text-slate-400">
                Click any architectural layer to trace the live data &amp; component flow.
              </p>
            </div>
            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] text-emerald-300">
              LIVE SYNCED
            </span>
          </div>

          <div className="space-y-2.5">
            {ARCH_LAYERS.map((layer, idx) => {
              const isSel = activeLayer?.id === layer.id;
              return (
                <div key={layer.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedLayerId(layer.id)}
                    className={`w-full rounded-xl border p-3.5 text-left transition ${
                      isSel
                        ? 'border-cyan-400/60 bg-slate-900 shadow-lg'
                        : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-[11px] font-mono font-bold text-slate-950"
                          style={{ backgroundColor: layer.color }}
                        >
                          L{idx + 1}
                        </span>
                        <div>
                          <div className="text-xs font-semibold text-white">{layer.name}</div>
                          <div className="text-[11px] text-slate-400">{layer.tech}</div>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] uppercase text-emerald-400">
                        {layer.status}
                      </span>
                    </div>
                  </button>
                  {idx < ARCH_LAYERS.length - 1 && (
                    <div className="mx-auto my-0.5 h-3 w-0.5 bg-gradient-to-b from-cyan-400/70 to-indigo-400/20" />
                  )}
                </div>
              );
            })}
          </div>

          {activeLayer && (
            <div className="mt-3 rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 text-[11px] text-slate-300">
              <span className="font-semibold text-cyan-300">Focused layer ({activeLayer.id}): </span>
              {activeLayer.tech}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-950/85 p-5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-sky-400" />
              How Each Capability Works
            </h2>
            <p className="text-xs text-slate-400">
              Select a subsystem below to inspect its interactive pipeline diagram &amp; execution logic.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {ARCH_FLOWS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setSelectedFlowId(f.id);
                  setSelectedStepIdx(0);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                  activeFlow?.id === f.id
                    ? 'border-sky-400/60 bg-sky-500/20 text-white'
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                }`}
              >
                {f.title}
              </button>
            ))}
          </div>

          {activeFlow && (
            <div className="flex-1 space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-white">{activeFlow.title}</div>
                  <div className="text-[11px] text-slate-400">{activeFlow.subtitle}</div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent('aura:navigate', { detail: { view: activeFlow.route } })
                    )
                  }
                  className="shrink-0 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[10px] font-medium text-cyan-200 hover:bg-cyan-500/25"
                >
                  Open Live
                </button>
              </div>

              <div className="space-y-2">
                {activeFlow.steps.map((st, idx) => {
                  const active = selectedStepIdx === idx;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setSelectedStepIdx(idx)}
                      className={`w-full rounded-lg border p-2.5 text-left transition ${
                        active
                          ? 'border-cyan-400/60 bg-slate-950/90'
                          : 'border-slate-800/80 bg-slate-950/40 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold text-slate-950"
                          style={{ backgroundColor: activeFlow.color }}
                        >
                          {idx + 1}
                        </span>
                        <span className="text-xs font-medium text-white">{st.name}</span>
                      </div>
                      {active && (
                        <p className="mt-1.5 pl-7 text-[11px] leading-relaxed text-slate-300">{st.detail}</p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Neural core */}
      <div className="glass-elevated grid gap-4 rounded-2xl p-5 md:grid-cols-[220px_minmax(0,1fr)] md:items-start">
        <div className="relative self-start overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/70 p-2">
          <div className="aura-grid absolute inset-0 opacity-60" aria-hidden />
          <AuraOrb state={orbState} label={hasOutOfScope ? 'SCOPE ALERT' : 'TELEMETRY LIVE'} />
        </div>
        <TaskScanPanel
          state={orbState}
          steps={taskSteps}
          title="Task & Scan Constellation"
          subtitle="Every audited tool execution mapped in 3D"
        />
      </div>

      {/* Live Telemetry & System Gauges */}
      <div className="glass-elevated space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-white">
              <Network className="h-4 w-4 text-cyan-300" />
              Live Telemetry &amp; System Gauges
            </h3>
            <p className="text-xs text-slate-400">
              Real-time host telemetry, latency (1,200 ms p50 target), tool usage, and ROE attack surface.
            </p>
          </div>
          <button
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-indigo-500"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {data && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="glass-panel rounded-xl p-3 text-xs">
              <div className="flex items-center justify-between text-slate-400">
                <span>Host RAM</span>
                <Cpu className="h-3.5 w-3.5 text-indigo-400" />
              </div>
              <p className="mt-1 text-lg font-bold text-white">{data.system.memoryUsedPct}%</p>
              <p className="text-[10px] text-slate-500">Total {data.system.totalMemGb} GB</p>
            </div>
            <div className="glass-panel rounded-xl p-3 text-xs">
              <span className="text-slate-400">1m Load Avg</span>
              <p className="mt-1 text-lg font-bold text-white">{data.system.loadAvg1m}</p>
              <p className="text-[10px] text-slate-500">{data.system.platform}</p>
            </div>
            <div className="glass-panel rounded-xl p-3 text-xs">
              <span className="text-slate-400">Digitalised Docs</span>
              <p className="mt-1 text-lg font-bold text-cyan-300">{data.counts.digitalisedDocs}</p>
              <p className="text-[10px] text-slate-500">KB Docs: {data.counts.kbDocs}</p>
            </div>
            <div className="glass-panel rounded-xl p-3 text-xs">
              <span className="text-slate-400">Memory Nodes</span>
              <p className="mt-1 text-lg font-bold text-emerald-300">{data.counts.memories}</p>
              <p className="text-[10px] text-slate-500">Messages: {data.counts.messages}</p>
            </div>
            <div className="glass-panel rounded-xl p-3 text-xs">
              <span className="text-slate-400">Registry Tools</span>
              <p className="mt-1 text-lg font-bold text-amber-300">{data.counts.toolDescriptors}</p>
              <p className="text-[10px] text-slate-500">Jobs: {data.counts.agentJobs}</p>
            </div>
          </div>
        )}
      </div>

      {/* Latency & Tool Execution Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="glass-panel space-y-3 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-white">Response Latency Telemetry (ms)</h4>
            <Activity className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            {!data || data.latencySeries.length === 0 ? (
              <p className="py-12 text-center text-xs text-slate-500">
                Send a chat message to plot live latency samples.
              </p>
            ) : (
              <svg viewBox="0 0 400 140" className="h-40 w-full">
                {/* 1200ms target budget line */}
                <line
                  x1={0}
                  y1={130 - (1200 / maxLatency) * 110}
                  x2={400}
                  y2={130 - (1200 / maxLatency) * 110}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  strokeWidth={1}
                />
                <text
                  x={6}
                  y={Math.max(12, 126 - (1200 / maxLatency) * 110)}
                  fill="#f59e0b"
                  fontSize="9"
                >
                  1200 ms budget
                </text>
                {data.latencySeries.map((pt, idx) => {
                  const barW = Math.max(8, Math.floor(360 / Math.max(1, data.latencySeries.length)) - 4);
                  const x = 16 + idx * (barW + 4);
                  const h = Math.max(4, Math.round((pt.ms / maxLatency) * 110));
                  return (
                    <g key={pt.idx}>
                      <rect
                        x={x}
                        y={130 - h}
                        width={barW}
                        height={h}
                        rx={3}
                        fill={pt.ms <= 1200 ? '#10b981' : '#6366f1'}
                      />
                      <text x={x + barW / 2} y={125 - h} textAnchor="middle" fill="#cbd5e1" fontSize="8">
                        {pt.ms}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>
        </div>

        <div className="glass-panel space-y-3 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-white">Tool Execution &amp; Permission Tiers</h4>
            <Wrench className="h-4 w-4 text-indigo-400" />
          </div>
          {!data || data.toolBreakdown.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">
              No tool calls audited yet. Run tools from Chat or Tools console.
            </p>
          ) : (
            <div className="space-y-2">
              {data.toolBreakdown.slice(0, 8).map((t) => (
                <div key={t.tool} className="space-y-1 text-xs">
                  <div className="flex justify-between text-slate-300">
                    <span>{t.tool}</span>
                    <span>{t.count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-indigo-500"
                      style={{ width: `${Math.round((t.count / maxToolCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {data && (
            <div className="flex gap-2 border-t border-slate-800 pt-2">
              {data.tierBreakdown.map((tb) => (
                <span key={tb.tier} className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300">
                  {tb.tier}: <strong className="text-white">{tb.count}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ROE & Security Attack-Surface Topology Graph */}
      <div className="glass-panel space-y-3 rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-sm font-semibold text-white">Security Attack-Surface &amp; ROE Topology</h4>
            <p className="text-xs text-slate-400">
              Visual mapping of active Rules-of-Engagement targets and recent audited probes.
            </p>
          </div>
          <Shield className="h-4 w-4 text-amber-400" />
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          {!data || (data.roeScopes.length === 0 && data.recentSecurityAudits.length === 0) ? (
            <p className="py-10 text-center text-xs text-slate-500">
              Add an ROE scope or run a security connector to visualize target topology.
            </p>
          ) : (
            <svg viewBox="0 0 680 220" className="h-56 w-full">
              <circle cx={340} cy={110} r={22} fill="#1e293b" stroke="#f59e0b" strokeWidth={2} />
              <text x={340} y={114} textAnchor="middle" fill="#fef3c7" fontSize="9" fontWeight="700">
                ROE GATE
              </text>

              {data.roeScopes.flatMap((s) => s.targets).slice(0, 6).map((target, idx, arr) => {
                const angle = (idx / Math.max(1, arr.length)) * Math.PI - Math.PI / 2;
                const x = 140 + Math.cos(angle) * 40;
                const y = 35 + idx * 30;
                return (
                  <g key={`roe-${target}-${idx}`}>
                    <line x1={318} y1={110} x2={x + 60} y2={y} stroke="#10b981" strokeOpacity={0.5} />
                    <rect x={x - 50} y={y - 12} width={115} height={24} rx={8} fill="#064e3b" stroke="#10b981" />
                    <text x={x + 7} y={y + 4} textAnchor="middle" fill="#d1fae5" fontSize="9">
                      {target.slice(0, 18)}
                    </text>
                  </g>
                );
              })}

              {data.recentSecurityAudits.slice(0, 6).map((aud, idx) => {
                const x = 520;
                const y = 35 + idx * 30;
                const stroke = aud.inScope ? '#22d3ee' : '#f43f5e';
                return (
                  <g key={`aud-${idx}`}>
                    <line x1={362} y1={110} x2={x - 60} y2={y} stroke={stroke} strokeOpacity={0.5} />
                    <rect x={x - 60} y={y - 12} width={190} height={24} rx={8} fill="#0f172a" stroke={stroke} />
                    <text x={x + 35} y={y + 4} textAnchor="middle" fill="#e2e8f0" fontSize="9">
                      [{aud.badge}] {aud.action.replace('connector:', '')}: {aud.target.slice(0, 14)}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
