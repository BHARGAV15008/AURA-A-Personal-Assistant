import crypto from 'node:crypto';
import { getDb } from './db';
import { appendAuditEntry, hashArgs, hashResult, initAuditChain } from './audit-chain';
import type { ActionReceipt, PermissionTier, PlanTier, QuotaSnapshot } from './types';

// Initialize audit chain on module load
initAuditChain();

const TIER_LIMITS: Record<PlanTier, { chat: number; agent: number; voiceMin: number }> = {
  free: { chat: 100, agent: 2, voiceMin: 10 },
  plus: { chat: 500, agent: 10, voiceMin: 30 },
  pro: { chat: 5000, agent: 200, voiceMin: 300 },
};

// In-memory token bucket for edge rate limiting (60 requests / minute per key)
const rateBuckets = new Map<string, { tokens: number; updatedAt: number }>();

export function checkRateLimit(key: string, capacity = 60, refillPerSec = 1): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const bucket = rateBuckets.get(key) ?? { tokens: capacity, updatedAt: now };
  const elapsedSec = Math.max(0, (now - bucket.updatedAt) / 1000);
  const tokens = Math.min(capacity, bucket.tokens + elapsedSec * refillPerSec);

  if (tokens < 1) {
    rateBuckets.set(key, { tokens, updatedAt: now });
    return { allowed: false, remaining: 0 };
  }

  const nextTokens = tokens - 1;
  rateBuckets.set(key, { tokens: nextTokens, updatedAt: now });
  return { allowed: true, remaining: Math.floor(nextTokens) };
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getQuotaSnapshot(userId: string, tier: PlanTier): QuotaSnapshot {
  const db = getDb();
  const day = todayKey();
  const row = db
    .prepare('SELECT chat_count, agent_count, voice_seconds FROM usage_quotas WHERE user_id = ? AND day_key = ?')
    .get(userId, day) as { chat_count: number; agent_count: number; voice_seconds: number } | undefined;

  const limits = TIER_LIMITS[tier];
  return {
    tier,
    dailyChatLimit: limits.chat,
    dailyChatUsed: row?.chat_count ?? 0,
    dailyAgentLimit: limits.agent,
    dailyAgentUsed: row?.agent_count ?? 0,
    dailyVoiceMinLimit: limits.voiceMin,
    dailyVoiceMinUsed: Math.round(((row?.voice_seconds ?? 0) / 60) * 10) / 10,
  };
}

export function consumeQuota(
  userId: string,
  tier: PlanTier,
  kind: 'chat' | 'agent' | 'voice',
  amount = 1
): { allowed: boolean; snapshot: QuotaSnapshot; reason?: string } {
  const db = getDb();
  const day = todayKey();
  db.prepare('INSERT OR IGNORE INTO usage_quotas (user_id, day_key, chat_count, agent_count, voice_seconds) VALUES (?, ?, 0, 0, 0)').run(
    userId,
    day
  );

  const snap = getQuotaSnapshot(userId, tier);
  if (kind === 'chat' && snap.dailyChatUsed + amount > snap.dailyChatLimit) {
    return { allowed: false, snapshot: snap, reason: `Daily chat quota reached for ${tier} tier (${snap.dailyChatLimit}/day).` };
  }
  if (kind === 'agent' && snap.dailyAgentUsed + amount > snap.dailyAgentLimit) {
    return { allowed: false, snapshot: snap, reason: `Daily background-agent quota reached for ${tier} tier (${snap.dailyAgentLimit}/day).` };
  }
  if (kind === 'voice' && snap.dailyVoiceMinUsed + amount / 60 > snap.dailyVoiceMinLimit) {
    return { allowed: false, snapshot: snap, reason: `Daily voice-minutes quota reached for ${tier} tier (${snap.dailyVoiceMinLimit} min/day).` };
  }

  if (kind === 'chat') {
    db.prepare('UPDATE usage_quotas SET chat_count = chat_count + ? WHERE user_id = ? AND day_key = ?').run(amount, userId, day);
  } else if (kind === 'agent') {
    db.prepare('UPDATE usage_quotas SET agent_count = agent_count + ? WHERE user_id = ? AND day_key = ?').run(amount, userId, day);
  } else {
    db.prepare('UPDATE usage_quotas SET voice_seconds = voice_seconds + ? WHERE user_id = ? AND day_key = ?').run(amount, userId, day);
  }

  return { allowed: true, snapshot: getQuotaSnapshot(userId, tier) };
}

