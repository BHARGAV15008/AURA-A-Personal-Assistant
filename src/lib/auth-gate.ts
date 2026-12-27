import crypto from 'node:crypto';
import { getDb } from './db';
import { redactSensitiveOutput } from './policy';
import { FACE_DESCRIPTOR_DIM } from './face-descriptor';

/**
 * Biometric Voice + Face Authentication Gate
 * Single-user local-first: only the enrolled owner may execute gestures,
 * voice commands, desktop actions, and file system writes.
 *
 * Voice profiles live in `voice_profiles` and are owned by `src/lib/voiceprint.ts`
 * (spectral voiceprint + rhythm envelope, challenge-response verification).
 * This module owns face profiles, face liveness challenges and auth sessions.
 */
export type AuthPolicyMode = 'voice-or-face' | 'strict-mfa' | 'face-only' | 'voice-only' | 'disabled';

export interface FaceProfile {
  id: string;
  name: string;
  signature: string; // base64 JSON of Float32Array (40-D craniofacial)
  appearancePatch: string; // base64 image patch
  createdAt: string;
  usageCount: number;
}

export interface AuthSession {
  id: string;
  mode: AuthPolicyMode;
  voiceVerified: boolean;
  faceVerified: boolean;
  verifiedAt: number;
  ttlMs: number;
  locked: boolean;
  lockReason: string | null;
}

export interface AuthGateResult {
  authorized: boolean;
  mode: AuthPolicyMode;
  voiceRequired: boolean;
  faceRequired: boolean;
  voiceOk: boolean;
  faceOk: boolean;
  reason: string | null;
  sessionId: string | null;
  httpStatus: number;
}

export type FaceLivenessAction = 'blink' | 'smile' | 'open-mouth';

export interface FaceLivenessFrame {
  signature: string;
  /** MediaPipe blendshape scores 0..1. */
  blink?: number;
  smile?: number;
  jawOpen?: number;
  /** Milliseconds from capture start. */
  t?: number;
}

export interface FaceChallenge {
  token: string;
  challenge: FaceLivenessAction;
  instruction: string;
  expiresAt: number;
}

export interface FaceVerifyResult {
  ok: boolean;
  matchedId?: string;
  score?: number;
  liveness?: FaceLivenessAction;
  error?: string;
  httpStatus?: number;
}

const DB_FACE_TABLE = 'face_profiles';
const DB_FACE_CHALLENGES_TABLE = 'face_challenges';
const DB_AUTH_SESSIONS_TABLE = 'auth_sessions';
const DB_AUDIT_LOG_TABLE = 'auth_audit_logs';

const DEFAULT_MODE: AuthPolicyMode = 'voice-or-face';
const SESSION_TTL_MS = 15 * 60 * 1000; // 15 minutes
const FACE_MATCH_THRESHOLD = 0.68;
const FACE_CHALLENGE_TTL_MS = 60_000;
const auditThrottle = new Map<string, number>();

const FACE_LIVENESS_ACTIONS: FaceLivenessAction[] = ['blink', 'smile', 'open-mouth'];
const FACE_CHALLENGE_INSTRUCTIONS: Record<FaceLivenessAction, string> = {
  blink: 'Blink both eyes once',
  smile: 'Smile broadly',
  'open-mouth': 'Open your mouth wide',
};

