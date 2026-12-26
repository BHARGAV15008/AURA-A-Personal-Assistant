'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { authHeaders } from '@/lib/client-auth';
import { speakViaTts, stopAllSpeech } from '@/lib/client-tts';
import {
  CheckCircle2,
  FileText,
  Loader2,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Wrench,
  Zap,
} from 'lucide-react';
import type { AgentMode, AuraLanguage, AuraSettings, KbSearchHit, PersonaTone } from '@/lib/types';
import MarkdownMessage from '@/components/MarkdownMessage';
import AuraCore from '@/components/AuraCore';
import type { AuraOrbState } from '@/components/AuraOrb';
import TaskScanPanel, { type TaskStep } from '@/components/TaskScanPanel';

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: Array<{ name: string; args: Record<string, unknown>; result?: unknown }>;
  citations?: KbSearchHit[];
  latencyMs?: number | null;
  instant?: boolean;
}

const MODES: Array<{ id: AgentMode; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'developer', label: 'Coding' },
  { id: 'researcher', label: 'Research' },
  { id: 'aiml', label: 'AI/ML' },
  { id: 'projects', label: 'Projects' },
  { id: 'security', label: 'Cyber' },
  { id: 'pentest', label: 'Pen-test' },
  { id: 'monitoring', label: 'Monitoring' },
  { id: 'forensics', label: 'Forensics' },
  { id: 'ethicalhacking', label: 'Ethical Hacking' },
];