// Output scanning: prevent accidental credential-shaped strings from leaking to TTS/chat (SECURITY.md)
// Ported from OpenUltron's ultron_safety.redact(): provider keys, tokens, JWTs,
// private keys, labelled secrets, OTP codes and Luhn-valid card numbers.
const SECRET_OUTPUT_PATTERNS: Array<{ re: RegExp; replacement: string }> = [
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, replacement: '[REDACTED_PRIVATE_KEY]' },
  { re: /\bsk-[A-Za-z0-9_-]{12,}\b/g, replacement: '[REDACTED_API_KEY]' },
  { re: /\b(?:rk|pk)-[A-Za-z0-9_-]{16,}\b/g, replacement: '[REDACTED_API_KEY]' },
  { re: /\bnvapi-[A-Za-z0-9_-]{16,}\b/g, replacement: '[REDACTED_NVIDIA_KEY]' },
  { re: /\brm-[A-Za-z0-9_-]{16,}\b/g, replacement: '[REDACTED_ROUTER_KEY]' },
  { re: /\bAKIA[0-9A-Z]{16}\b/g, replacement: '[REDACTED_AWS_KEY]' },
  { re: /\bAIza[0-9A-Za-z_-]{35}\b/g, replacement: '[REDACTED_GOOGLE_KEY]' },
  { re: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b/g, replacement: '[REDACTED_GITHUB_TOKEN]' },
  { re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, replacement: '[REDACTED_GITHUB_TOKEN]' },
  { re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, replacement: '[REDACTED_SLACK_TOKEN]' },
  { re: /\b\d{8,10}:AA[A-Za-z0-9_-]{30,}\b/g, replacement: '[REDACTED_TELEGRAM_TOKEN]' },
  { re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, replacement: '[REDACTED_JWT]' },
  { re: /\bBearer\s+[A-Za-z0-9._-]{16,}\b/gi, replacement: 'Bearer [REDACTED_TOKEN]' },
  {
    re: /\b(password|passcode|passwd|pwd|pin|cvv|cvc|secret|api[ _-]?key|access[ _-]?token|auth[ _-]?token)(\s*(?:is|:|=|-)\s*)(\S+)/gi,
    replacement: '$1$2[REDACTED_SECRET]',
  },
  {
    re: /\b(otp|one[- ]time|verification|security|login|sign[- ]?in|confirmation)\b([^.\n\d]{0,40}?)\b(\d{4,8})\b/gi,
    replacement: '$1$2[REDACTED_OTP]',
  },
];

const CARD_CANDIDATE = /\b(?:\d[ -]?){12,18}\d\b/g;

function luhnValid(digits: string): boolean {
  let total = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (alt) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    total += d;
    alt = !alt;
  }
  return total % 10 === 0;
}

function configuredSecretValues(): string[] {
  const values: string[] = [];
  for (const [key, value] of Object.entries(process.env)) {
    if (!value || value.length < 8) continue;
    if (/KEY|TOKEN|PASSWORD|SECRET|PASS|CREDENTIAL/i.test(key)) {
      values.push(value);
    }
  }
  return values.sort((a, b) => b.length - a.length).slice(0, 40);
}

export function redactSensitiveOutput(text: string): { sanitized: string; redactedCount: number } {
  let sanitized = text;
  let redactedCount = 0;

  for (const secret of configuredSecretValues()) {
    if (sanitized.includes(secret)) {
      const occurrences = sanitized.split(secret).length - 1;
      redactedCount += occurrences;
      sanitized = sanitized.split(secret).join('[REDACTED_SECRET]');
    }
  }

  for (const { re, replacement } of SECRET_OUTPUT_PATTERNS) {
    re.lastIndex = 0;
    const matches = sanitized.match(re);
    if (matches) {
      redactedCount += matches.length;
      sanitized = sanitized.replace(re, replacement);
    }
  }

  sanitized = sanitized.replace(CARD_CANDIDATE, (candidate, offset: number, whole: string) => {
    // Only redact Luhn-valid 13-19 digit sequences so timestamps / ids survive.
    const digits = candidate.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19 || !luhnValid(digits)) return candidate;
    void offset;
    void whole;
    redactedCount += 1;
    return '[REDACTED_CARD]';
  });

  return { sanitized, redactedCount };
}