function ensureTables(): void {
  const db = getDb();

  try {
    db.prepare(
      `CREATE TABLE IF NOT EXISTS ${DB_FACE_TABLE} (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        signature TEXT NOT NULL,
        appearance_patch TEXT NOT NULL,
        created_at TEXT NOT NULL,
        usage_count INTEGER DEFAULT 0
      )`
    ).run();
  } catch {
    // table may already exist
  }
  try { db.prepare(`ALTER TABLE ${DB_FACE_TABLE} ADD COLUMN signature TEXT NOT NULL DEFAULT ''`).run(); } catch { /* ignore */ }
  try { db.prepare(`ALTER TABLE ${DB_FACE_TABLE} ADD COLUMN appearance_patch TEXT NOT NULL DEFAULT ''`).run(); } catch { /* ignore */ }
  try { db.prepare(`ALTER TABLE ${DB_FACE_TABLE} ADD COLUMN usage_count INTEGER DEFAULT 0`).run(); } catch { /* ignore */ }

  try {
    db.prepare(
      `CREATE TABLE IF NOT EXISTS ${DB_FACE_CHALLENGES_TABLE} (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL DEFAULT 'default',
        challenge TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        used INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
      )`
    ).run();
  } catch {
    // table may already exist
  }

  try {
    db.prepare(
      `CREATE TABLE IF NOT EXISTS ${DB_AUTH_SESSIONS_TABLE} (
        id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        voice_verified INTEGER DEFAULT 0,
        face_verified INTEGER DEFAULT 0,
        verified_at INTEGER NOT NULL,
        ttl_ms INTEGER NOT NULL,
        locked INTEGER DEFAULT 0,
        lock_reason TEXT,
        created_at TEXT NOT NULL
      )`
    ).run();
  } catch {
    // table may already exist
  }
  try { db.prepare(`ALTER TABLE ${DB_AUTH_SESSIONS_TABLE} ADD COLUMN voice_verified INTEGER DEFAULT 0`).run(); } catch { /* ignore */ }
  try { db.prepare(`ALTER TABLE ${DB_AUTH_SESSIONS_TABLE} ADD COLUMN face_verified INTEGER DEFAULT 0`).run(); } catch { /* ignore */ }
  try { db.prepare(`ALTER TABLE ${DB_AUTH_SESSIONS_TABLE} ADD COLUMN verified_at INTEGER NOT NULL DEFAULT 0`).run(); } catch { /* ignore */ }
  try { db.prepare(`ALTER TABLE ${DB_AUTH_SESSIONS_TABLE} ADD COLUMN ttl_ms INTEGER NOT NULL DEFAULT 900000`).run(); } catch { /* ignore */ }
  try { db.prepare(`ALTER TABLE ${DB_AUTH_SESSIONS_TABLE} ADD COLUMN locked INTEGER DEFAULT 0`).run(); } catch { /* ignore */ }
  try { db.prepare(`ALTER TABLE ${DB_AUTH_SESSIONS_TABLE} ADD COLUMN lock_reason TEXT`).run(); } catch { /* ignore */ }

  try {
    db.prepare(
      `CREATE TABLE IF NOT EXISTS ${DB_AUDIT_LOG_TABLE} (
        id TEXT PRIMARY KEY,
        action TEXT NOT NULL,
        authorized INTEGER DEFAULT 0,
        mode TEXT,
        voice_ok INTEGER,
        face_ok INTEGER,
        reason TEXT,
        ip TEXT,
        created_at TEXT NOT NULL
      )`
    ).run();
  } catch {
    // table may already exist
  }
}

function initDb(): void {
  ensureTables();
}

/** Decode a base64 JSON numeric vector, validating shape and finiteness. */
function decodeVector(base64Json: string, expectedDim?: number): Float32Array | null {
  try {
    const parsed = JSON.parse(Buffer.from(base64Json, 'base64').toString('utf8')) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    if (expectedDim && parsed.length !== expectedDim) return null;
    const out = new Float32Array(parsed.length);
    for (let i = 0; i < parsed.length; i++) {
      const n = parsed[i];
      if (typeof n !== 'number' || !Number.isFinite(n)) return null;
      out[i] = n;
    }
    return out;
  } catch {
    return null;
  }
}

function vectorCosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function clamp01(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.max(0, Math.min(1, n));
}

function randomId(): string {
  return crypto.randomBytes(16).toString('hex');
}

function nowIso(): string {
  return new Date().toISOString();
}

// ---------------------------------------------------------------------------
// Face enrollment + liveness-verified face authentication
// ---------------------------------------------------------------------------

/**
 * Enroll a face profile from a base64 signature (40-D craniofacial) + appearance patch.
 */
export function enrollFaceProfile(
  name: string,
  signatureBase64Json: string,
  appearancePatchBase64: string
): { ok: boolean; id?: string; error?: string } {
  initDb();
  const db = getDb();
  if (!decodeVector(signatureBase64Json, FACE_DESCRIPTOR_DIM)) {
    return {
      ok: false,
      error: `Face signature must be a base64 JSON array of ${FACE_DESCRIPTOR_DIM} finite numbers.`,
    };
  }
  if (typeof appearancePatchBase64 !== 'string' || !appearancePatchBase64) {
    return { ok: false, error: 'Face appearance patch is required.' };
  }
  const patch = appearancePatchBase64.replace(/^data:image\/[a-z+]+;base64,/, '').replace(/\s+/g, '');
  if (patch.length > 300_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(patch)) {
    return { ok: false, error: 'Face appearance patch must be a valid base64 image under 225 KB.' };
  }
  const id = randomId();
  try {
    db.prepare(
      `INSERT INTO ${DB_FACE_TABLE} (id, name, signature, appearance_patch, created_at, usage_count) VALUES (?, ?, ?, ?, ?, 0)`
    ).run(id, name.trim() || 'Face Profile', signatureBase64Json, patch, nowIso());
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Face enrollment failed.' };
  }
}

