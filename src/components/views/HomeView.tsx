'use client';

import {
  Activity,
  Bot,
  BrainCircuit,
  Cpu,
  Database,
  Fan,
  Lightbulb,
  MessageSquare,
  Mic,
  ShieldAlert,
  Thermometer,
  Wrench,
} from 'lucide-react';
import type { AuraSettings, SmartDevice } from '@/lib/types';

export interface AuraStats {
  model: string;
  llmProvider: string;
  mode: string;
  toolCount: number;
  securityConnectorCount: number;
  memoryCount: number;
  kbDocCount: number;
  deviceCount: number;
  voiceProfileCount: number;
  activeRoeCount: number;
  unreadNotifications: number;
  avgLatencyMs: number;
}

const ECOSYSTEM_MAP = [
  { name: 'ULTRON-V2 (HF)', role: 'Offline Security Brain (Ollama)', status: 'Slot Ready' },
  { name: 'TerraRoot3 / OpenUltron', role: 'Desktop Execution Peer (MCP)', status: 'Contract Ready' },
  { name: 'thiruking / ultron-voice', role: 'Desktop Voice Front-End Pattern', status: 'Aligned' },
  { name: 'open-tool / ultron', role: 'Android/Compose UI Test Harness', status: 'Phase 4 Target' },
  { name: 'Maya AI (getmaya.online)', role: 'Omni-Device & 750-Tool Benchmark', status: 'Eval Rubric' },
  { name: 'PentestGPT / WhiteRabbitNeo', role: 'PTES Methodology & Alt Brain', status: 'Reference' },
];

const QUICK_PROMPTS = [
  { label: 'Current Time', prompt: 'What time is it right now?' },
  { label: 'Remember Preference', prompt: 'Remember that I prefer tea over coffee and deploy on Tuesdays at 6 pm IST' },
  { label: 'Control Bedroom Fan', prompt: 'Turn on the bedroom fan' },
  { label: 'Schedule Reminder', prompt: 'Remind me in 10m to rotate the API keys' },
  { label: 'Security Code Review', prompt: 'Review this code for security issues: const sql = "SELECT * FROM users WHERE id=" + req.query.id; eval(req.body.code);' },
  { label: 'arXiv Research', prompt: 'Search arXiv for recent retrieval augmented generation papers and summarize the key ideas.' },
  { label: 'Secret Scan', prompt: 'Run a secret scan of the workspace and report any leaked credentials.' },
  { label: 'Threat Model', prompt: 'Threat model a Next.js web app with Postgres, OAuth login, and an LLM agent with tool access.' },
];

export default function HomeView({
  stats,
  settings,
  devices,
  onNavigate,
  onQuickPrompt,
  onToggleDevice,
}: {
  stats: AuraStats | null;
  settings: AuraSettings;
  devices: SmartDevice[];
  onNavigate: (view: string) => void;
  onQuickPrompt: (prompt: string) => void;
  onToggleDevice: (deviceId: string) => void;
}) {
  return (
    <div className="space-y-6">
      <div className="glass-elevated rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-widest text-indigo-400">
              Autonomous Universal Reasoning Assistant
            </p>
            <h2 className="mt-1 text-2xl font-semibold text-white">
              One assistant, everywhere, with manners.
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-400">
              Merging OpenUltron local-first voice intelligence with Maya-class living memory, grounded
              RAG, background agents, Voice Vault identity, and an ROE-gated Security Workbench.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => onNavigate('chat')}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
            >
              <MessageSquare className="h-4 w-4" />
              Open Chat
            </button>
            <button
              onClick={() => onNavigate('voice')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-indigo-500/60"
            >
              <Mic className="h-4 w-4 text-indigo-400" />
              Voice Loop
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="glass-panel rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Active Brain</span>
              <Cpu className="h-4 w-4 text-indigo-400" />
            </div>
            <p className="mt-2 truncate text-sm font-semibold text-white">{stats?.model || 'Loading...'}</p>
            <p className="mt-1 text-xs text-slate-400">Mode: {settings.mode}</p>
          </div>

          <div className="glass-panel rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Avg Latency</span>
              <Activity className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-lg font-semibold text-white">
              {stats?.avgLatencyMs ? `${stats.avgLatencyMs} ms` : 'Ready'}
            </p>
            <p className="mt-1 text-xs text-slate-400">Target p50 &lt;= 1.2 s</p>
          </div>

          <div className="glass-panel rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Memory &amp; KB</span>
              <BrainCircuit className="h-4 w-4 text-cyan-400" />
            </div>
            <p className="mt-2 text-lg font-semibold text-white">
              {stats?.memoryCount ?? 0} nodes / {stats?.kbDocCount ?? 0} docs
            </p>
            <p className="mt-1 text-xs text-slate-400">User-owned &amp; citable</p>
          </div>

          <div className="glass-panel rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Tools &amp; ROE</span>
              <Wrench className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-2 text-lg font-semibold text-white">
              {stats?.toolCount ?? 11} tools / {stats?.securityConnectorCount ?? 12} adapters
            </p>
            <p className="mt-1 text-xs text-slate-400">{stats?.activeRoeCount ?? 0} active ROE scope(s)</p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Signature Flows (One-Click Demo)</h3>
            <Bot className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q.label}
                onClick={() => onQuickPrompt(q.prompt)}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-left transition hover:border-indigo-500/50 hover:bg-slate-800/70"
              >
                <p className="text-xs font-semibold text-indigo-300">{q.label}</p>
                <p className="mt-1 line-clamp-2 text-xs text-slate-400">{q.prompt}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Smart-Home Bridge (Virtual Devices)</h3>
            <Database className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-4 space-y-2">
            {devices.map((d) => {
              const isOn = Boolean(d.state.power);
              const Icon = d.capability === 'fan' ? Fan : d.capability === 'thermostat' ? Thermometer : Lightbulb;
              return (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2.5"
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`h-4 w-4 ${isOn ? 'text-emerald-400' : 'text-slate-500'}`} />
                    <div>
                      <p className="text-sm font-medium text-slate-200">{d.name}</p>
                      <p className="text-xs text-slate-400">
                        {d.room} &middot; {JSON.stringify(d.state)}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => onToggleDevice(d.id)}
                    className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                      isOn
                        ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {isOn ? 'ON' : 'OFF'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Ecosystem Collaboration Contracts</h3>
            <p className="text-xs text-slate-400">
              Documented interfaces with zero overstated live dependencies in prototype mode.
            </p>
          </div>
          <ShieldAlert className="h-4 w-4 text-slate-400" />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ECOSYSTEM_MAP.map((item) => (
            <div key={item.name} className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">{item.name}</span>
                <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                  {item.status}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">{item.role}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
