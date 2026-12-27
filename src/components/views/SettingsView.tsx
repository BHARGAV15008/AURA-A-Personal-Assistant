'use client';

import { useEffect, useState } from 'react';
import { authHeaders } from '@/lib/client-auth';
import {
  Camera,
  CheckCircle2,
  Cpu,
  Eye,
  Key,
  LogOut,
  Monitor,
  MousePointer2,
  RefreshCw,
  RotateCcw,
  Settings2,
  Shield,
  Sparkles,
  Trash2,
  User,
  Zap,
} from 'lucide-react';
import type {
  ActionReceipt,
  AgentMode,
  AuraLanguage,
  AuraSettings,
  AuraUser,
  PersonaTone,
  PlanTier,
  QuotaSnapshot,
} from '@/lib/types';

interface DesktopInfo {
  summary: string;
  capabilities: {
    platform: string;
    sessionType: string;
    desktop: string;
    tools: Record<string, boolean>;
    features: Record<string, boolean>;
    notes: string[];
  };
  vision: { cloudProviders: string[]; localConfigured: boolean };
  system: {
    hostname: string;
    cpuCount: number;
    memUsedPct: number;
    memFreeGb: number;
    uptimeMin: number;
    diskFreeGb: number | null;
    diskUsedPct: number | null;
  };
  desktopApps: Array<{ id: string; name: string }>;
}

interface ApiTokenItem {
  id: string;
  label: string;
  prefix: string;
  revoked: boolean;
  createdAt: string;
}