/** Issue a single-use random liveness action that must be observed in the verify frames. */
export function issueFaceChallenge(): FaceChallenge {
  initDb();
  const db = getDb();
  const challenge = FACE_LIVENESS_ACTIONS[crypto.randomInt(0, FACE_LIVENESS_ACTIONS.length)];
  const token = randomId();
  const expiresAt = Date.now() + FACE_CHALLENGE_TTL_MS;
  db.prepare(
    `INSERT INTO ${DB_FACE_CHALLENGES_TABLE} (token, user_id, challenge, expires_at, used, created_at)
     VALUES (?, 'default', ?, ?, 0, ?)`
  ).run(token, challenge, expiresAt, nowIso());
  return {
    token,
    challenge,
    instruction: FACE_CHALLENGE_INSTRUCTIONS[challenge],
    expiresAt,
  };
}

function livenessActionDetected(action: FaceLivenessAction, frames: FaceLivenessFrame[]): boolean {
  const read = (key: 'blink' | 'smile' | 'jawOpen'): number[] => frames.map((f) => clamp01(f[key]));
  if (action === 'blink') {
    const b = read('blink');
    const peak = Math.max(...b);
    const trough = Math.min(...b);
    return peak >= 0.4 && trough <= 0.35 && peak - trough >= 0.18;
  }
  if (action === 'smile') {
    const s = read('smile');
    const peak = Math.max(...s);
    const trough = Math.min(...s);
    return peak >= 0.28 && peak - trough >= 0.15;
  }
  const j = read('jawOpen');
  const peak = Math.max(...j);
  const trough = Math.min(...j);
  return peak >= 0.28 && peak - trough >= 0.15;
}

/**
 * Verify a multi-frame face capture against the issued liveness challenge and
 * enrolled profiles. Defeats static photos / replayed single descriptors:
 * requires a single-use random action (blink / smile / open-mouth) across
 * distinct, geometrically consistent live frames.
 */
