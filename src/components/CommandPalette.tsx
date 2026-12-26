'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { authHeaders } from '@/lib/client-auth';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  CornerDownLeft,
  Loader2,
  Monitor,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { AuraSettings } from '@/lib/types';

export interface CommandPaletteNavItem {
  id: string;
  label: string;
}

interface PaletteItem {
  id: string;
  label: string;
  hint: string;
  group: 'Views' | 'Instant Actions' | 'Core Look';
  view?: string;
  text?: string;
  look?: 'orb' | 'humanoid';
}

interface InstantReply {
  ok: boolean;
  reply: string;
  tool?: string;
  latencyMs?: number;
  action?: { type?: string; look?: 'orb' | 'humanoid'; view?: string; vision?: boolean };
}

const INSTANT_ACTIONS: Array<{ label: string; hint: string; text: string }> = [
  { label: "What's the time?", hint: 'Instant · no AI call', text: "what's the time" },
  { label: "What's today's date?", hint: 'Instant · no AI call', text: "what's the date today" },
  { label: 'System check', hint: 'CPU load, memory, disk, uptime', text: 'system check' },
  { label: "What's on my screen?", hint: 'Screenshot + vision model', text: "what's on my screen" },
  { label: 'Take a screenshot', hint: 'Saves PNG under data/screenshots', text: 'take a screenshot' },
  { label: "What's in my clipboard?", hint: 'Wayland clipboard (secrets redacted)', text: "what's in my clipboard" },
  { label: 'Lock my screen', hint: 'loginctl lock-session', text: 'lock my screen' },
  { label: 'Pause / resume media', hint: 'playerctl play-pause', text: 'pause' },
  { label: 'Next track', hint: 'playerctl next', text: 'next track' },
  { label: 'Mute / unmute audio', hint: 'WirePlumber · Pulse · ALSA', text: 'mute' },
  { label: 'Volume up', hint: 'Step up 5%', text: 'volume up' },
  { label: 'Volume down', hint: 'Step down 5%', text: 'volume down' },
  { label: 'Brightness up', hint: 'brightnessctl +10%', text: 'brightness up' },
  { label: 'Brightness down', hint: 'brightnessctl -10%', text: 'brightness down' },
  { label: 'Arm Pilot mode', hint: 'Desktop control capability report', text: 'pilot mode' },
  { label: 'Open Vision Mode (camera)', hint: 'One frame per question, never saved', text: 'vision mode' },
];