export default function SettingsView({
  settings,
  onUpdateSettings,
}: {
  settings: AuraSettings;
  onUpdateSettings: (patch: Partial<AuraSettings>) => Promise<void>;
}) {
  const [wakeWord, setWakeWord] = useState(settings.wakeWord);
  const [customAiBaseUrl, setCustomAiBaseUrl] = useState(settings.customAiBaseUrl || '');
  const [customAiModel, setCustomAiModel] = useState(settings.customAiModel || '');
  const [customAiApiKey, setCustomAiApiKey] = useState(settings.customAiApiKey || '');
  const [saved, setSaved] = useState(false);

  // Auth, quotas & tokens
  const [user, setUser] = useState<AuraUser | null>(null);
  const [quotas, setQuotas] = useState<QuotaSnapshot | null>(null);
  const [tokens, setTokens] = useState<ApiTokenItem[]>([]);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [tokenLabel, setTokenLabel] = useState('OpenUltron Desktop');
  const [issuedSecret, setIssuedSecret] = useState<string | null>(null);
  const [authMsg, setAuthMsg] = useState<string | null>(null);

  // Action receipts
  const [receipts, setReceipts] = useState<ActionReceipt[]>([]);
  const [receiptMsg, setReceiptMsg] = useState<string | null>(null);

  // OpenUltron desktop bridge / instant commands
  const [desktop, setDesktop] = useState<DesktopInfo | null>(null);
  const [desktopError, setDesktopError] = useState<string | null>(null);
  const [instantResult, setInstantResult] = useState<string | null>(null);
  const [instantBusy, setInstantBusy] = useState(false);

  const loadDesktop = async (force = false) => {
    setDesktopError(null);
    try {
      const res = await fetch(force ? '/api/system/desktop' : '/api/system/desktop');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setDesktop((await res.json()) as DesktopInfo);
    } catch (err) {
      setDesktopError(err instanceof Error ? err.message : 'Unable to load desktop bridge.');
    }
  };

  const runInstantTest = async (text: string) => {
    if (instantBusy) return;
    setInstantBusy(true);
    setInstantResult(null);
    try {
      const res = await fetch('/api/instant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ text }),
      });
      const json = (await res.json()) as { matched?: boolean; reply?: string; error?: string };
      setInstantResult(json.reply || json.error || (json.matched ? 'Done.' : 'Not an instant command.'));
    } catch (err) {
      setInstantResult(err instanceof Error ? err.message : 'Instant command failed.');
    } finally {
      setInstantBusy(false);
      void loadDesktop();
    }
  };

  useEffect(() => {
    void loadDesktop();
  }, []);

  const loadAccountAndReceipts = async () => {
    const [aRes, rRes] = await Promise.all([fetch('/api/auth'), fetch('/api/receipts')]);
    if (aRes.ok) {
      const aj = (await aRes.json()) as {
        user: AuraUser | null;
        quotas: QuotaSnapshot;
        tokens: ApiTokenItem[];
      };
      setUser(aj.user);
      setQuotas(aj.quotas);
      setTokens(aj.tokens || []);
    }
    if (rRes.ok) {
      const rj = (await rRes.json()) as { receipts: ActionReceipt[] };
      setReceipts(rj.receipts || []);
    }
  };

  useEffect(() => {
    void loadAccountAndReceipts();
  }, []);

  const savePatch = async (patch: Partial<AuraSettings>) => {
    await onUpdateSettings(patch);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  const submitAuth = async () => {
    setAuthMsg(null);
    const res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: authMode, email, password, displayName }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setAuthMsg(json.error || 'Authentication failed.');
      return;
    }
    setPassword('');
    setAuthMsg(authMode === 'register' ? 'Account created and signed in.' : 'Signed in.');
    await loadAccountAndReceipts();
  };

  const logout = async () => {
    await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    });
    setIssuedSecret(null);
    await loadAccountAndReceipts();
  };

  const issueToken = async () => {
    const res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'issueToken', label: tokenLabel }),
    });
    const json = (await res.json()) as { issued?: { token: string }; error?: string };
    if (res.ok && json.issued) {
      setIssuedSecret(json.issued.token);
      await loadAccountAndReceipts();
    } else {
      setAuthMsg(json.error || 'Unable to issue token.');
    }
  };

  const undoReceipt = async (id: string) => {
    const res = await fetch('/api/receipts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const json = (await res.json()) as { message?: string };
    setReceiptMsg(json.message || 'Updated receipt.');
    await loadAccountAndReceipts();
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="glass-elevated rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">Persona, Voice &amp; Model Gateway</h3>
            <p className="text-xs text-slate-400">
              All settings persist in SQLite and govern chat, voice loop, and security mode.
            </p>
          </div>
          {saved ? (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Saved
            </span>
          ) : (
            <Settings2 className="h-4 w-4 text-indigo-400" />
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-400">Agent Mode</label>
            <select
              value={settings.mode}
              onChange={(e) => void savePatch({ mode: e.target.value as AgentMode })}
              className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="general">General Companion</option>
              <option value="developer">Coding / Senior Software Engineer</option>
              <option value="researcher">Researcher (AI/ML &amp; Science)</option>
              <option value="aiml">AI/ML Engineer</option>
              <option value="projects">Project Manager / Technical Program Lead</option>
              <option value="security">Cybersecurity &amp; Ethical Hacking (ROE-gated)</option>
              <option value="pentest">Penetration Tester (ROE-gated)</option>
              <option value="monitoring">Monitoring &amp; Observability / SRE</option>
              <option value="forensics">Digital Forensics &amp; Incident Response</option>
              <option value="ethicalhacking">Ethical Hacking (ROE-gated)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">Persona Tone</label>
            <select
              value={settings.tone}
              onChange={(e) => void savePatch({ tone: e.target.value as PersonaTone })}
              className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="friendly">Friendly (Warm &amp; Concise)</option>
              <option value="formal">Formal (Composed &amp; Direct)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">Language Register</label>
            <select
              value={settings.language}
              onChange={(e) => void savePatch({ language: e.target.value as AuraLanguage })}
              className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="en">English (en)</option>
              <option value="hi">Hindi (hi)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">Model Gateway Provider</label>
            <select
              value={settings.llmProvider}
              onChange={(e) =>
                void savePatch({ llmProvider: e.target.value as AuraSettings['llmProvider'] })
              }
              className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="auto">Auto (Any AI Key / Ollama -&gt; Saved+Global Memory -&gt; Web)</option>
              <option value="glm">GLM-4.6 (Z.ai)</option>
              <option value="openai">OpenAI (gpt-4o-mini)</option>
              <option value="gemini">Google Gemini (OpenAI-compatible)</option>
              <option value="openrouter">OpenRouter (Any Model)</option>
              <option value="groq">Groq (GPT-OSS 120B)</option>
              <option value="nvidia">NVIDIA NIM (Nemotron)</option>
              <option value="anthropic">Anthropic / Claude (custom gateway supported)</option>
              <option value="ollama">Ollama (Local Offline Model)</option>
              <option value="custom">Custom OpenAI-Compatible Endpoint</option>
              <option value="local">Local Memory + Tools Only (No Web/AI)</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 border-t border-slate-800 pt-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-400">Custom AI Base URL (Optional)</label>
            <input
              value={customAiBaseUrl}
              onChange={(e) => setCustomAiBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
              className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400">Model Name (Optional)</label>
            <input
              value={customAiModel}
              onChange={(e) => setCustomAiModel(e.target.value)}
              placeholder="gpt-4o-mini / gemini-2.5-flash"
              className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400">AI API Key (Stored Locally)</label>
            <div className="mt-1.5 flex gap-2">
              <input
                type="password"
                value={customAiApiKey}
                onChange={(e) => setCustomAiApiKey(e.target.value)}
                placeholder="sk-... or AIza..."
                className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <button
                onClick={() =>
                  void savePatch({ customAiBaseUrl, customAiModel, customAiApiKey })
                }
                className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-500"
              >
                Save AI
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 border-t border-slate-800 pt-4">
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-medium text-slate-400">Wake Word</label>
            <input
              value={wakeWord}
              onChange={(e) => setWakeWord(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <button
            onClick={() => void savePatch({ wakeWord })}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            Update Wake Word
          </button>

          <label className="flex items-center gap-2 pb-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={settings.autoSpeak}
              onChange={(e) => void savePatch({ autoSpeak: e.target.checked })}
            />
            Auto-speak voice replies
          </label>
        </div>
      </div>

      {/* OpenUltron core look, instant commands & desktop bridge */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Monitor className="h-4 w-4 text-indigo-400" />
              OpenUltron Look, Instant Commands &amp; Desktop Bridge
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Deterministic fast path (no AI call) for time, volume, media, brightness, clipboard,
              screenshots, screen look, lock, apps and system checks — plus the Sentinel humanoid core.
            </p>
          </div>
          <button
            onClick={() => void loadDesktop()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:border-indigo-500/50 hover:text-indigo-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              Voice HUD core look
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(['orb', 'humanoid'] as const).map((look) => (
                <button
                  key={look}
                  onClick={() => void savePatch({ orbStyle: look })}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                    settings.orbStyle === look
                      ? 'border-indigo-500/60 bg-indigo-600/25 text-indigo-100'
                      : 'border-slate-800 bg-slate-950/50 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {look === 'orb' ? 'Neural Orb' : 'Sentinel Humanoid'}
                  <span className="mt-0.5 block text-[10px] font-normal text-slate-400">
                    {look === 'orb' ? 'AURA default particle orb' : 'OpenUltron hologram bust'}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              Instant command fast path
            </p>
            <label className="mt-2 flex items-start gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={settings.instantCommands !== false}
                onChange={(e) => void savePatch({ instantCommands: e.target.checked })}
                className="mt-0.5"
              />
              <span>
                Answer repeated desktop/time/media phrases deterministically before the AI loop.
                <span className="mt-0.5 block text-[10px] text-slate-500">
                  Examples: &ldquo;what&rsquo;s the time&rdquo;, &ldquo;set volume to 30%&rdquo;,
                  &ldquo;lock my screen&rdquo;, &ldquo;what&rsquo;s on my screen&rdquo;,
                  &ldquo;open github.com&rdquo;, &ldquo;humanoid mode&rdquo;.
                </span>
              </span>
            </label>
          </div>
        </div>

        {desktopError && (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {desktopError}
          </p>
        )}

        {desktop && (
          <>
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span className="font-medium text-slate-200">{desktop.summary}</span>
                <span>
                  {desktop.capabilities.platform} / {desktop.capabilities.sessionType} /{' '}
                  {desktop.capabilities.desktop}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {Object.entries(desktop.capabilities.features).map(([key, value]) => (
                  <span
                    key={key}
                    title={`${key}: ${value ? 'available' : 'unavailable'}`}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
                      value
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-slate-800 text-slate-500'
                    }`}
                  >
                    {key}
                  </span>
                ))}
              </div>
              {desktop.capabilities.notes.length > 0 && (
                <ul className="mt-2 space-y-1 text-[11px] text-slate-400">
                  {desktop.capabilities.notes.map((note) => (
                    <li key={note} className="flex gap-1.5">
                      <span className="text-slate-600">•</span>
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <Eye className="h-3.5 w-3.5 text-rose-400" />
                  Vision providers
                </p>
                <p className="mt-2">
                  Local Ollama:{' '}
                  <span className={desktop.vision.localConfigured ? 'text-emerald-300' : 'text-slate-500'}>
                    {desktop.vision.localConfigured ? 'configured' : 'not available'}
                  </span>
                </p>
                <p className="mt-1 break-words">
                  Cloud chain:{' '}
                  <span className={desktop.vision.cloudProviders.length ? 'text-slate-200' : 'text-slate-500'}>
                    {desktop.vision.cloudProviders.length
                      ? desktop.vision.cloudProviders.join(' → ')
                      : 'no vision keys configured'}
                  </span>
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Camera className="h-3 w-3" />
                  One frame per question; never recorded or saved.
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <Cpu className="h-3.5 w-3.5 text-indigo-400" />
                  Quick instant tests
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[
                    ['System check', 'system check'],
                    ['Take screenshot', 'take a screenshot'],
                    ["What's on my screen", "what's on my screen"],
                    ["What's the time", "what's the time"],
                  ].map(([label, text]) => (
                    <button
                      key={text}
                      onClick={() => void runInstantTest(text)}
                      disabled={instantBusy}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-indigo-500/50 hover:text-indigo-200 disabled:opacity-50"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {instantResult && (
                  <p className="mt-2 max-h-24 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950/60 px-2.5 py-2 text-[11px] text-slate-200">
                    {instantResult}
                  </p>
                )}
                <p className="mt-2 text-[10px] text-slate-500">
                  {desktop.desktopApps.length} desktop app entries discovered · system {desktop.system.hostname}
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <MousePointer2 className="h-3.5 w-3.5 text-violet-400" />
                  Window focus &amp; fullscreen
                </p>
                <label className="mt-2 flex items-start gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={settings.autoFocusWindows !== false}
                    onChange={(e) => void savePatch({ autoFocusWindows: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>
                    Auto-focus windows on OS click
                    <span className="mt-0.5 block text-[10px] text-slate-500">
                      When clicking a window in Windows/System views, actually focus it on the desktop (swaymsg). Off = select only in AURA.
                    </span>
                  </span>
                </label>
                <label className="mt-2 flex items-start gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={settings.fullscreenMode === true}
                    onChange={(e) => void savePatch({ fullscreenMode: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>
                    Fullscreen system control
                    <span className="mt-0.5 block text-[10px] text-slate-500">
                      Launch System Control in fullscreen kiosk mode for visual desktop management.
                    </span>
                  </span>
                </label>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Multi-User Auth, Tier Quotas & API Tokens */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Identity, Quotas &amp; API Tokens</h3>
              <p className="text-xs text-slate-400">
                HMAC-SHA256 JWT sessions (15 min TTL) + Pro bearer tokens.
              </p>
            </div>
            <User className="h-4 w-4 text-indigo-400" />
          </div>

          {user ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
                <div>
                  <p className="font-semibold text-white">{user.displayName}</p>
                  <p className="text-[11px] text-emerald-300">
                    {user.email} &middot; Plan: {user.tier.toUpperCase()}
                  </p>
                </div>
                <button
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white"
                >
                  <LogOut className="h-3 w-3" />
                  Sign out
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400">Plan Tier:</span>
                {(['free', 'plus', 'pro'] as PlanTier[]).map((t) => (
                  <button
                    key={t}
                    onClick={async () => {
                      await fetch('/api/auth', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'setTier', tier: t }),
                      });
                      await loadAccountAndReceipts();
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] uppercase ${
                      user.tier === t ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  value={tokenLabel}
                  onChange={(e) => setTokenLabel(e.target.value)}
                  placeholder="Token label"
                  className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-white"
                />
                <button
                  onClick={() => void issueToken()}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white"
                >
                  <Key className="h-3 w-3" />
                  Issue Token
                </button>
              </div>

              {issuedSecret && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 font-mono text-[11px] text-amber-200 break-all">
                  Copy once: {issuedSecret}
                </div>
              )}

              {tokens.map((tk) => (
                <div
                  key={tk.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-1.5 text-xs"
                >
                  <span className={tk.revoked ? 'line-through text-slate-500' : 'text-slate-200'}>
                    {tk.label} ({tk.prefix}...)
                  </span>
                  {!tk.revoked && (
                    <button
                      onClick={async () => {
                        await fetch('/api/auth', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ action: 'revokeToken', tokenId: tk.id }),
                        });
                        await loadAccountAndReceipts();
                      }}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex gap-2 text-xs">
                <button
                  onClick={() => setAuthMode('login')}
                  className={`rounded-lg px-3 py-1 ${authMode === 'login' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'}`}
                >
                  Sign In
                </button>
                <button
                  onClick={() => setAuthMode('register')}
                  className={`rounded-lg px-3 py-1 ${authMode === 'register' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400'}`}
                >
                  Register
                </button>
              </div>
              {authMode === 'register' && (
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Display name"
                  className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
                />
              )}
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 8 chars)"
                className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <button
                onClick={() => void submitAuth()}
                className="w-full rounded-xl bg-indigo-600 py-2 text-xs font-medium text-white hover:bg-indigo-500"
              >
                {authMode === 'register' ? 'Create Account' : 'Sign In'}
              </button>
              {authMsg && <p className="text-xs text-indigo-300">{authMsg}</p>}
            </div>
          )}

          {quotas && (
            <div className="border-t border-slate-800 pt-3 text-xs space-y-1 text-slate-300">
              <p className="font-semibold text-white">Daily Quotas ({quotas.tier.toUpperCase()})</p>
              <p>Chat turns: {quotas.dailyChatUsed} / {quotas.dailyChatLimit}</p>
              <p>Background agents: {quotas.dailyAgentUsed} / {quotas.dailyAgentLimit}</p>
              <p>Voice minutes: {quotas.dailyVoiceMinUsed} / {quotas.dailyVoiceMinLimit} min</p>
            </div>
          )}
        </div>

        {/* Action Receipts & 24h Reversible Undo */}
        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Action Receipts (24h Undo Window)</h3>
              <p className="text-xs text-slate-400">
                State-changing tools record reversible receipts for safe rollback.
              </p>
            </div>
            <Shield className="h-4 w-4 text-emerald-400" />
          </div>

          {receiptMsg && <p className="text-xs text-emerald-300">{receiptMsg}</p>}

          <div className="max-h-72 space-y-2 overflow-y-auto">
            {receipts.length === 0 ? (
              <p className="text-xs text-slate-500">
                No action receipts recorded yet. Toggle a device, save a memory, or set a reminder.
              </p>
            ) : (
              receipts.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">
                      {r.tool} <span className="text-[10px] text-slate-400">(T{r.tier})</span>
                    </p>
                    <p className="truncate text-[11px] text-slate-400">{r.argsSummary}</p>
                  </div>
                  {r.status === 'undone' ? (
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
                      Undone
                    </span>
                  ) : (
                    <button
                      onClick={() => void undoReceipt(r.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] text-amber-300 hover:bg-amber-500/30"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Undo
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-5 space-y-3 text-xs text-slate-400">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold text-white">Privacy, DPDP Portability &amp; INR Billing</p>
            <p>
              Voice audio is discarded unless enrolled. Output scanning scrubs API keys, bearer tokens,
              and private keys before chat/TTS output.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/privacy"
              download="aura-dpdp-export.json"
              className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
            >
              Export DPDP JSON
            </a>
            <button
              onClick={async () => {
                const res = await fetch('/api/billing', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ plan: 'plus' }),
                });
                const json = (await res.json()) as { orderId?: string };
                setAuthMsg(`Razorpay Plus order ready: ${json.orderId || 'created'} (Rs 499/mo)`);
                await loadAccountAndReceipts();
              }}
              className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/20"
            >
              Upgrade Plus (Rs 499/mo)
            </button>
            <button
              onClick={async () => {
                await fetch('/api/privacy', { method: 'DELETE' });
                setAuthMsg('One-tap DPDP data purge completed.');
                await loadAccountAndReceipts();
              }}
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
            >
              Purge Account &amp; Data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
