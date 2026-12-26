import crypto from 'node:crypto';
import net from 'node:net';
import { getDb } from '../db';
import type { RoeScope } from '../types';

function ipToInt(ip: string): number | null {
  if (net.isIPv4(ip) === false) return null;
  const parts = ip.split('.').map(Number);
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function ipInCidr(ip: string, cidr: string): boolean {
  const [range, bitsStr] = cidr.split('/');
  const ipNum = ipToInt(ip);
  const rangeNum = ipToInt(range);
  const bits = Number(bitsStr);
  if (ipNum === null || rangeNum === null || Number.isNaN(bits) || bits < 0 || bits > 32) {
    return false;
  }
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipNum & mask) === (rangeNum & mask);
}

function normalizeTarget(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  try {
    if (trimmed.includes('://')) {
      return new URL(trimmed).hostname.toLowerCase();
    }
  } catch {
    // ignore URL parse error
  }
  return trimmed.split(':')[0].split('/')[0];
}

function matchesScopePattern(target: string, pattern: string): boolean {
  const cleanTarget = normalizeTarget(target);
  const cleanPattern = pattern.trim().toLowerCase();
  if (!cleanTarget || !cleanPattern) return false;

  if (cleanPattern.includes('/') && net.isIPv4(cleanTarget)) {
    return ipInCidr(cleanTarget, cleanPattern);
  }
  if (cleanPattern.startsWith('*.')) {
    const suffix = cleanPattern.slice(2);
    return cleanTarget === suffix || cleanTarget.endsWith(`.${suffix}`);
  }
  return cleanTarget === normalizeTarget(cleanPattern);
}

export function listRoeScopes(): RoeScope[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM roe_scopes ORDER BY created_at DESC').all() as Array<{
    id: string;
    targets_json: string;
    window_start: string;
    window_end: string;
    authorization_ref: string;
    notes: string;
    active: number;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    targets: JSON.parse(r.targets_json),
    windowStart: r.window_start,
    windowEnd: r.window_end,
    authorizationRef: r.authorization_ref,
    notes: r.notes,
    active: Boolean(r.active),
    createdAt: r.created_at,
  }));
}

export function createRoeScope(input: {
  targets: string[];
  windowStart: string;
  windowEnd: string;
  authorizationRef: string;
  notes?: string;
}): RoeScope {
  const cleanTargets = input.targets.map((t) => t.trim()).filter(Boolean);
  if (cleanTargets.length === 0) {
    throw new Error('At least one authorized target (domain, IP, or CIDR) is required.');
  }
  if (!input.authorizationRef.trim()) {
    throw new Error('An authorization reference is required.');
  }

  const db = getDb();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  db.prepare(
    'INSERT INTO roe_scopes (id, targets_json, window_start, window_end, authorization_ref, notes, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
  ).run(
    id,
    JSON.stringify(cleanTargets),
    input.windowStart,
    input.windowEnd,
    input.authorizationRef.trim(),
    input.notes?.trim() ?? '',
    createdAt
  );

  return {
    id,
    targets: cleanTargets,
    windowStart: input.windowStart,
    windowEnd: input.windowEnd,
    authorizationRef: input.authorizationRef.trim(),
    notes: input.notes?.trim() ?? '',
    active: true,
    createdAt,
  };
}

export function deleteRoeScope(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM roe_scopes WHERE id = ?').run(id);
  return res.changes > 0;
}

export function checkScope(target: string, now = new Date()): {
  inScope: boolean;
  reason: string;
  matchedScope?: RoeScope;
} {
  const cleanTarget = target.trim();
  if (!cleanTarget) {
    return { inScope: false, reason: 'No target provided; ROE gate fails closed.' };
  }

  const scopes = listRoeScopes().filter((s) => s.active);
  if (scopes.length === 0) {
    return {
      inScope: false,
      reason: 'No active Rules-of-Engagement (ROE) record found. Add an authorized ROE scope before running security actions.',
    };
  }

  const nowMs = now.getTime();
  let expiredMatch = false;

  for (const scope of scopes) {
    const targetMatched = scope.targets.some((pat) => matchesScopePattern(cleanTarget, pat));
    if (!targetMatched) continue;

    const startMs = Date.parse(scope.windowStart);
    const endMs = Date.parse(scope.windowEnd);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

    if (nowMs >= startMs && nowMs <= endMs) {
      return {
        inScope: true,
        reason: `Target "${cleanTarget}" is authorized under ROE ${scope.authorizationRef}.`,
        matchedScope: scope,
      };
    }
    expiredMatch = true;
  }

  if (expiredMatch) {
    return {
      inScope: false,
      reason: `Target "${cleanTarget}" matched an ROE record, but the authorization window is expired or not yet active.`,
    };
  }

  return {
    inScope: false,
    reason: `Target "${cleanTarget}" is outside all active Rules-of-Engagement scopes.`,
  };
}

export function recordSecurityAudit(entry: {
  action: string;
  target: string;
  inScope: boolean;
  reason: string;
  badge: 'REAL' | 'SIMULATED' | 'GATE';
  resultSummary: string;
}): void {
  const db = getDb();
  db.prepare(
    'INSERT INTO security_audit_logs (id, action, target, in_scope, reason, badge, result_summary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    crypto.randomUUID(),
    entry.action,
    entry.target,
    entry.inScope ? 1 : 0,
    entry.reason,
    entry.badge,
    entry.resultSummary,
    new Date().toISOString()
  );
}

export function requireScope(target: string, actionName: string): RoeScope {
  const check = checkScope(target);
  if (!check.inScope || !check.matchedScope) {
    recordSecurityAudit({
      action: actionName,
      target,
      inScope: false,
      reason: check.reason,
      badge: 'GATE',
      resultSummary: 'REFUSED_BY_ROE_GATE',
    });
    throw new Error(`ROE_REFUSAL: ${check.reason}`);
  }
  return check.matchedScope;
}
