import crypto from 'node:crypto';
import { getDb } from './db';
import type { AuraUser, PlanTier } from './types';

export type { PlanTier } from './types';

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const ACCESS_TOKEN_TTL = 15 * 60 * 1000; // 15 minutes
const REFRESH_TOKEN_TTL = 30 * 24 * 60 * 60 * 1000; // 30 days
const OTP_TTL = 10 * 60 * 1000; // 10 minutes

export interface JwtPayload {
  userId: string;
  email: string;
  tier: PlanTier;
  type: 'access' | 'refresh';
  iat: number;
  exp: number;
}

export interface OtpRecord {
  email: string;
  code: string;
  expiresAt: number;
  attempts: number;
  purpose: 'signup' | 'signin' | 'verify';
}

// Base64URL encode (no padding)
function base64UrlEncode(data: Buffer | string): string {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

// Base64URL decode
function base64UrlDecode(str: string): Buffer {
  let padded = str.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4) padded += '=';
  return Buffer.from(padded, 'base64');
}

// Simple HS256 JWT implementation
export function signJwt(payload: Omit<JwtPayload, 'iat' | 'exp'>, ttl: number): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = { ...payload, iat: now, exp: now + Math.floor(ttl / 1000) };
  const header = { alg: 'HS256', typ: 'JWT' };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();
  return `${encodedHeader}.${encodedPayload}.${base64UrlEncode(signature)}`;
}

export function verifyJwt(token: string): JwtPayload | null {
  try {
    const [encodedHeader, encodedPayload, encodedSignature] = token.split('.');
    if (!encodedHeader || !encodedPayload || !encodedSignature) return null;

    const expectedSignature = crypto
      .createHmac('sha256', JWT_SECRET)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest();

    if (!crypto.timingSafeEqual(base64UrlDecode(encodedSignature), expectedSignature)) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(encodedPayload).toString()) as JwtPayload;
    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null; // Expired
    }
    return payload;
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100_000, 32, 'sha256').toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const computed = crypto.pbkdf2Sync(password, salt, 100_000, 32, 'sha256').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(computed));
}

export function generateOtp(): string {
  return crypto.randomInt(100_000, 1_000_000).toString().padStart(6, '0');
}

export function createTokens(user: AuraUser): { accessToken: string; refreshToken: string } {
  const accessToken = signJwt({ userId: user.id, email: user.email, tier: user.tier, type: 'access' }, ACCESS_TOKEN_TTL);
  const refreshToken = signJwt({ userId: user.id, email: user.email, tier: user.tier, type: 'refresh' }, REFRESH_TOKEN_TTL);
  return { accessToken, refreshToken };
}

// OTP storage (in-memory for prototype; use Redis in production)
const otpStore = new Map<string, OtpRecord>();

export function storeOtp(email: string, code: string, purpose: OtpRecord['purpose']): void {
  otpStore.set(`${purpose}:${email}`, {
    email,
    code,
    expiresAt: Date.now() + OTP_TTL,
    attempts: 0,
    purpose,
  });
}

export function verifyOtp(email: string, code: string, purpose: OtpRecord['purpose']): { valid: boolean; error?: string } {
  const key = `${purpose}:${email}`;
  const record = otpStore.get(key);
  if (!record) return { valid: false, error: 'OTP not found or expired' };
  if (Date.now() > record.expiresAt) {
    otpStore.delete(key);
    return { valid: false, error: 'OTP expired' };
  }
  if (record.attempts >= 5) {
    otpStore.delete(key);
    return { valid: false, error: 'Too many attempts' };
  }
  if (record.code !== code) {
    record.attempts++;
    return { valid: false, error: 'Invalid code' };
  }
  otpStore.delete(key);
  return { valid: true };
}

// User management
export function createUser(email: string, displayName: string, passwordHash: string, tier: PlanTier = 'free', locale: 'en' | 'hi' = 'en'): AuraUser {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO users (id, email, display_name, password_hash, tier, locale, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, email.toLowerCase(), displayName, passwordHash, tier, locale, now);
  return { id, email: email.toLowerCase(), displayName, tier, locale, createdAt: now };
}

export function getUserByEmail(email: string): AuraUser | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase()) as
    | { id: string; email: string; display_name: string; password_hash: string; tier: PlanTier; locale: 'en' | 'hi'; created_at: string }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    tier: row.tier,
    locale: row.locale,
    createdAt: row.created_at,
  };
}

export function getUserById(id: string): AuraUser | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
    | { id: string; email: string; display_name: string; password_hash: string; tier: PlanTier; locale: 'en' | 'hi'; created_at: string }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    tier: row.tier,
    locale: row.locale,
    createdAt: row.created_at,
  };
}

export function updateUserTier(userId: string, tier: PlanTier): void {
  const db = getDb();
  db.prepare('UPDATE users SET tier = ? WHERE id = ?').run(tier, userId);
}

// API Tokens (for Pro tier)
export function createApiToken(userId: string, label: string): { token: string; prefix: string; id: string } {
  const db = getDb();
  const token = `aura_${crypto.randomBytes(24).toString('hex')}`;
  const prefix = token.slice(0, 12);
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO api_tokens (id, user_id, label, token_hash, prefix, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, userId, label, tokenHash, prefix, now);
  return { token, prefix, id };
}

