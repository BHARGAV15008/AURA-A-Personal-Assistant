'use client';

import { useEffect, useMemo, useState } from 'react';
import { BrainCircuit, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import type { MemoryNode } from '@/lib/types';

const CATEGORY_COLORS: Record<MemoryNode['category'], string> = {
  preference: '#6366f1',
  person: '#22d3ee',
  goal: '#10b981',
  fact: '#f59e0b',
  routine: '#ec4899',
};

export default function MemoryView({ onRefreshStats }: { onRefreshStats: () => void }) {
  const [memories, setMemories] = useState<MemoryNode[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryNode['category']>('preference');
  const [scope, setScope] = useState<'saved' | 'global'>('saved');
  const [error, setError] = useState<string | null>(null);

  const loadMemories = async () => {
    const res = await fetch('/api/memories');
    if (res.ok) {
      const json = (await res.json()) as { memories: MemoryNode[] };
      setMemories(json.memories || []);
    }
  };

  useEffect(() => {
    void loadMemories();
  }, []);

  const addMemory = async () => {
    if (!content.trim()) return;
    setError(null);
    const res = await fetch('/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, category, scope }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error || 'Blocked by memory policy.');
      return;
    }
    setContent('');
    await loadMemories();
    onRefreshStats();
  };

  const forgetNode = async (id: string) => {
    await fetch(`/api/memories?id=${id}`, { method: 'DELETE' });
    if (selectedId === id) setSelectedId(null);
    await loadMemories();
    onRefreshStats();
  };

  const forgetAll = async () => {
    await fetch('/api/memories?all=true', { method: 'DELETE' });
    setSelectedId(null);
    await loadMemories();
    onRefreshStats();
  };

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return memories;
    return memories.filter((m) => m.content.toLowerCase().includes(q) || m.category.toLowerCase().includes(q));
  }, [memories, searchQuery]);

  const positioned = useMemo(() => {
    const cx = 320;
    const cy = 180;
    return filteredMemories.map((m, idx) => {
      const angle = (idx / Math.max(1, filteredMemories.length)) * Math.PI * 2 - Math.PI / 2;
      const radius = filteredMemories.length <= 1 ? 0 : 105 + (idx % 2) * 32;
      return {
        ...m,
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
      };
    });
  }, [filteredMemories]);

  const selected = memories.find((m) => m.id === selectedId) || null;

  return (
    <div className="space-y-6">
      <div className="glass-elevated rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Living Memory Network</h3>
            <p className="text-xs text-slate-400">
              Every node carries provenance and confidence. Credentials, health diagnoses, and payment
              data are blocked in code.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter nodes..."
              className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-white"
            />
            <button
              onClick={() => void forgetAll()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Forget All
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-2">
            {memories.length === 0 ? (
              <div className="flex h-72 flex-col items-center justify-center text-slate-500">
                <BrainCircuit className="h-8 w-8 text-indigo-400/60" />
                <p className="mt-2 text-xs">
                  Memory graph is empty. Chat &ldquo;remember that I prefer tea over coffee&rdquo; or add a node below.
                </p>
              </div>
            ) : (
              <svg viewBox="0 0 640 360" className="h-72 w-full">
                {/* Edges connecting nodes sharing category or to center */}
                {positioned.map((n) => (
                  <line
                    key={`hub-${n.id}`}
                    x1={320}
                    y1={180}
                    x2={n.x}
                    y2={n.y}
                    stroke="rgba(148,163,184,0.18)"
                    strokeWidth="1"
                  />
                ))}
                {positioned.map((a, i) =>
                  positioned.slice(i + 1).map((b) =>
                    a.category === b.category ? (
                      <line
                        key={`edge-${a.id}-${b.id}`}
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke={CATEGORY_COLORS[a.category]}
                        strokeOpacity="0.35"
                        strokeWidth="1.2"
                      />
                    ) : null
                  )
                )}
                <circle cx={320} cy={180} r={16} fill="#1e293b" stroke="#6366f1" strokeWidth="2" />
                <text x={320} y={184} textAnchor="middle" fill="#e2e8f0" fontSize="9" fontWeight="600">
                  AURA
                </text>

                {positioned.map((n) => {
                  const isSel = n.id === selectedId;
                  const color = CATEGORY_COLORS[n.category];
                  return (
                    <g
                      key={n.id}
                      onClick={() => setSelectedId(n.id)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={n.x}
                        cy={n.y}
                        r={isSel ? 15 : 11}
                        fill={color}
                        fillOpacity={isSel ? 0.95 : 0.75}
                        stroke={isSel ? '#ffffff' : color}
                        strokeWidth={isSel ? 2 : 1}
                      />
                      <text
                        x={n.x}
                        y={n.y + 24}
                        textAnchor="middle"
                        fill="#cbd5e1"
                        fontSize="10"
                      >
                        {n.content.length > 22 ? `${n.content.slice(0, 22)}...` : n.content}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-between">
            {selected ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase text-white"
                    style={{ backgroundColor: CATEGORY_COLORS[selected.category] }}
                  >
                    {selected.category}
                  </span>
                  <span className="text-xs text-slate-400">
                    Confidence: {Math.round(selected.confidence * 100)}%
                  </span>
                </div>
                <p className="text-sm text-white">{selected.content}</p>
                <div className="space-y-1 text-xs text-slate-400">
                  <p>Scope: {selected.profileId === 'global' ? 'Global Shared Memory' : `Saved Memory (${selected.profileId})`}</p>
                  <p>Provenance: {selected.provenance}</p>
                  <p>Created: {new Date(selected.createdAt).toLocaleString()}</p>
                </div>
                <button
                  onClick={() => void forgetNode(selected.id)}
                  className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600/80 px-3 py-2 text-xs font-medium text-white hover:bg-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Forget This Node
                </button>
              </div>
            ) : (
              <div className="text-xs text-slate-400">
                Click any node in the graph or list below to inspect its provenance, confidence score,
                and delete control.
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800 pt-3">
              {(Object.keys(CATEGORY_COLORS) as MemoryNode['category'][]).map((cat) => (
                <span key={cat} className="inline-flex items-center gap-1 text-[11px] text-slate-300">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: CATEGORY_COLORS[cat] }}
                  />
                  {cat}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <h4 className="text-sm font-semibold text-white">Add Fact Manually (Blocklist Enforced)</h4>
        <div className="flex flex-wrap gap-2">
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value as 'saved' | 'global')}
            className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
          >
            <option value="saved">Saved Memory</option>
            <option value="global">Global Memory</option>
          </select>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as MemoryNode['category'])}
            className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
          >
            <option value="preference">preference</option>
            <option value="person">person</option>
            <option value="goal">goal</option>
            <option value="fact">fact</option>
            <option value="routine">routine</option>
          </select>
          <input
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="e.g. Deployment window is Tuesday 6 pm IST"
            className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
          />
          <button
            onClick={() => void addMemory()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Node
          </button>
        </div>
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <ShieldAlert className="h-4 w-4 text-rose-400" />
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
