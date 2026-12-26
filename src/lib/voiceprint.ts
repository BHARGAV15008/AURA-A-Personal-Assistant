import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { getDb } from './db';
import type { AuraLanguage, PersonaTone, VoiceProfile } from './types';

const execFileAsync = promisify(execFile);

const CHALLENGE_WORDS = [
  'amber', 'beacon', 'cipher', 'delta', 'echo', 'falcon', 'granite', 'harbor',
  'indigo', 'jasper', 'kestrel', 'lantern', 'meadow', 'nebula', 'obsidian', 'prism',
  'quartz', 'ripple', 'saffron', 'timber', 'umbra', 'velvet', 'willow', 'zenith',
];

export const PASS_THRESHOLD = 0.72;
export const REVIEW_THRESHOLD = 0.6;
export const ENVELOPE_BINS = 64;
export const VOICEPRINT_DIM = 32;

export interface VoiceFeatures {
  envelope: number[];
  durationMs: number;
  cv: number;
  /** 32-D spectral voiceprint (12 MFCC means + 12 MFCC stds + spectral shape stats). */
  embedding?: number[];
}

export interface VoiceScoreResult {
  score: number;
  band: 'pass' | 'review' | 'fail';
  unlocked: boolean;
  flatTonePenalized: boolean;
  spectralUsed: boolean;
  spectralScore: number | null;
}

export interface ChallengeVerifyResult {
  score: number;
  band: 'pass' | 'review' | 'fail';
  unlocked: boolean;
  profileId: string;
  reason: string;
  transcriptVerified: boolean | null;
  spectralUsed: boolean;
}

let voiceColumnsEnsured = false;

function ensureVoiceColumns(): void {
  if (voiceColumnsEnsured) return;
  const db = getDb();
  const cols = db.prepare('PRAGMA table_info(voice_profiles)').all() as Array<{ name: string }>;
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('embedding')) {
    try { db.prepare("ALTER TABLE voice_profiles ADD COLUMN embedding TEXT NOT NULL DEFAULT ''").run(); } catch { /* ignore */ }
  }
  if (!names.has('usage_count')) {
    try { db.prepare('ALTER TABLE voice_profiles ADD COLUMN usage_count INTEGER DEFAULT 0').run(); } catch { /* ignore */ }
  }
  voiceColumnsEnsured = true;
}

function parseNumberArray(raw: unknown): number[] | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
      return parsed as number[];
    }
  } catch {
    // ignore malformed JSON
  }
  return undefined;
}

export function parseWavPcm16(buffer: Buffer): { samples: Float32Array; sampleRate: number } | null {
  if (buffer.length < 44) return null;
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }

  let offset = 12;
  let sampleRate = 16000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;

    if (chunkId === 'fmt ' && bodyStart + 16 <= buffer.length) {
      numChannels = buffer.readUInt16LE(bodyStart + 2);
      sampleRate = buffer.readUInt32LE(bodyStart + 4);
      bitsPerSample = buffer.readUInt16LE(bodyStart + 14);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, buffer.length - bodyStart);
      break;
    }

    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataSize <= 0 || bitsPerSample !== 16) return null;

  const totalFrames = Math.floor(dataSize / (2 * numChannels));
  const samples = new Float32Array(totalFrames);

  for (let i = 0; i < totalFrames; i++) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const idx = dataOffset + (i * numChannels + ch) * 2;
      sum += buffer.readInt16LE(idx) / 32768;
    }
    samples[i] = sum / numChannels;
  }

  return { samples, sampleRate };
}

