'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, Play, ShieldAlert, ShieldCheck, Terminal, Trash2 } from 'lucide-react';
import { authHeaders } from '@/lib/client-auth';
import type { ExecutionBadge, RoeScope } from '@/lib/types';
import type { OfflineOp } from '@/lib/security/offline';

interface ConnectorDesc {
  name: string;
  lane: string;
  description: string;
  tier: number;
  executionMode: 'REAL_IF_BINARY' | 'SIMULATED';
}

interface AuditItem {
  id: string;
  action: string;
  target: string;
  inScope: boolean;
  reason: string;
  badge: string;
  resultSummary: string;
  createdAt: string;
}

export default function SecurityView({ onRefreshStats }: { onRefreshStats: () => void }) {
  const [scopes, setScopes] = useState<RoeScope[]>([]);
  const [connectors, setConnectors] = useState<ConnectorDesc[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);

  // ROE form
  const [roeTargets, setRoeTargets] = useState('example.com, 192.168.1.0/24');
  const [roeRef, setRoeRef] = useState('AUTH-2026-001');
  const [roeNotes, setRoeNotes] = useState('Authorized lab engagement');
  const [probeTarget, setProbeTarget] = useState('example.com');
  const [probeResult, setProbeResult] = useState<{ inScope: boolean; reason: string } | null>(null);

  // Connector runner
  const [connTarget, setConnTarget] = useState('example.com');
  const [connOutput, setConnOutput] = useState<{
    ok: boolean;
    badge?: ExecutionBadge;
    data?: unknown;
    error?: string;
  } | null>(null);

  // Offline lab
  const [offlineOp, setOfflineOp] = useState<OfflineOp>('hash');
  const [offlineInput, setOfflineInput] = useState('aura-security-lab');
  const [offlineMode, setOfflineMode] = useState<'encode' | 'decode'>('encode');
  const [offlineOut, setOfflineOut] = useState<string>('');

  const loadSecurity = async () => {
    const [rRes, cRes, aRes] = await Promise.all([
      fetch('/api/security/roe'),
      fetch('/api/security/connectors'),
      fetch('/api/security/audit'),
    ]);
    if (rRes.ok) {
      const rj = (await rRes.json()) as { scopes: RoeScope[] };
      setScopes(rj.scopes || []);
    }
    if (cRes.ok) {
      const cj = (await cRes.json()) as { connectors: ConnectorDesc[] };
      setConnectors(cj.connectors || []);
    }
    if (aRes.ok) {
      const aj = (await aRes.json()) as { logs: AuditItem[] };
      setAuditLogs(aj.logs || []);
    }
  };

  useEffect(() => {
    void loadSecurity();
  }, []);

  const addRoe = async () => {
    await fetch('/api/security/roe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ targets: roeTargets, authorizationRef: roeRef, notes: roeNotes }),
    });
    await loadSecurity();
    onRefreshStats();
  };

  const probeScope = async () => {
    const res = await fetch('/api/security/roe', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ target: probeTarget }),
    });
    if (res.ok) {
      setProbeResult((await res.json()) as { inScope: boolean; reason: string });
    }
  };

  const runConnector = async (connector: string) => {
    const res = await fetch('/api/security/connectors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ connector, target: connTarget }),
    });
    const json = (await res.json()) as {
      ok: boolean;
      badge?: ExecutionBadge;
      data?: unknown;
      error?: string;
    };
    setConnOutput(json);
    await loadSecurity();
  };

  const runOffline = async () => {
    const res = await fetch('/api/security/offline', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        op: offlineOp,
        input: offlineInput,
        options: offlineOp === 'encode' ? { mode: offlineMode } : undefined,
      }),
    });
    const json = await res.json();
    setOfflineOut(JSON.stringify(json.result, null, 2));
  };

  return (
    <div className="space-y-6">
      {/* Permanent legal-use banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3">
        <div className="flex items-center gap-2.5 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            <strong>Authorized security work only:</strong> AURA is a scoped copilot for pentesting,
            forensics, and footprinting. Every offensive-adjacent connector fails closed without an
            active Rules-of-Engagement (ROE) record.
          </span>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/api/security/report"
            download="aura-ptes-report.md"
            className="rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-1 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/25"
          >
            Export PTES Report (.md)
          </a>
          <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-amber-200">
            ROE Gate Active
          </span>
        </div>
      </div>

      {/* ROE Manager + Probe */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="glass-elevated rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Rules of Engagement (ROE) Registry</h3>
              <p className="text-xs text-slate-400">Authorize domains, IPs, or CIDRs with time window &amp; ref.</p>
            </div>
            <Lock className="h-4 w-4 text-emerald-400" />
          </div>

          <div className="space-y-2">
            <input
              value={roeTargets}
              onChange={(e) => setRoeTargets(e.target.value)}
              placeholder="Targets (comma-separated: example.com, *.lab.local, 10.0.0.0/24)"
              className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                value={roeRef}
                onChange={(e) => setRoeRef(e.target.value)}
                placeholder="Authorization Ref"
                className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <input
                value={roeNotes}
                onChange={(e) => setRoeNotes(e.target.value)}
                placeholder="Engagement notes"
                className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              onClick={() => void addRoe()}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500"
            >
              Authorize 24h ROE Scope
            </button>
          </div>

          <div className="space-y-2 pt-2">
            {scopes.length === 0 ? (
              <p className="text-xs text-slate-500">No active ROE scopes — all connectors will refuse.</p>
            ) : (
              scopes.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-emerald-300">
                      {s.authorizationRef} &middot; {s.targets.join(', ')}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Until {new Date(s.windowEnd).toLocaleString()} &middot; {s.notes}
                    </p>
                  </div>
                  <button
                    onClick={async () => {
                      await fetch(`/api/security/roe?id=${s.id}`, { method: 'DELETE', headers: authHeaders() });
                      await loadSecurity();
                      onRefreshStats();
                    }}
                    className="rounded p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Target Probe + Offline Lab */}
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Target Scope Probe</h3>
            <ShieldCheck className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="flex gap-2">
            <input
              value={probeTarget}
              onChange={(e) => setProbeTarget(e.target.value)}
              placeholder="Probe domain or IP..."
              className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <button
              onClick={() => void probeScope()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Check Scope
            </button>
          </div>
          {probeResult && (
            <div
              className={`rounded-xl border p-3 text-xs ${
                probeResult.inScope
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              }`}
            >
              <span className="font-semibold uppercase">
                {probeResult.inScope ? 'IN SCOPE' : 'OUT OF SCOPE (REFUSED)'}:
              </span>{' '}
              {probeResult.reason}
            </div>
          )}

          {/* Offline Lab */}
          <div className="border-t border-slate-800 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-white">Offline Security Lab</h4>
                <p className="text-xs text-slate-400">Deterministic crypto, JWT, URL/SSRF &amp; XOR analysis.</p>
              </div>
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                REAL
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <select
                value={offlineOp}
                onChange={(e) => setOfflineOp(e.target.value as OfflineOp)}
                className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
              >
                <option value="hash">hash (MD5/SHA-1/256/512)</option>
                <option value="encode">encode/decode (B64/Hex/URL)</option>
                <option value="jwt">jwt analyzer</option>
                <option value="urlparse">urlparse &amp; SSRF check</option>
                <option value="xor">xor single-byte brute</option>
                <option value="rot13">rot13 &amp; atbash</option>
                <option value="entropy">entropy &amp; magic bytes</option>
              </select>
              {offlineOp === 'encode' && (
                <select
                  value={offlineMode}
                  onChange={(e) => setOfflineMode(e.target.value as 'encode' | 'decode')}
                  className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
                >
                  <option value="encode">encode</option>
                  <option value="decode">decode</option>
                </select>
              )}
              <button
                onClick={() => void runOffline()}
                className="ml-auto rounded-xl bg-cyan-600 px-4 py-2 text-xs font-medium text-white hover:bg-cyan-500"
              >
                Run Lab Op
              </button>
            </div>

            <textarea
              value={offlineInput}
              onChange={(e) => setOfflineInput(e.target.value)}
              rows={2}
              placeholder="Paste hash input, JWT, URL (e.g. http://2130706433/), or hex for XOR..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950 p-2.5 font-mono text-xs text-slate-200"
            />
            {offlineOut && (
              <pre className="max-h-44 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-cyan-300">
                {offlineOut}
              </pre>
            )}
          </div>
        </div>
      </div>

      {/* 12 Security Connectors */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Security Connector Matrix (12 Adapters)</h3>
            <p className="text-xs text-slate-400">
              <code>dig</code> and <code>whois</code> invoke real local binaries when present; others return
              honest, ROE-gated SIMULATED structures.
            </p>
          </div>
          <input
            value={connTarget}
            onChange={(e) => setConnTarget(e.target.value)}
            placeholder="Target for connector..."
            className="w-60 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-white"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {connectors.map((c) => (
            <div key={c.name} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">{c.name}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    c.executionMode === 'REAL_IF_BINARY'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {c.executionMode === 'REAL_IF_BINARY' ? 'REAL (binary)' : 'SIMULATED'}
                </span>
              </div>
              <p className="text-[10px] uppercase text-indigo-300">
                {c.lane} &middot; T{c.tier}
              </p>
              <p className="text-xs text-slate-400">{c.description}</p>
              <button
                onClick={() => void runConnector(c.name)}
                className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-slate-800 py-1.5 text-xs text-slate-200 hover:bg-indigo-600 hover:text-white"
              >
                <Play className="h-3 w-3" />
                Run {c.name}
              </button>
            </div>
          ))}
        </div>

        {connOutput && (
          <div
            className={`rounded-xl border p-4 text-xs ${
              connOutput.ok
                ? 'border-slate-700 bg-slate-950'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                {connOutput.ok ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                )}
                {connOutput.ok ? 'Connector Output' : 'ROE Gate Refusal'}
              </span>
              {connOutput.badge && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    connOutput.badge === 'REAL'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {connOutput.badge}
                </span>
              )}
            </div>
            <pre className="max-h-52 overflow-auto font-mono text-[11px] text-slate-300">
              {connOutput.ok ? JSON.stringify(connOutput.data, null, 2) : connOutput.error}
            </pre>
          </div>
        )}
      </div>

      {/* Audit Log */}
      <div className="glass-panel rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Immutable Security Audit Trail</h3>
          <Terminal className="h-4 w-4 text-slate-400" />
        </div>
        <div className="mt-3 space-y-1.5 max-h-56 overflow-y-auto">
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No security events audited yet.</p>
          ) : (
            auditLogs.map((l) => (
              <div
                key={l.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/50 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      l.badge === 'REAL'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : l.badge === 'GATE'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {l.badge}
                  </span>
                  <span className="font-medium text-white">{l.action}</span>
                  <span className="text-slate-400">&rarr; {l.target || '(empty)'}</span>
                </div>
                <span className="text-[11px] text-slate-400">{l.resultSummary}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