export default function CommandPalette({
  open,
  onClose,
  navItems,
  settings,
  onUpdateSettings,
  onOpenView,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  navItems: CommandPaletteNavItem[];
  settings: AuraSettings;
  onUpdateSettings: (patch: Partial<AuraSettings>) => Promise<void>;
  onOpenView: (view: string, opts?: { vision?: boolean }) => void;
  onToast: (title: string, body: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<InstantReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setResult(null);
      setError(null);
      setRunning(false);
      const t = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [open]);

  const items: PaletteItem[] = useMemo(() => {
    const views: PaletteItem[] = navItems.map((n) => ({
      id: `view-${n.id}`,
      label: `Go to ${n.label}`,
      hint: 'View',
      group: 'Views' as const,
      view: n.id,
    }));
    const vision: PaletteItem = {
      id: 'view-voice-vision',
      label: 'Open Vision Mode camera',
      hint: 'Voice & Vault → camera panel',
      group: 'Views' as const,
      view: 'voice',
    };
    const actions: PaletteItem[] = INSTANT_ACTIONS.map((a) => ({
      id: `act-${a.text}`,
      label: a.label,
      hint: a.hint,
      group: 'Instant Actions' as const,
      text: a.text,
    }));
    const looks: PaletteItem[] = [
      {
        id: 'look-humanoid',
        label: 'Switch core look to Sentinel Humanoid',
        hint: 'OpenUltron humanoid hologram',
        group: 'Core Look' as const,
        look: 'humanoid' as const,
      },
      {
        id: 'look-orb',
        label: 'Switch core look back to Neural Orb',
        hint: 'Default AURA orb',
        group: 'Core Look' as const,
        look: 'orb' as const,
      },
    ];
    return [...views, ...actions, ...looks];
  }, [navItems]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => `${i.label} ${i.hint} ${i.group}`.toLowerCase().includes(q));
  }, [items, query]);

  useEffect(() => {
    setActiveIndex((i) => Math.min(i, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  if (!open) return null;

  const applyAction = async (action: InstantReply['action']) => {
    if (!action) return false;
    if (action.type === 'setLook' && (action.look === 'orb' || action.look === 'humanoid')) {
      await onUpdateSettings({ orbStyle: action.look });
      return false;
    }
    if (action.type === 'openView' && typeof action.view === 'string') {
      onOpenView(action.view, { vision: Boolean(action.vision) });
      return true;
    }
    return false;
  };

  const runItem = async (item: PaletteItem | undefined) => {
    if (!item || running) return;
    setError(null);
    setResult(null);

    if (item.view) {
      onOpenView(item.view, { vision: item.id === 'view-voice-vision' });
      onClose();
      return;
    }
    if (item.look) {
      await onUpdateSettings({ orbStyle: item.look });
      onToast(
        'Core look updated',
        item.look === 'humanoid'
          ? 'Sentinel humanoid hologram online.'
          : 'Back to the neural orb.'
      );
      onClose();
      return;
    }
    if (!item.text) return;

    setRunning(true);
    try {
      const res = await fetch('/api/instant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ text: item.text }),
      });
      const json = (await res.json()) as InstantReply & { matched?: boolean; error?: string };
      if (!res.ok) {
        setError(json.error || 'Instant command failed.');
        return;
      }
      if (!json.matched) {
        setError('That phrase needs the full agent. Ask it in Chat.');
        return;
      }
      const reply: InstantReply = {
        ok: Boolean(json.ok),
        reply: json.reply || '',
        tool: json.tool,
        latencyMs: json.latencyMs,
        action: json.action,
      };
      setResult(reply);
      const navigated = await applyAction(reply.action);
      if (navigated) {
        onToast('AURA', reply.reply);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Instant command failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void runItem(filtered[activeIndex]);
    }
  };

  const grouped: Array<{ group: PaletteItem['group']; label: string }> = [
    { group: 'Views', label: 'Navigate' },
    { group: 'Instant Actions', label: 'Instant Actions — no AI call' },
    { group: 'Core Look', label: 'Core Look' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/70 px-4 pt-[10vh] backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="glass-elevated w-full max-w-xl overflow-hidden rounded-2xl border border-indigo-500/30 shadow-2xl shadow-indigo-950/60">
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-indigo-300" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search views, instant commands, core look…"
            className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
            aria-label="Command palette search"
          />
          <kbd className="hidden shrink-0 rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-400 sm:inline">
            Esc
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-2">
          {filtered.length === 0 && (
            <p className="px-3 py-8 text-center text-xs text-slate-500">
              No matching view or instant command. Ask it in Chat instead.
            </p>
          )}
          {grouped.map(({ group, label }) => {
            const groupItems = filtered.filter((i) => i.group === group);
            if (groupItems.length === 0) return null;
            return (
              <div key={group} className="mb-1">
                <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                  {label}
                </p>
                {groupItems.map((item) => {
                  const idx = filtered.indexOf(item);
                  const active = idx === activeIndex;
                  const Icon =
                    item.group === 'Views'
                      ? item.id === 'view-voice-vision'
                        ? Camera
                        : Monitor
                      : item.group === 'Core Look'
                        ? Sparkles
                        : Zap;
                  return (
                    <button
                      key={item.id}
                      data-idx={idx}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => void runItem(item)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition ${
                        active ? 'bg-indigo-600/25 text-white' : 'text-slate-300 hover:bg-slate-900/70'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          active ? 'text-indigo-300' : 'text-slate-500'
                        }`}
                      />
                      <span className="min-w-0 flex-1 truncate text-xs font-medium">{item.label}</span>
                      <span className="hidden shrink-0 text-[10px] text-slate-500 sm:inline">
                        {item.hint}
                      </span>
                      {active && <CornerDownLeft className="h-3 w-3 shrink-0 text-indigo-300" />}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        {(running || result || error) && (
          <div className="border-t border-slate-800 bg-slate-950/60 px-4 py-3">
            {running ? (
              <p className="flex items-center gap-2 text-xs text-slate-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-300" />
                Running instant command…
              </p>
            ) : error ? (
              <p className="text-xs text-amber-300">{error}</p>
            ) : result ? (
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                  {result.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Zap className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  <span className="font-semibold uppercase tracking-wider text-slate-300">
                    {result.tool || 'instant'}
                  </span>
                  <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                    deterministic fast path
                  </span>
                  {result.latencyMs !== undefined && <span>{result.latencyMs} ms</span>}
                  <span className="ml-auto inline-flex items-center gap-1">
                    <ArrowRight className="h-3 w-3" />
                    Esc to close
                  </span>
                </div>
                <p className="mt-1.5 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-200">
                  {result.reply}
                </p>
              </div>
            ) : null}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-slate-800 px-4 py-2 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <kbd className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5">↑</kbd>
            <kbd className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5">↓</kbd>
            navigate
            <kbd className="ml-1 rounded border border-slate-700 bg-slate-900 px-1 py-0.5">↵</kbd>
            run
          </span>
          <span className="truncate">
            Mode {settings.mode} · Look {settings.orbStyle === 'humanoid' ? 'Sentinel' : 'Orb'} · Instant{' '}
            {settings.instantCommands ? 'on' : 'off'}
          </span>
        </div>
      </div>
    </div>
  );
}