export function verifyFaceLiveness(
  framesInput: unknown,
  opts: { challengeToken?: string } = {}
): FaceVerifyResult {
  initDb();
  const db = getDb();

  const token = String(opts.challengeToken ?? '').trim();
  if (!token) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Liveness challenge required. Request action "face-challenge" before verifying.',
    };
  }
  const row = db
    .prepare(
      `SELECT token, challenge, expires_at, used FROM ${DB_FACE_CHALLENGES_TABLE} WHERE token = ?`
    )
    .get(token) as
    | { token: string; challenge: string; expires_at: number; used: number }
    | undefined;
  if (!row) {
    return { ok: false, httpStatus: 400, error: 'Face liveness challenge not found. Request a new challenge.' };
  }
  if (row.used) {
    return {
      ok: false,
      httpStatus: 409,
      error: 'Face liveness challenge has already been used. Request a new challenge.',
    };
  }
  // Consume the challenge on any verification attempt (prevents probing which action was drawn).
  db.prepare(`UPDATE ${DB_FACE_CHALLENGES_TABLE} SET used = 1 WHERE token = ?`).run(token);
  if (Date.now() > row.expires_at) {
    return { ok: false, httpStatus: 400, error: 'Face liveness challenge expired. Request a new challenge.' };
  }
  const challenge = row.challenge as FaceLivenessAction;
  if (!FACE_LIVENESS_ACTIONS.includes(challenge)) {
    return { ok: false, httpStatus: 400, error: 'Face liveness challenge is invalid. Request a new challenge.' };
  }

  if (!Array.isArray(framesInput) || framesInput.length < 6) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Capture at least 6 live face frames during the liveness challenge.',
    };
  }
  if (framesInput.length > 60) {
    return { ok: false, httpStatus: 400, error: 'Too many face frames submitted (max 60).' };
  }

  const decoded: Array<{ signature: string; vec: Float32Array; frame: FaceLivenessFrame; t: number }> = [];
  for (const raw of framesInput) {
    const frame = raw as FaceLivenessFrame;
    if (!frame || typeof frame.signature !== 'string') {
      return { ok: false, httpStatus: 400, error: 'Invalid face frame payload.' };
    }
    const vec = decodeVector(frame.signature, FACE_DESCRIPTOR_DIM);
    if (!vec) {
      return {
        ok: false,
        httpStatus: 400,
        error: `Face frame ${decoded.length} is not a valid ${FACE_DESCRIPTOR_DIM}-D descriptor.`,
      };
    }
    if (typeof frame.t !== 'number' || !Number.isFinite(frame.t)) {
      return { ok: false, httpStatus: 400, error: 'Each face frame requires a timestamp t (ms).' };
    }
    decoded.push({ signature: frame.signature, vec, frame, t: frame.t });
  }

  const times = decoded.map((d) => d.t);
  const span = Math.max(...times) - Math.min(...times);
  if (span < 400) {
    return { ok: false, httpStatus: 400, error: 'Face frame sequence too short (need at least 400 ms of live capture).' };
  }
  const uniqueSignatures = new Set(decoded.map((d) => d.signature));
  if (uniqueSignatures.size < Math.min(5, decoded.length)) {
    return { ok: false, httpStatus: 401, error: 'Liveness failed: static or replayed frame sequence detected.' };
  }

  const dim = decoded[0].vec.length;
  const centroid = new Float32Array(dim);
  for (const d of decoded) {
    for (let i = 0; i < dim; i++) centroid[i] += d.vec[i] / decoded.length;
  }
  const consistency = decoded.map((d) => vectorCosine(d.vec, centroid));
  const consistentFraction = consistency.filter((s) => s >= 0.85).length / consistency.length;
  if (median(consistency) < 0.9 || consistentFraction < 0.7) {
    return {
      ok: false,
      httpStatus: 401,
      liveness: challenge,
      error: 'Liveness failed: face geometry varied too much between frames. Hold your face in frame and retry.',
    };
  }

  if (!livenessActionDetected(challenge, decoded.map((d) => d.frame))) {
    return {
      ok: false,
      httpStatus: 401,
      liveness: challenge,
      error: `Liveness check failed: did not detect the requested "${challenge}" action.`,
    };
  }

  const rows = db
    .prepare(`SELECT id, name, signature FROM ${DB_FACE_TABLE}`)
    .all() as Array<{ id: string; name: string; signature: string }>;
  if (rows.length === 0) {
    return { ok: false, httpStatus: 401, liveness: challenge, error: 'No face profile enrolled yet.' };
  }

  let bestSeen: { id: string; score: number } = { id: '', score: -1 };
  let bestQualified: { id: string; score: number } | null = null;
  const neededPassFrames = Math.ceil(decoded.length * 0.6);

  for (const r of rows) {
    const stored = decodeVector(r.signature, FACE_DESCRIPTOR_DIM);
    if (!stored) continue;
    const perFrame = decoded.map((d) => vectorCosine(d.vec, stored));
    const score = median(perFrame);
    if (score > bestSeen.score) bestSeen = { id: r.id, score };
    const passFrames = perFrame.filter((s) => s >= FACE_MATCH_THRESHOLD).length;
    if (score >= FACE_MATCH_THRESHOLD && passFrames >= neededPassFrames) {
      if (!bestQualified || score > bestQualified.score) bestQualified = { id: r.id, score };
    }
  }

  if (!bestQualified) {
    return {
      ok: false,
      httpStatus: 401,
      liveness: challenge,
      matchedId: bestSeen.id || undefined,
      score: bestSeen.score >= 0 ? bestSeen.score : undefined,
      error: 'Face not recognised across the liveness frames. Retry with steady lighting or re-enroll.',
    };
  }

  try {
    db.prepare(`UPDATE ${DB_FACE_TABLE} SET usage_count = usage_count + 1 WHERE id = ?`).run(bestQualified.id);
  } catch {
    // ignore counter failure
  }
  return {
    ok: true,
    matchedId: bestQualified.id,
    score: bestQualified.score,
    liveness: challenge,
  };
}

/**
 * List enrolled face profiles.
 */