export function verifyApiToken(token: string): AuraUser | null {
  const db = getDb();
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row = db.prepare(
    'SELECT u.* FROM users u JOIN api_tokens t ON u.id = t.user_id WHERE t.token_hash = ? AND t.revoked = 0'
  ).get(tokenHash) as
    | { id: string; email: string; display_name: string; password_hash: string; tier: PlanTier; locale: 'en' | 'hi'; created_at: string }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    tier: row.tier,
    locale: row.locale,
    createdAt: row.created_at,
  };
}

export function listApiTokens(userId: string): Array<{ id: string; label: string; prefix: string; createdAt: string; revoked: boolean }> {
  const db = getDb();
  const rows = db.prepare('SELECT id, label, prefix, created_at, revoked FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC').all(userId) as Array<{
    id: string; label: string; prefix: string; created_at: string; revoked: number;
  }>;
  return rows.map(r => ({ ...r, revoked: Boolean(r.revoked), createdAt: r.created_at }));
}

export function revokeApiToken(userId: string, tokenId: string): boolean {
  const db = getDb();
  const res = db.prepare('UPDATE api_tokens SET revoked = 1 WHERE id = ? AND user_id = ?').run(tokenId, userId);
  return res.changes > 0;
}

// Tier limits - UNLIMITED for personal use
export const TIER_LIMITS: Record<PlanTier, { dailyChat: number; dailyAgent: number; dailyVoiceMin: number }> = {
  free: { dailyChat: -1, dailyAgent: -1, dailyVoiceMin: -1 }, // -1 = unlimited
  plus: { dailyChat: -1, dailyAgent: -1, dailyVoiceMin: -1 },
  pro: { dailyChat: -1, dailyAgent: -1, dailyVoiceMin: -1 },
};

export function checkQuota(userId: string, tier: PlanTier, type: 'chat' | 'agent' | 'voice', amount = 1): { allowed: boolean; remaining: number; resetAt: string } {
  // Always allow - unlimited for personal use
  const db = getDb();
  const dayKey = new Date().toISOString().split('T')[0];
  
  // Track usage for stats but don't enforce limits
  const row = db.prepare('SELECT * FROM usage_quotas WHERE user_id = ? AND day_key = ?').get(userId, dayKey) as
    | { user_id: string; day_key: string; chat_count: number; agent_count: number; voice_seconds: number }
    | undefined;

  if (row) {
    const col = type === 'chat' ? 'chat_count' : type === 'agent' ? 'agent_count' : 'voice_seconds';
    const inc = type === 'voice' ? amount * 60 : amount;
    db.prepare(`UPDATE usage_quotas SET ${col} = ${col} + ? WHERE user_id = ? AND day_key = ?`).run(inc, userId, dayKey);
  } else {
    const chat = type === 'chat' ? amount : 0;
    const agent = type === 'agent' ? amount : 0;
    const voice = type === 'voice' ? amount * 60 : 0;
    db.prepare('INSERT INTO usage_quotas (user_id, day_key, chat_count, agent_count, voice_seconds) VALUES (?, ?, ?, ?, ?)').run(userId, dayKey, chat, agent, voice);
  }

  return { allowed: true, remaining: Infinity, resetAt: new Date(Date.now() + 86400000).toISOString() };
}

export function getQuotaSnapshot(userId: string, tier: PlanTier): { tier: PlanTier; dailyChatLimit: number; dailyChatUsed: number; dailyAgentLimit: number; dailyAgentUsed: number; dailyVoiceMinLimit: number; dailyVoiceMinUsed: number } {
  const db = getDb();
  const dayKey = new Date().toISOString().split('T')[0];
  const limits = TIER_LIMITS[tier];
  const row = db.prepare('SELECT * FROM usage_quotas WHERE user_id = ? AND day_key = ?').get(userId, dayKey) as
    | { user_id: string; day_key: string; chat_count: number; agent_count: number; voice_seconds: number }
    | undefined;
  return {
    tier,
    dailyChatLimit: limits.dailyChat,
    dailyChatUsed: row?.chat_count ?? 0,
    dailyAgentLimit: limits.dailyAgent,
    dailyAgentUsed: row?.agent_count ?? 0,
    dailyVoiceMinLimit: limits.dailyVoiceMin,
    dailyVoiceMinUsed: Math.floor((row?.voice_seconds ?? 0) / 60),
  };
}

// Compatibility function for existing routes
export function resolveUserFromRequest(req: Request): {
  userId: string;
  tier: PlanTier;
  authenticated: boolean;
  user: AuraUser | null;
} {
  // Check Authorization header for API token
  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const user = verifyApiToken(token);
    if (user) return { userId: user.id, tier: user.tier, authenticated: true, user };
  }

  // Check cookie for access token
  const cookieHeader = req.headers.get('cookie') || '';
  const accessTokenMatch = cookieHeader.match(/access_token=([^;]+)/);
  if (accessTokenMatch) {
    const payload = verifyJwt(decodeURIComponent(accessTokenMatch[1]));
    if (payload && payload.type === 'access') {
      const user = getUserById(payload.userId);
      return { userId: payload.userId, tier: payload.tier, authenticated: !!user, user };
    }
  }

  // Fallback to default user (for prototype compatibility)
  return { userId: 'default', tier: 'free', authenticated: false, user: null };
}