function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' code block ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function ChatView({
  settings,
  onUpdateSettings,
  pendingPrompt,
  onConsumePendingPrompt,
  onRefreshStats,
  onOpenView,
}: {
  settings: AuraSettings;
  onUpdateSettings: (patch: Partial<AuraSettings>) => Promise<void>;
  pendingPrompt: string | null;
  onConsumePendingPrompt: () => void;
  onRefreshStats: () => void;
  onOpenView?: (view: string, opts?: { vision?: boolean }) => void;
}) {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [tier2Confirm, setTier2Confirm] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadHistory = async () => {
    const res = await fetch('/api/chat?sessionId=default');
    if (res.ok) {
      const json = (await res.json()) as { messages: ChatMessageItem[] };
      setMessages(json.messages || []);
    }
  };

  useEffect(() => {
    void loadHistory();
    return () => {
      stopAllSpeech();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  useEffect(() => {
    if (pendingPrompt) {
      onConsumePendingPrompt();
      void sendMessage(pendingPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  const stopSpeaking = () => {
    stopAllSpeech();
    setSpeakingId(null);
  };

  const speakMessage = (m: ChatMessageItem) => {
    if (typeof window === 'undefined') return;
    stopAllSpeech();
    if (speakingId === m.id) {
      setSpeakingId(null);
      return;
    }
    const spoken = stripMarkdown(m.content).slice(0, 4000);
    if (!spoken) return;
    setSpeakingId(m.id);
    // Server TTS audio first (espeak-ng / Groq Orpheus), Web Speech fallback.
    speakViaTts(spoken, {
      language: settings.language,
      tone: settings.tone,
      profileId: settings.activeVoiceProfileId,
      voiceId: settings.internetVoiceId || undefined,
      voiceProvider: settings.internetVoiceProvider,
      onEnd: () => setSpeakingId((current) => (current === m.id ? null : current)),
    });
  };

  const needsTier2Confirm = (text: string) => {
    return /\b(delete\s+all|wipe\s+memory|send\s+email|send\s+message|transfer\s+money|pay\s+)\b|\bpress\s+(?:ctrl|alt|shift|super|meta|cmd|win)\b|\btype\s+["'].+["']\s+(?:into|in)\b|\bdesktop_action\b/i.test(
      text
    );
  };

  const applyInstantAction = (action: unknown) => {
    if (!action || typeof action !== 'object') return;
    const a = action as { type?: string; look?: 'orb' | 'humanoid'; view?: string; vision?: boolean };
    if (a.type === 'setLook' && (a.look === 'orb' || a.look === 'humanoid')) {
      void onUpdateSettings({ orbStyle: a.look });
    }
    if (a.type === 'openView' && typeof a.view === 'string') {
      onOpenView?.(a.view, { vision: Boolean(a.vision) });
    }
  };

  const sendMessage = async (rawText?: string, bypassConfirm = false) => {
    const text = (rawText ?? input).trim();
    if (!text || streaming) return;

    if (!bypassConfirm && needsTier2Confirm(text)) {
      setTier2Confirm(text);
      return;
    }
    setTier2Confirm(null);
    if (!rawText) setInput('');
    stopSpeaking();

    const userMsg: ChatMessageItem = { id: `u-${Date.now()}`, role: 'user', content: text };
    const assistantId = `a-${Date.now()}`;
    const assistantMsg: ChatMessageItem = {
      id: assistantId,
      role: 'assistant',
      content: '',
      toolCalls: [],
      citations: [],
      latencyMs: null,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setStreaming(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ message: text, sessionId: 'default', settings }),
      });

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Stream unavailable');
      const decoder = new TextDecoder();
      let buffer = '';
      let fullReply = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const eventLine = frame.split('\n').find((l) => l.startsWith('event: '));
          const dataLine = frame.split('\n').find((l) => l.startsWith('data: '));
          if (!eventLine || !dataLine) continue;
          const ev = eventLine.slice(7).trim();
          const data = JSON.parse(dataLine.slice(6)) as Record<string, unknown>;

          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== assistantId) return m;
              if (ev === 'token') {
                fullReply += String(data.delta ?? '');
                return { ...m, content: m.content + String(data.delta ?? '') };
              }
              if (ev === 'tool_call') {
                return {
                  ...m,
                  toolCalls: [
                    ...(m.toolCalls || []),
                    { name: String(data.name), args: (data.args as Record<string, unknown>) || {} },
                  ],
                };
              }
              if (ev === 'tool_result') {
                const updated = [...(m.toolCalls || [])];
                const idx = updated.findLastIndex((t) => t.name === String(data.name) && t.result === undefined);
                if (idx >= 0) updated[idx] = { ...updated[idx], result: data.result };
                return { ...m, toolCalls: updated };
              }
              if (ev === 'citation') {
                return { ...m, citations: (data.hits as KbSearchHit[]) || [] };
              }
              if (ev === 'done') {
                return {
                  ...m,
                  latencyMs: Number(data.latency_ms ?? 0),
                  instant: Boolean(data.instant),
                };
              }
              return m;
            })
          );
          if (ev === 'done' && data.action) {
            applyInstantAction(data.action);
          }
        }
      }

      if (settings.autoSpeak && fullReply.trim()) {
        speakMessage({ id: assistantId, role: 'assistant', content: fullReply });
      }
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: err instanceof Error ? err.message : 'Streaming failed.' }
            : m
        )
      );
    } finally {
      setStreaming(false);
      onRefreshStats();
    }
  };

  const clearChat = async () => {
    stopSpeaking();
    await fetch('/api/chat?sessionId=default', { method: 'DELETE' });
    setMessages([]);
  };

  const latestAssistant = useMemo(
    () => [...messages].reverse().find((m) => m.role === 'assistant') ?? null,
    [messages]
  );

  const toolSteps: TaskStep[] = useMemo(() => {
    if (!latestAssistant) return [];
    const calls = latestAssistant.toolCalls ?? [];
    const steps: TaskStep[] = [
      {
        id: 'parse',
        label: 'Interpret request',
        status: latestAssistant.content || calls.length ? 'done' : streaming ? 'active' : 'pending',
      },
    ];
    calls.forEach((tc, i) => {
      steps.push({
        id: `tool-${i}-${tc.name}`,
        label: tc.name,
        detail: Object.keys(tc.args).length
          ? Object.entries(tc.args)
              .slice(0, 2)
              .map(([k, v]) => `${k}: ${String(v).slice(0, 48)}`)
              .join(' · ')
          : 'no parameters',
        status: tc.result === undefined ? (streaming ? 'active' : 'failed') : 'done',
      });
    });
    if (streaming && calls.length === 0) {
      steps.push({ id: 'reason', label: 'Reasoning over context', status: 'active' });
    }
    if (!streaming && latestAssistant.content) {
      steps.push({ id: 'compose', label: 'Compose answer', status: 'done' });
    }
    return steps;
  }, [latestAssistant, streaming]);

  const orbState: AuraOrbState = speakingId
    ? 'speaking'
    : streaming
    ? (latestAssistant?.toolCalls ?? []).some((t) => t.result === undefined)
      ? 'scanning'
      : 'thinking'
    : 'idle';

  return (
    <div className="flex h-[calc(100vh-11rem)] flex-col gap-4">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-400">Agent:</span>
          {MODES.map((mode) => (
            <button
              key={mode.id}
              onClick={() => void onUpdateSettings({ mode: mode.id })}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                settings.mode === mode.id
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/40'
                  : 'bg-slate-900/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={settings.tone}
            onChange={(e) => void onUpdateSettings({ tone: e.target.value as PersonaTone })}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200"
          >
            <option value="friendly">Tone: Friendly</option>
            <option value="formal">Tone: Formal</option>
          </select>

          <button
            onClick={() =>
              void onUpdateSettings({ orbStyle: settings.orbStyle === 'humanoid' ? 'orb' : 'humanoid' })
            }
            title="Switch core look (OpenUltron humanoid / AURA orb)"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:border-indigo-500/50 hover:text-indigo-200"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            {settings.orbStyle === 'humanoid' ? 'Look: Sentinel' : 'Look: Orb'}
          </button>

          <select
            value={settings.language}
            onChange={(e) => void onUpdateSettings({ language: e.target.value as AuraLanguage })}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200"
          >
            <option value="en">Language: English</option>
            <option value="hi">Language: Hindi</option>
          </select>

          <button
            onClick={() => void clearChat()}
            title="Clear session messages"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 px-2.5 py-1 text-xs text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      {tier2Confirm && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-amber-200">
            <ShieldCheck className="h-4 w-4 text-amber-400" />
            <span>
              Tier-2 Confirmation Required: &ldquo;{tier2Confirm}&rdquo; — Shall I proceed?
            </span>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setTier2Confirm(null)}
              className="rounded-lg bg-slate-800 px-3 py-1 text-xs text-slate-300 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              onClick={() => void sendMessage(tier2Confirm, true)}
              className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              Confirm &amp; Execute
            </button>
          </div>
        </div>
      )}

      <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="glass-panel flex min-h-0 flex-col rounded-2xl">
          <div className="relative min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {messages.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
                <div className="w-40">
                  <AuraCore state="idle" look={settings.orbStyle} showHud={false} />
                </div>
                <p className="mt-2 text-sm font-medium text-slate-200">Start a conversation with AURA</p>
                <p className="mt-1 max-w-md text-xs">
                  Ask for the time, run math, say &ldquo;remember that I prefer tea over coffee&rdquo;,
                  query your Knowledge notes, review code, search arXiv, or run an authorized security check.
                </p>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`animate-fade-up flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                    m.role === 'user'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-800 bg-slate-900/80 text-slate-200'
                  }`}
                >
                  {m.toolCalls && m.toolCalls.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {m.toolCalls.map((tc, i) => (
                        <span
                          key={`${tc.name}-${i}`}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] ${
                            tc.result === undefined
                              ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200'
                              : 'border-indigo-500/30 bg-indigo-500/15 text-indigo-200'
                          }`}
                        >
                          {tc.result === undefined ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Wrench className="h-3 w-3" />
                          )}
                          {tc.name}
                          {tc.result !== undefined && <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
                        </span>
                      ))}
                    </div>
                  )}

                  {m.role === 'assistant' ? (
                    m.content ? (
                      <div className={streaming && m.id === latestAssistant?.id ? 'aura-cursor' : undefined}>
                        <MarkdownMessage content={m.content} />
                      </div>
                    ) : streaming ? (
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-400" />
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-400 [animation-delay:150ms]" />
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-400 [animation-delay:300ms]" />
                        <span>AURA is working…</span>
                      </div>
                    ) : null
                  ) : (
                    <div className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</div>
                  )}

                  {m.citations && m.citations.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-800 pt-2">
                      {m.citations.map((c) => (
                        <span
                          key={c.chunkId}
                          className="inline-flex items-center gap-1 rounded-md bg-cyan-500/15 px-2 py-0.5 text-[11px] text-cyan-200"
                        >
                          <FileText className="h-3 w-3" />
                          from your notes: {c.filename} ({c.score})
                        </span>
                      ))}
                    </div>
                  )}

                  {m.role === 'assistant' && m.content && (
                    <div className="mt-2 flex items-center gap-3 border-t border-slate-800/80 pt-1.5 text-[10px] text-slate-500">
                      <button
                        onClick={() => speakMessage(m)}
                        className={`inline-flex items-center gap-1 transition hover:text-cyan-300 ${
                          speakingId === m.id ? 'text-cyan-300' : ''
                        }`}
                        title={speakingId === m.id ? 'Stop speaking' : 'Speak this reply'}
                      >
                        {speakingId === m.id ? (
                          <>
                            <Square className="h-3 w-3" /> Stop
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3 w-3" /> Speak
                          </>
                        )}
                      </button>
                      {m.latencyMs !== null && m.latencyMs !== undefined && <span>{m.latencyMs} ms</span>}
                      {m.instant && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                          <Zap className="h-2.5 w-2.5" />
                          instant fast path
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2 border-t border-slate-800/80 p-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                settings.language === 'hi'
                  ? 'AURA से कुछ पूछें (उदा. समय क्या है, नोट्स खोजें)...'
                  : 'Ask AURA anything — code, research, security, memory, or tools...'
              }
              className="flex-1 bg-transparent px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {streaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send
            </button>
          </form>
        </div>

        <div className="hidden min-h-0 flex-col gap-3 xl:flex">
          <TaskScanPanel
            state={orbState}
            steps={toolSteps}
            subtitle={
              settings.mode === 'security' || settings.mode === 'pentest' || settings.mode === 'ethicalhacking'
                ? 'ROE-gated security scan'
                : 'Live task constellation'
            }
          />
          <div className="glass-panel rounded-2xl p-3 text-[11px] leading-relaxed text-slate-400">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-300">
              Operating context
            </p>
            <p>
              Mode <span className="text-indigo-300">{settings.mode}</span> · Tone{' '}
              <span className="text-indigo-300">{settings.tone}</span> · Language{' '}
              <span className="text-indigo-300">{settings.language.toUpperCase()}</span>
            </p>
            <p className="mt-1">
              Every tool call streams into the constellation. Tier-2 actions still require explicit confirmation.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