export async function decodeAudioTo16kMono(audioBuffer: Buffer, mimeHint = 'audio/wav'): Promise<{ samples: Float32Array; sampleRate: number }> {
  const wav = parseWavPcm16(audioBuffer);
  if (wav && wav.sampleRate === 16000) {
    return wav;
  }

  // Use ffmpeg on PATH for webm/m4a or resampling
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aura-voice-'));
  const ext = mimeHint.includes('webm') ? 'webm' : mimeHint.includes('mp4') || mimeHint.includes('m4a') ? 'm4a' : 'wav';
  const inPath = path.join(tmpDir, `input.${ext}`);
  const outPath = path.join(tmpDir, 'out.wav');

  try {
    await fs.writeFile(inPath, audioBuffer);
    await execFileAsync('ffmpeg', ['-y', '-i', inPath, '-ac', '1', '-ar', '16000', '-f', 'wav', outPath], {
      timeout: 10000,
    });
    const outBuf = await fs.readFile(outPath);
    const parsed = parseWavPcm16(outBuf);
    if (!parsed) throw new Error('Decoded WAV could not be parsed');
    return parsed;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export function trimSilence(samples: Float32Array, threshold = 0.01): Float32Array {
  let start = 0;
  let end = samples.length - 1;
  while (start < samples.length && Math.abs(samples[start]) < threshold) start++;
  while (end > start && Math.abs(samples[end]) < threshold) end--;
  if (start >= end) return samples;
  return samples.slice(start, end + 1);
}

export function extractRmsEnvelope(samples: Float32Array, sampleRate = 16000): {
  envelope: number[];
  durationMs: number;
  cv: number;
} {
  const trimmed = trimSilence(samples);
  const durationMs = Math.round((trimmed.length / Math.max(1, sampleRate)) * 1000);
  const envelope: number[] = [];
  const binSize = Math.max(1, Math.floor(trimmed.length / ENVELOPE_BINS));

  for (let i = 0; i < ENVELOPE_BINS; i++) {
    const start = i * binSize;
    const end = i === ENVELOPE_BINS - 1 ? trimmed.length : Math.min(trimmed.length, start + binSize);
    if (start >= trimmed.length) {
      envelope.push(0);
      continue;
    }
    let sq = 0;
    for (let j = start; j < end; j++) {
      sq += trimmed[j] * trimmed[j];
    }
    envelope.push(Math.sqrt(sq / Math.max(1, end - start)));
  }

  // Normalize envelope and compute coefficient of variation (CV)
  const mean = envelope.reduce((a, b) => a + b, 0) / envelope.length;
  const variance = envelope.reduce((a, b) => a + (b - mean) ** 2, 0) / envelope.length;
  const std = Math.sqrt(variance);
  const cv = mean > 1e-6 ? Number((std / mean).toFixed(4)) : 0;

  const norm = Math.sqrt(envelope.reduce((a, b) => a + b * b, 0));
  const normalized = norm > 1e-9 ? envelope.map((v) => Number((v / norm).toFixed(6))) : envelope;

  return { envelope: normalized, durationMs, cv };
}

// ---------------------------------------------------------------------------
// Spectral voiceprint (MFCC + spectral shape)
// ---------------------------------------------------------------------------

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

function fftInPlace(real: Float64Array, imag: Float64Array): void {
  const n = real.length;
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const half = i + k + len / 2;
        const aRe = real[i + k];
        const aIm = imag[i + k];
        const bRe = real[half] * curRe - imag[half] * curIm;
        const bIm = real[half] * curIm + imag[half] * curRe;
        real[i + k] = aRe + bRe;
        imag[i + k] = aIm + bIm;
        real[half] = aRe - bRe;
        imag[half] = aIm - bIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

const MEL_BANDS = 24;
const MFCC_COUNT = 12;

function hzToMel(hz: number): number {
  return 2595 * Math.log10(1 + hz / 700);
}

function melToHz(mel: number): number {
  return 700 * (10 ** (mel / 2595) - 1);
}

function buildMelFilters(sampleRate: number, fftSize: number): number[][] {
  const bins = fftSize / 2;
  const melMin = hzToMel(50);
  const melMax = hzToMel(Math.min(7600, sampleRate / 2));
  const points: number[] = [];
  for (let i = 0; i < MEL_BANDS + 2; i++) {
    points.push(melToHz(melMin + ((melMax - melMin) * i) / (MEL_BANDS + 1)));
  }
  const binHz = sampleRate / fftSize;
  const filters: number[][] = [];
  for (let b = 0; b < MEL_BANDS; b++) {
    const left = points[b];
    const center = points[b + 1];
    const right = points[b + 2];
    const filter = new Array<number>(bins).fill(0);
    for (let k = 1; k < bins; k++) {
      const hz = k * binHz;
      if (hz > left && hz < right) {
        filter[k] =
          hz <= center
            ? (hz - left) / Math.max(1e-6, center - left)
            : (right - hz) / Math.max(1e-6, right - center);
      }
    }
    filters.push(filter);
  }
  return filters;
}

function hannWindow(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / Math.max(1, n - 1)));
  return w;
}

/**
 * Speaker-discriminative spectral voiceprint: 32 dims = 12 MFCC means +
 * 12 MFCC stds + mean/std of spectral centroid, spectral flatness, zero-crossing
 * rate and 85% rolloff, z-scored across dimensions for cosine comparison.
 */
export function extractVoiceEmbedding(samples: Float32Array, sampleRate = 16000): number[] {
  if (!samples.length || sampleRate < 4000) return [];
  const trimmed = trimSilence(samples, 0.008);
  const frameLen = Math.round(sampleRate * 0.025);
  if (frameLen < 64 || trimmed.length < frameLen * 3) return [];
  const hop = Math.max(1, Math.round(sampleRate * 0.01));
  const fftSize = nextPow2(frameLen);
  const bins = fftSize / 2;
  const binHz = sampleRate / fftSize;
  const win = hannWindow(frameLen);
  const melFilters = buildMelFilters(sampleRate, fftSize);

  const rawFrames: Array<{ start: number; rms: number }> = [];
  for (let start = 0; start + frameLen <= trimmed.length && rawFrames.length < 800; start += hop) {
    let sq = 0;
    for (let i = 0; i < frameLen; i++) {
      const s = trimmed[start + i];
      sq += s * s;
    }
    rawFrames.push({ start, rms: Math.sqrt(sq / frameLen) });
  }
  if (rawFrames.length < 3) return [];

  let maxRms = 0;
  for (const f of rawFrames) if (f.rms > maxRms) maxRms = f.rms;
  const gate = Math.max(0.004, maxRms * 0.12);
  const voiced = rawFrames.filter((f) => f.rms >= gate);
  if (voiced.length < 3) return [];

  const mfccSum = new Array<number>(MFCC_COUNT).fill(0);
  const mfccSq = new Array<number>(MFCC_COUNT).fill(0);
  let centroidSum = 0, centroidSq = 0;
  let flatSum = 0, flatSq = 0;
  let zcrSum = 0, zcrSq = 0;
  let rollSum = 0, rollSq = 0;
  const real = new Float64Array(fftSize);
  const imag = new Float64Array(fftSize);
  const power = new Float64Array(bins);
  let usedFrames = 0;

  for (const fr of voiced) {
    real.fill(0);
    imag.fill(0);
    for (let i = 0; i < frameLen; i++) real[i] = trimmed[fr.start + i] * win[i];
    fftInPlace(real, imag);
    let pSum = 0;
    for (let k = 0; k < bins; k++) {
      const p = real[k] * real[k] + imag[k] * imag[k];
      power[k] = p;
      pSum += p;
    }
    if (pSum < 1e-12) continue;

    const logMel = new Array<number>(MEL_BANDS);
    for (let b = 0; b < MEL_BANDS; b++) {
      let e = 0;
      const filt = melFilters[b];
      for (let k = 1; k < bins; k++) e += power[k] * filt[k];
      logMel[b] = Math.log(Math.max(e, 1e-10));
    }
    for (let c = 1; c <= MFCC_COUNT; c++) {
      let sum = 0;
      for (let b = 0; b < MEL_BANDS; b++) {
        sum += logMel[b] * Math.cos((Math.PI * c * (b + 0.5)) / MEL_BANDS);
      }
      const v = sum / MEL_BANDS;
      mfccSum[c - 1] += v;
      mfccSq[c - 1] += v * v;
    }

    let num = 0;
    let den = 0;
    for (let k = 1; k < bins; k++) {
      const mag = Math.sqrt(power[k]);
      num += k * binHz * mag;
      den += mag;
    }
    const centroid = den > 1e-9 ? num / den / 1000 : 0;

    const m = bins - 1;
    let logSum = 0;
    let linSum = 0;
    for (let k = 1; k < bins; k++) {
      const p = power[k] + 1e-12;
      logSum += Math.log(p);
      linSum += p;
    }
    const flat = Math.exp(logSum / m) / (linSum / m + 1e-12);

    let zc = 0;
    for (let i = 1; i < frameLen; i++) {
      const a = trimmed[fr.start + i - 1];
      const b = trimmed[fr.start + i];
      if ((a >= 0 && b < 0) || (a < 0 && b >= 0)) zc++;
    }
    const zcr = zc / frameLen;

    const target = pSum * 0.85;
    let acc = 0;
    let roll = 0;
    for (let k = 1; k < bins; k++) {
      acc += power[k];
      if (acc >= target) {
        roll = (k * binHz) / 1000;
        break;
      }
    }

    centroidSum += centroid;
    centroidSq += centroid * centroid;
    flatSum += flat;
    flatSq += flat * flat;
    zcrSum += zcr;
    zcrSq += zcr * zcr;
    rollSum += roll;
    rollSq += roll * roll;
    usedFrames++;
  }

  if (usedFrames < 3) return [];
  const n = usedFrames;
  const meanStd = (sum: number, sq: number): [number, number] => {
    const mean = sum / n;
    return [mean, Math.sqrt(Math.max(0, sq / n - mean * mean))];
  };

  const feats: number[] = [];
  for (let c = 0; c < MFCC_COUNT; c++) feats.push(mfccSum[c] / n);
  for (let c = 0; c < MFCC_COUNT; c++) {
    const mean = mfccSum[c] / n;
    feats.push(Math.sqrt(Math.max(0, mfccSq[c] / n - mean * mean)));
  }
  feats.push(...meanStd(centroidSum, centroidSq));
  feats.push(...meanStd(flatSum, flatSq));
  feats.push(...meanStd(zcrSum, zcrSq));
  feats.push(...meanStd(rollSum, rollSq));

  const mean = feats.reduce((a, b) => a + b, 0) / feats.length;
  const variance = feats.reduce((a, b) => a + (b - mean) ** 2, 0) / feats.length;
  const std = Math.sqrt(variance);
  if (!(std > 1e-9)) return [];

  return feats.map((v) => Number(((v - mean) / std).toFixed(5)));
}

/** Extract rhythm envelope + spectral voiceprint in one pass. */
export function extractVoiceFeatures(samples: Float32Array, sampleRate = 16000): Required<VoiceFeatures> {
  const base = extractRmsEnvelope(samples, sampleRate);
  const embedding = extractVoiceEmbedding(samples, sampleRate);
  return { ...base, embedding };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 1e-9 ? dot / denom : 0;
}

export function scoreVoiceAttempt(ref: VoiceFeatures, attempt: VoiceFeatures): VoiceScoreResult {
  const envCos = Math.max(0, Math.min(1, cosineSimilarity(ref.envelope, attempt.envelope)));
  const maxDur = Math.max(ref.durationMs, attempt.durationMs, 1);
  const minDur = Math.min(ref.durationMs, attempt.durationMs);
  const durationFit = minDur / maxDur;

  let spectralScore: number | null = null;
  if (
    Array.isArray(ref.embedding) &&
    Array.isArray(attempt.embedding) &&
    ref.embedding.length > 0 &&
    ref.embedding.length === attempt.embedding.length
  ) {
    spectralScore = Math.max(0, Math.min(1, cosineSimilarity(ref.embedding, attempt.embedding)));
  }

  // With both spectral voiceprints: timbre dominates, rhythm reinforces.
  // Legacy envelope-only profiles/tests keep the original weighting.
  let score =
    spectralScore !== null
      ? 0.7 * spectralScore + 0.22 * envCos + 0.08 * durationFit
      : 0.85 * envCos + 0.15 * durationFit;
  let flatTonePenalized = false;

  if (attempt.cv < 0.2 && ref.cv >= 0.25) {
    score *= 0.3;
    flatTonePenalized = true;
  }

  score = Number(Math.max(0, Math.min(1, score)).toFixed(4));
  const band = score >= PASS_THRESHOLD ? 'pass' : score >= REVIEW_THRESHOLD ? 'review' : 'fail';
  return {
    score,
    band,
    unlocked: band === 'pass',
    flatTonePenalized,
    spectralUsed: spectralScore !== null,
    spectralScore,
  };
}

export function listVoiceProfiles(userId?: string): VoiceProfile[] {
  ensureVoiceColumns();
  const db = getDb();
  let rows: Array<Record<string, unknown>>;
  if (userId) {
    rows = db
      .prepare('SELECT * FROM voice_profiles WHERE user_id = ? ORDER BY is_primary DESC, created_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare('SELECT * FROM voice_profiles ORDER BY is_primary DESC, created_at DESC')
      .all() as Array<Record<string, unknown>>;
  }

  return rows.map((r) => {
    const embedding = parseNumberArray(r.embedding);
    return {
      id: String(r.id),
      userId: String(r.user_id ?? 'default'),
      name: String(r.name),
      language: (r.language === 'hi' ? 'hi' : 'en') as AuraLanguage,
      tone: (r.tone === 'formal' ? 'formal' : 'friendly') as PersonaTone,
      isPrimary: Boolean(r.is_primary),
      consentDeclared: Boolean(r.consent_declared),
      consentText: String(r.consent_text ?? ''),
      envelope: parseNumberArray(r.envelope_json) ?? [],
      ...(embedding ? { embedding } : {}),
      hasVoiceprint: Boolean(embedding && embedding.length > 0),
      durationMs: Number(r.duration_ms ?? 0),
      cv: Number(r.cv ?? 0),
      cloningEngine: String(r.cloning_engine ?? 'system default'),
      createdAt: String(r.created_at),
    };
  });
}

/** Client-safe profile view: no biometric feature vectors or consent text. */
export function toPublicVoiceProfile(p: VoiceProfile) {
  return {
    id: p.id,
    userId: p.userId,
    name: p.name,
    language: p.language,
    tone: p.tone,
    isPrimary: p.isPrimary,
    consentDeclared: p.consentDeclared,
    durationMs: p.durationMs,
    cv: p.cv,
    cloningEngine: p.cloningEngine,
    createdAt: p.createdAt,
    hasVoiceprint: Boolean(p.embedding && p.embedding.length > 0),
  };
}

export function createVoiceProfile(input: {
  name: string;
  language: AuraLanguage;
  tone: PersonaTone;
  consent: boolean;
  consentText?: string;
  envelope: number[];
  durationMs: number;
  cv: number;
  embedding?: number[];
  userId?: string;
}): VoiceProfile {
  if (!input.consent) {
    throw new Error('Explicit consent declaration is required before enrolling a voice profile.');
  }

  ensureVoiceColumns();
  const db = getDb();
  const userId = input.userId || 'default';
  const existingCount = (db.prepare('SELECT COUNT(*) as cnt FROM voice_profiles WHERE user_id = ?').get(userId) as { cnt: number }).cnt;
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const isPrimary = existingCount === 0 ? 1 : 0;
  const consentText = input.consentText || 'I confirm this is my own voice or used with the owner explicit consent.';
  const embedding = input.embedding && input.embedding.length > 0 ? input.embedding : undefined;

  db.prepare(
    `INSERT INTO voice_profiles
      (id, user_id, name, language, tone, is_primary, consent_declared, consent_text, envelope_json, duration_ms, cv, cloning_engine, created_at, embedding, usage_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).run(
    id,
    userId,
    input.name.trim(),
    input.language,
    input.tone,
    isPrimary,
    1,
    consentText,
    JSON.stringify(input.envelope),
    input.durationMs,
    input.cv,
    'system default (pitch/rate approx)',
    createdAt,
    embedding ? JSON.stringify(embedding) : ''
  );

  return {
    id,
    userId,
    name: input.name.trim(),
    language: input.language,
    tone: input.tone,
    isPrimary: Boolean(isPrimary),
    consentDeclared: true,
    consentText,
    envelope: input.envelope,
    ...(embedding ? { embedding } : {}),
    hasVoiceprint: Boolean(embedding),
    durationMs: input.durationMs,
    cv: input.cv,
    cloningEngine: 'system default (pitch/rate approx)',
    createdAt,
  };
}

export function deleteVoiceProfile(id: string, userId?: string): { ok: boolean } {
  const db = getDb();
  const res = userId
    ? db.prepare('DELETE FROM voice_profiles WHERE id = ? AND user_id = ?').run(id, userId)
    : db.prepare('DELETE FROM voice_profiles WHERE id = ?').run(id);
  return { ok: res.changes > 0 };
}

export function issueChallenge(profileId: string): { challengePhrase: string; token: string; expiresAt: number } {
  const db = getDb();
  const profile = db.prepare('SELECT id FROM voice_profiles WHERE id = ?').get(profileId);
  if (!profile) {
    throw new Error('Voice profile not found.');
  }

  const picked: string[] = [];
  while (picked.length < 3) {
    const word = CHALLENGE_WORDS[crypto.randomInt(0, CHALLENGE_WORDS.length)];
    if (!picked.includes(word)) picked.push(word);
  }
  const challengePhrase = picked.join(' ');
  const token = crypto.randomUUID();
  const expiresAt = Date.now() + 60_000;

  db.prepare('INSERT INTO voice_challenges (token, profile_id, phrase, expires_at, used) VALUES (?, ?, ?, ?, 0)').run(
    token,
    profileId,
    challengePhrase,
    expiresAt
  );

  return { challengePhrase, token, expiresAt };
}

/** True when every word of the phrase appears in the transcript in order. */
export function transcriptMatchesPhrase(phrase: string, transcript: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  const want = norm(phrase);
  const got = norm(transcript);
  if (want.length === 0) return false;
  let idx = 0;
  for (const token of got) {
    if (token === want[idx]) {
      idx++;
      if (idx === want.length) return true;
    }
  }
  return false;
}

export function verifyChallengeAttempt(
  token: string,
  attempt: VoiceFeatures,
  opts: { transcript?: string; requireTranscript?: boolean } = {}
): ChallengeVerifyResult {
  ensureVoiceColumns();
  const db = getDb();
  const ch = db
    .prepare('SELECT token, profile_id, phrase, expires_at, used FROM voice_challenges WHERE token = ?')
    .get(token) as
    | { token: string; profile_id: string; phrase: string; expires_at: number; used: number }
    | undefined;

  if (!ch) {
    throw new Error('Invalid challenge token.');
  }
  if (ch.used) {
    throw new Error('Challenge token has already been used.');
  }
  if (Date.now() > ch.expires_at) {
    db.prepare('UPDATE voice_challenges SET used = 1 WHERE token = ?').run(token);
    throw new Error('Challenge token expired (60 s TTL).');
  }

  db.prepare('UPDATE voice_challenges SET used = 1 WHERE token = ?').run(token);

  const profile = db
    .prepare('SELECT envelope_json, duration_ms, cv, embedding FROM voice_profiles WHERE id = ?')
    .get(ch.profile_id) as
    | { envelope_json: string; duration_ms: number; cv: number; embedding?: string }
    | undefined;

  if (!profile) {
    throw new Error('Enrolled voice profile missing.');
  }

  const refEmbedding = parseNumberArray(profile.embedding);
  const attemptEmbedding =
    Array.isArray(attempt.embedding) && attempt.embedding.length > 0 ? attempt.embedding : undefined;

  const scored = scoreVoiceAttempt(
    {
      envelope: parseNumberArray(profile.envelope_json) ?? [],
      durationMs: profile.duration_ms,
      cv: profile.cv,
      ...(refEmbedding ? { embedding: refEmbedding } : {}),
    },
    {
      envelope: attempt.envelope,
      durationMs: attempt.durationMs,
      cv: attempt.cv,
      ...(attemptEmbedding ? { embedding: attemptEmbedding } : {}),
    }
  );

  let transcriptVerified: boolean | null = null;
  if (opts.transcript !== undefined) {
    transcriptVerified = transcriptMatchesPhrase(ch.phrase, opts.transcript);
  } else if (opts.requireTranscript) {
    transcriptVerified = false;
  }

  let band: 'pass' | 'review' | 'fail' = scored.band;
  let unlocked = scored.unlocked;
  let reason: string;
  if (scored.flatTonePenalized) {
    reason = 'Flat-tone anti-spoof penalty applied';
  } else if (scored.band === 'pass') {
    reason =
      transcriptVerified === true
        ? 'Challenge passed (spectral voiceprint + spoken phrase verified)'
        : 'Challenge passed (voiceprint verified; spoken phrase not transcribed)';
  } else if (scored.band === 'review') {
    reason = 'Review band — retry challenge';
  } else {
    reason = 'Verification failed — score below threshold';
  }

  if (transcriptVerified === false) {
    unlocked = false;
    band = 'fail';
    reason =
      opts.transcript === undefined
        ? 'Challenge phrase transcription is required but was not available.'
        : 'Spoken phrase did not match the issued challenge.';
  }

  db.prepare(
    'INSERT INTO voice_audit_logs (id, profile_id, token, score, band, unlocked, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    crypto.randomUUID(),
    ch.profile_id,
    token,
    scored.score,
    band,
    unlocked ? 1 : 0,
    reason,
    new Date().toISOString()
  );

  return {
    score: scored.score,
    band,
    unlocked,
    profileId: ch.profile_id,
    reason,
    transcriptVerified,
    spectralUsed: scored.spectralUsed,
  };
}