export function listFaceProfiles(): FaceProfile[] {
  initDb();
  const db = getDb();
  return db
    .prepare(`SELECT id, name, signature, appearance_patch, created_at, usage_count FROM ${DB_FACE_TABLE}`)
    .all() as unknown as FaceProfile[];
}

export function deleteFaceProfile(id: string): { ok: boolean; error?: string } {
  initDb();
  const db = getDb();
  try {
    db.prepare(`DELETE FROM ${DB_FACE_TABLE} WHERE id = ?`).run(id);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Delete failed.' };
  }
}

// ---------------------------------------------------------------------------
// Auth sessions
// ---------------------------------------------------------------------------

/**
 * Create an auth session after successful verification.
 */
export function createAuthSession(mode: AuthPolicyMode, voiceOk: boolean, faceOk: boolean): AuthSession {
  initDb();
  const db = getDb();
  const id = randomId();
  const now = Date.now();
  const session: AuthSession = {
    id,
    mode,
    voiceVerified: voiceOk,
    faceVerified: faceOk,
    verifiedAt: now,
    ttlMs: SESSION_TTL_MS,
    locked: false,
    lockReason: null,
  };
  try {
    db.prepare(
      `INSERT INTO ${DB_AUTH_SESSIONS_TABLE} (id, mode, voice_verified, face_verified, verified_at, ttl_ms, locked, lock_reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?)`
    ).run(id, mode, voiceOk ? 1 : 0, faceOk ? 1 : 0, now, SESSION_TTL_MS, nowIso());
  } catch {
    // session creation non-fatal; still return session object
  }
  return session;
}

/**
 * Get the current valid auth session (if any).
 */
export function getAuthSession(sessionId?: string): AuthSession | null {
  initDb();
  const db = getDb();
  const id = sessionId || 'default';
  const row = db
    .prepare(
      `SELECT id, mode, voice_verified, face_verified, verified_at, ttl_ms, locked, lock_reason FROM ${DB_AUTH_SESSIONS_TABLE} WHERE id = ?`
    )
    .get(id) as
    | {
        id: string;
        mode: string;
        voice_verified: number;
        face_verified: number;
        verified_at: number;
        ttl_ms: number;
        locked: number;
        lock_reason: string | null;
      }
    | undefined;
  if (!row) return null;
  const now = Date.now();
  const session: AuthSession = {
    id: row.id,
    mode: row.mode as AuthPolicyMode,
    voiceVerified: Boolean(row.voice_verified),
    faceVerified: Boolean(row.face_verified),
    verifiedAt: row.verified_at,
    ttlMs: row.ttl_ms,
    locked: Boolean(row.locked),
    lockReason: row.lock_reason,
  };
  if (session.locked) return session;
  if (now - session.verifiedAt > session.ttlMs) {
    try {
      db.prepare(`DELETE FROM ${DB_AUTH_SESSIONS_TABLE} WHERE id = ?`).run(id);
    } catch {
      // ignore
    }
    return null;
  }
  return session;
}

/**
 * Server-side session issuance after a successful biometric match.
 * Never call this from a request body: only verify handlers may issue sessions.
 * Existing verified factors on a valid `existingSessionId` are merged in so
 * voice-then-face gives a full MFA session.
 */
export function issueVerifiedSession(input: {
  voice?: boolean;
  face?: boolean;
  existingSessionId?: string | null;
}): AuthSession | null {
  initDb();
  const db = getDb();
  const existing = input.existingSessionId ? getAuthSession(input.existingSessionId) : null;
  const voiceOk = Boolean(input.voice || existing?.voiceVerified);
  const faceOk = Boolean(input.face || existing?.faceVerified);
  if (!voiceOk && !faceOk) return null;
  if (existing) {
    try {
      db.prepare(`DELETE FROM ${DB_AUTH_SESSIONS_TABLE} WHERE id = ?`).run(existing.id);
    } catch {
      // ignore
    }
  }
  return createAuthSession(DEFAULT_MODE, voiceOk, faceOk);
}

/**
 * True when the session ID refers to a live, unlocked session that satisfies the
 * active biometric policy. Used by route handlers that gate execution inside a
 * longer-lived request (chat tool calls, instant commands).
 */
