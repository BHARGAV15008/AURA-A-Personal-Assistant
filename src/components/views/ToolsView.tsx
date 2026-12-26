'use client';

import { authHeaders } from '@/lib/client-auth';
import { useDebouncedValue } from '@/lib/use-debounced-value';

import { useEffect, useMemo, useState } from 'react';
import { Network, Play, Search, Shield, Wrench } from 'lucide-react';
import type { ToolDescriptor } from '@/lib/types';

export default function ToolsView() {
  const [tools, setTools] = useState<ToolDescriptor[]>([]);
  const [selectedTool, setSelectedTool] = useState('get_time');
  const [argsJson, setArgsJson] = useState('{}');
  const [output, setOutput] = useState<string>('');
  const [mcpInfo, setMcpInfo] = useState<{ bridge: string; protocol: string; toolCount: number } | null>(null);
  const [mcpOut, setMcpOut] = useState<string>('');
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 250);
  const [family, setFamily] = useState<'all' | 'core' | 'cyber' | 'aiml'>('all');
  const [page, setPage] = useState(1);

  const PAGE_SIZE = 24;

  const filteredTools = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return tools.filter((t) => {
      const familyOk =
        family === 'all' ||
        (family === 'core' && !t.category.startsWith('arsenal.')) ||
        (family === 'cyber' && t.category.startsWith('arsenal.cyber.')) ||
        (family === 'aiml' && t.category.startsWith('arsenal.aiml.'));
      if (!familyOk) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
      );
    });
  }, [tools, debouncedQuery, family]);

  const totalPages = Math.max(1, Math.ceil(filteredTools.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageTools = filteredTools.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, family]);

  useEffect(() => {
    void (async () => {
      const [tRes, mRes] = await Promise.all([fetch('/api/tools'), fetch('/api/mcp')]);
      if (tRes.ok) {
        const json = (await tRes.json()) as { tools: ToolDescriptor[] };
        setTools(json.tools || []);
      }
      if (mRes.ok) {
        setMcpInfo((await mRes.json()) as { bridge: string; protocol: string; toolCount: number });
      }
    })();
  }, []);

  const pingMcp = async (method: 'initialize' | 'tools/list') => {
    const res = await fetch('/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method }),
    });
    const json = await res.json();
    setMcpOut(JSON.stringify(json, null, 2));
  };

  const runTool = async () => {
    try {
      const parsed = JSON.parse(argsJson || '{}') as Record<string, unknown>;
      const res = await fetch('/api/tools/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ tool: selectedTool, args: parsed }),
      });
      const json = await res.json();
      setOutput(JSON.stringify(json, null, 2));
    } catch (err) {
      setOutput(err instanceof Error ? err.message : 'Invalid JSON arguments.');
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="glass-panel rounded-2xl p-5 lg:col-span-2 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Namespaced Tool Registry ({tools.length})</h3>
            <p className="text-xs text-slate-400">
              Schema-validated, permission-tiered (T0 silent, T1 confirm-once, T2 confirm-always). Core chat tools + local Cyber/AI-ML arsenal packs.
            </p>
          </div>
          <Wrench className="h-4 w-4 text-indigo-400" />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search 252 tools by name, category or description..."
              className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500"
            />
          </div>
          {(
            [
              ['all', 'All'],
              ['core', 'Core'],
              ['cyber', 'Cyber arsenal'],
              ['aiml', 'AI/ML arsenal'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setFamily(id)}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                family === id
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">
          Showing {filteredTools.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
          {Math.min(safePage * PAGE_SIZE, filteredTools.length)} of {filteredTools.length} matching tools
          {debouncedQuery ? ` for “${debouncedQuery.trim()}”` : ''} (250 ms debounced search).
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          {pageTools.map((t) => (
            <button
              key={t.name}
              onClick={() => {
                setSelectedTool(t.name);
                if (t.name === 'calculator') setArgsJson('{"expression":"(42 * 3) + 18"}');
                else if (t.name === 'cve_lookup') setArgsJson('{"cveId":"CVE-2024-3094"}');
                else if (t.name === 'check_scope') setArgsJson('{"target":"example.com"}');
                else if (t.name === 'smart_home_control') setArgsJson('{"deviceId":"bedroom-fan","action":"toggle"}');
                else if (t.name === 'set_reminder') setArgsJson('{"title":"Rotate API keys","schedule":"in:10m","kind":"reminder"}');
                else if (t.name === 'digitalise_document') setArgsJson('{"filename":"scan.md","content":"# Invoice\\nTotal ₹12,500 due 2026-12-30","indexToKb":false}');
                else if (t.name === 'inspect_artifact') setArgsJson('{"input":"AURA-payload-2026","encoding":"utf8"}');
                else if (t.name === 'network_diagnostics') setArgsJson('{"target":"example.com"}');
                else if (t.name === 'generate_report') setArgsJson('{"topic":"System & Security Summary"}');
                else setArgsJson('{}');
              }}
              className={`rounded-xl border p-3 text-left transition ${
                selectedTool === t.name
                  ? 'border-indigo-500 bg-indigo-500/10'
                  : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">{t.name}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                  <Shield className="h-2.5 w-2.5 text-amber-400" />
                  T{t.tier} &middot; {t.costEstimate}
                </span>
              </div>
              <p className="mt-0.5 text-[10px] text-indigo-300">{t.category}</p>
              <p className="mt-1 text-xs text-slate-400">{t.description}</p>
            </button>
          ))}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-1 text-xs">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-slate-300 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-[11px] text-slate-400">
              Page {safePage} of {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-slate-300 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>

      <div className="glass-elevated rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-white">Direct Tool Runner</h3>
        <div className="space-y-2">
          <label className="block text-xs text-slate-400">Selected Tool: {selectedTool}</label>
          <textarea
            value={argsJson}
            onChange={(e) => setArgsJson(e.target.value)}
            rows={5}
            className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-200"
          />
          <button
            onClick={() => void runTool()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Play className="h-3.5 w-3.5" />
            Execute Tool
          </button>
        </div>
        {output && (
          <pre className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
            {output}
          </pre>
        )}

        <div className="border-t border-slate-800 pt-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
              <Network className="h-3.5 w-3.5 text-cyan-400" />
              MCP Bridge ({mcpInfo?.toolCount ?? tools.length} exported)
            </span>
            <span className="text-[10px] text-slate-400">{mcpInfo?.protocol || 'JSON-RPC 2.0'}</span>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => void pingMcp('initialize')}
              className="flex-1 rounded-lg bg-slate-800 py-1.5 text-[11px] text-slate-200 hover:bg-slate-700"
            >
              MCP initialize
            </button>
            <button
              onClick={() => void pingMcp('tools/list')}
              className="flex-1 rounded-lg bg-slate-800 py-1.5 text-[11px] text-slate-200 hover:bg-slate-700"
            >
              MCP tools/list
            </button>
          </div>
          {mcpOut && (
            <pre className="max-h-40 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-2.5 font-mono text-[10px] text-cyan-300">
              {mcpOut}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