export function createActionReceipt(input: {
  userId?: string;
  tool: string;
  tier: PermissionTier;
  argsSummary: string;
  status: ActionReceipt['status'];
  reversibleHours?: number;
  undoPayload?: Record<string, unknown> | null;
  args?: Record<string, unknown>;
  result?: unknown;
}): ActionReceipt {
  const db = getDb();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const reversibleUntil =
    input.reversibleHours && input.reversibleHours > 0
      ? new Date(Date.now() + input.reversibleHours * 3_600_000).toISOString()
      : null;
  const safeArgsSummary = redactSensitiveOutput(input.argsSummary).sanitized;
  const undoPayloadJson = input.undoPayload
    ? redactSensitiveOutput(JSON.stringify(input.undoPayload)).sanitized
    : null;
  const userId = input.userId || 'default';

  db.prepare(
    `INSERT INTO action_receipts (id, user_id, tool, tier, args_summary, status, reversible_until, undo_payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId, input.tool, input.tier, safeArgsSummary, input.status, reversibleUntil, undoPayloadJson, createdAt);

  // Also write to immutable audit chain
  if (input.args && input.result) {
    appendAuditEntry({
      userId,
      action: 'tool_execution',
      tool: input.tool,
      tier: input.tier,
      argsHash: hashArgs(input.args),
      resultHash: hashResult(input.result),
      metadata: { status: input.status, reversibleUntil, argsSummary: safeArgsSummary },
    });
  }

  return {
    id,
    userId,
    tool: input.tool,
    tier: input.tier,
    argsSummary: safeArgsSummary,
    status: input.status,
    reversibleUntil,
    undoPayloadJson,
    createdAt,
  };
}

export function listActionReceipts(userId = 'default'): ActionReceipt[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM action_receipts WHERE user_id = ? ORDER BY created_at DESC LIMIT 40')
    .all(userId) as Array<{
    id: string;
    user_id: string;
    tool: string;
    tier: PermissionTier;
    args_summary: string;
    status: ActionReceipt['status'];
    reversible_until: string | null;
    undo_payload_json: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    tool: r.tool,
    tier: r.tier,
    // Defensive redaction for receipts written before redaction-on-write existed.
    argsSummary: redactSensitiveOutput(r.args_summary).sanitized,
    status: r.status,
    reversibleUntil: r.reversible_until,
    undoPayloadJson: r.undo_payload_json ? redactSensitiveOutput(r.undo_payload_json).sanitized : null,
    createdAt: r.created_at,
  }));
}

export function undoActionReceipt(receiptId: string): { ok: boolean; message: string } {
  const db = getDb();
  const row = db.prepare('SELECT * FROM action_receipts WHERE id = ?').get(receiptId) as
    | {
        id: string;
        tool: string;
        status: string;
        reversible_until: string | null;
        undo_payload_json: string | null;
      }
    | undefined;

  if (!row) return { ok: false, message: 'Receipt not found.' };
  if (row.status === 'undone') return { ok: false, message: 'Action already undone.' };
  if (!row.reversible_until || Date.now() > Date.parse(row.reversible_until)) {
    return { ok: false, message: 'Reversible 24-hour window expired or action is non-reversible.' };
  }

  if (row.undo_payload_json) {
    try {
      const payload = JSON.parse(row.undo_payload_json) as { kind?: string; id?: string; prevStateJson?: string };
      if (payload.kind === 'device_state' && payload.id && payload.prevStateJson) {
        db.prepare('UPDATE devices SET state_json = ?, last_seen = ? WHERE id = ?').run(
          payload.prevStateJson,
          new Date().toISOString(),
          payload.id
        );
      } else if (payload.kind === 'delete_task' && payload.id) {
        db.prepare('DELETE FROM live_tasks WHERE id = ?').run(payload.id);
      } else if (payload.kind === 'delete_memory' && payload.id) {
        db.prepare('DELETE FROM memories WHERE id = ?').run(payload.id);
      }
    } catch {
      return { ok: false, message: 'Failed to execute rollback payload.' };
    }
  }

  db.prepare('UPDATE action_receipts SET status = ? WHERE id = ?').run('undone', receiptId);
  return { ok: true, message: `Reversed ${row.tool} action within 24h window.` };
}