export function hasAuthorizedExecutionSession(sessionId: string | null | undefined): boolean {
  if (!sessionId || sessionId === 'default') {
    return DEFAULT_MODE === 'disabled';
  }
  const session = getAuthSession(sessionId);
  if (!session || session.locked) return false;
  switch (session.mode) {
    case 'disabled':
      return true;
    case 'strict-mfa':
      return session.voiceVerified && session.faceVerified;
    case 'voice-only':
      return session.voiceVerified;
    case 'face-only':
      return session.faceVerified;
    case 'voice-or-face':
    default:
      return session.voiceVerified || session.faceVerified;
  }
}

/**
 * Lock the auth session (e.g. after failed attempts).
 * Locked sessions can only be replaced by re-verifying voice or face.
 */
export function lockAuthSession(sessionId: string, reason: string): void {
  initDb();
  const db = getDb();
  try {
    db.prepare(
      `UPDATE ${DB_AUTH_SESSIONS_TABLE} SET locked = 1, lock_reason = ? WHERE id = ?`
    ).run(reason, sessionId);
  } catch {
    // ignore
  }
}

/**
 * Evaluate whether a requested action is authorized under current policy.
 * Returns HTTP status + reason for the caller to enforce.
 */
export function evaluateAuthGate(
  action: 'gesture' | 'voice' | 'desktop' | 'filesystem' | 'system',
  sessionId: string | null,
  providedVoice: boolean,
  providedFace: boolean
): AuthGateResult {
  initDb();
  const mode: AuthPolicyMode = DEFAULT_MODE;
  const voiceRequired = mode === 'voice-or-face' || mode === 'strict-mfa' || mode === 'voice-only';
  const faceRequired = mode === 'voice-or-face' || mode === 'strict-mfa' || mode === 'face-only';

  let authorized = false;
  let reason: string | null = null;
  let httpStatus = 200;

  if (mode === 'disabled') {
    authorized = true;
  } else {
    const session = sessionId ? getAuthSession(sessionId) : null;
    const sessionVoice = session?.voiceVerified ?? false;
    const sessionFace = session?.faceVerified ?? false;
    const sessionLocked = session?.locked ?? false;

    if (sessionLocked) {
      authorized = false;
      reason = 'Session locked. Re-verify with voice or face.';
      httpStatus = 403;
    } else if (mode === 'strict-mfa') {
      authorized = providedVoice && providedFace && sessionVoice && sessionFace;
      reason = authorized ? null : 'Strict MFA: both voice and face verification required.';
      httpStatus = authorized ? 200 : 403;
    } else if (mode === 'voice-or-face') {
      authorized = (providedVoice && sessionVoice) || (providedFace && sessionFace);
      reason = authorized ? null : 'Voice OR face verification required.';
      httpStatus = authorized ? 200 : 403;
    } else if (mode === 'voice-only') {
      authorized = providedVoice && sessionVoice;
      reason = authorized ? null : 'Voice verification required.';
      httpStatus = authorized ? 200 : 403;
    } else if (mode === 'face-only') {
      authorized = providedFace && sessionFace;
      reason = authorized ? null : 'Face verification required.';
      httpStatus = authorized ? 200 : 403;
    }
  }

  // Audit log (throttled per action/outcome so 30 Hz gesture pointer traffic
  // doesn't flood the table while still recording first use and failures).
  try {
    const throttleKey = `${action}:${authorized ? 'ok' : 'deny'}`;
    const last = auditThrottle.get(throttleKey) ?? 0;
    const now = Date.now();
    if (now - last >= 5000) {
      auditThrottle.set(throttleKey, now);
      const db = getDb();
      db.prepare(
        `INSERT INTO ${DB_AUDIT_LOG_TABLE} (id, action, authorized, mode, voice_ok, face_ok, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(randomId(), action, authorized ? 1 : 0, mode, providedVoice ? 1 : 0, providedFace ? 1 : 0, reason, nowIso());
    }
  } catch {
    // ignore audit failures
  }

  return {
    authorized,
    mode,
    voiceRequired,
    faceRequired,
    voiceOk: providedVoice,
    faceOk: providedFace,
    reason,
    sessionId,
    httpStatus,
  };
}

/**
 * Redact any biometric payloads before returning to client (never return raw embeddings).
 */
export function sanitizeBiometricPayload(input: unknown): unknown {
  const redacted = redactSensitiveOutput(JSON.stringify(input));
  try {
    return JSON.parse(redacted.sanitized);
  } catch {
    return { redacted: true };
  }
}

export { DEFAULT_MODE };
