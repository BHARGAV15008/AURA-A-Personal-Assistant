import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { getDb } from './db';

const execFileAsync = promisify(execFile);

export interface VoiceCloneProfile {
  id: string;
  userId: string;
  name: string;
  register: 'Female' | 'Male';
  language: 'en' | 'hi';
  f0Hz: number;
  baseVoiceId: string;
  pitchTag: string;
  engine: 'elevenlabs-instant' | 'acoustic-neural-twin';
  elevenVoiceId: string | null;
  demoFilename: string;
  durationMs: number;
  createdAt: string;
}

function ensureVoiceClonesTable(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS voice_clones (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      name TEXT NOT NULL,
      register TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      f0_hz REAL NOT NULL,
      base_voice_id TEXT NOT NULL,
      pitch_tag TEXT NOT NULL,
      engine TEXT NOT NULL,
      eleven_voice_id TEXT,
      demo_filename TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);
}

function cloneStorageDir(): string {
  const dbPath = process.env.AURA_DB_PATH || path.join(process.cwd(), 'data', 'aura.db');
  return path.join(path.dirname(dbPath), 'voice_clones');
}

function parseWavPcm16(buf: Buffer): { samples: Int16Array; sampleRate: number } | null {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }
  const sampleRate = buf.readUInt32LE(24) || 16000;
  const channels = buf.readUInt16LE(22) || 1;
  const bitsPerSample = buf.readUInt16LE(34) || 16;
  if (bitsPerSample !== 16) return null;

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      const start = offset + 8;
      const end = Math.min(buf.length, start + chunkSize);
      const total = Math.floor((end - start) / (2 * channels));
      const mono = new Int16Array(total);
      for (let i = 0; i < total; i++) {
        mono[i] = buf.readInt16LE(start + i * 2 * channels);
      }
      return { samples: mono, sampleRate };
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  return null;
}

async function decodeToMono16k(buf: Buffer): Promise<{ samples: Int16Array; sampleRate: number }> {
  const direct = parseWavPcm16(buf);
  if (direct && direct.samples.length > 0) return direct;

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aura-vclone-'));
  const inPath = path.join(tmpDir, 'input.bin');
  const outPath = path.join(tmpDir, 'out.wav');
  try {
    await fs.writeFile(inPath, buf);
    await execFileAsync(
      'ffmpeg',
      ['-y', '-i', inPath, '-ac', '1', '-ar', '16000', '-f', 'wav', outPath],
      { timeout: 15000 }
    );
    const wavBuf = await fs.readFile(outPath);
    const parsed = parseWavPcm16(wavBuf);
    if (parsed && parsed.samples.length > 0) return parsed;
  } catch {
    // fallback to raw 16-bit interpretation if ffmpeg is unavailable
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }

  const count = Math.floor(buf.length / 2);
  const samples = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    samples[i] = buf.readInt16LE(i * 2);
  }
  return { samples, sampleRate: 16000 };
}

/**
 * Estimate fundamental frequency (F0 Hz) using normalized autocorrelation over voiced frames.
 */
export async function analyzeVoiceDemo(
  audioBuf: Buffer,
  preferredRegister: 'auto' | 'female' | 'male' = 'auto',
  language: 'en' | 'hi' = 'en'
): Promise<{
  f0Hz: number;
  register: 'Female' | 'Male';
  baseVoiceId: string;
  pitchTag: string;
  durationMs: number;
}> {
  const { samples, sampleRate } = await decodeToMono16k(audioBuf);
  const durationMs = Math.max(0, Math.round((samples.length / sampleRate) * 1000));

  const frameSize = Math.min(1024, samples.length);
  const minLag = Math.max(20, Math.floor(sampleRate / 340));
  const maxLag = Math.min(frameSize - 1, Math.floor(sampleRate / 70));

  const f0Candidates: number[] = [];
  if (frameSize > maxLag) {
    const step = Math.max(256, Math.floor(frameSize / 2));
    for (let start = 0; start + frameSize <= samples.length && f0Candidates.length < 24; start += step) {
      let energy = 0;
      for (let i = 0; i < frameSize; i++) {
        const s = samples[start + i] / 32768;
        energy += s * s;
      }
      const rms = Math.sqrt(energy / frameSize);
      if (rms < 0.01) continue;

      const corrs = new Float64Array(maxLag + 1);
      let bestCorr = 0;
      for (let lag = minLag; lag <= maxLag; lag++) {
        let num = 0;
        let denA = 0;
        let denB = 0;
        for (let i = 0; i < frameSize - lag; i++) {
          const a = samples[start + i] / 32768;
          const b = samples[start + i + lag] / 32768;
          num += a * b;
          denA += a * a;
          denB += b * b;
        }
        const corr = num / (Math.sqrt(denA * denB) + 1e-9);
        corrs[lag] = corr;
        if (corr > bestCorr) {
          bestCorr = corr;
        }
      }
      // Pick the first local peak >= 92% of maxCorr to avoid subharmonic (f0/2) octave errors
      let chosenLag = 0;
      if (bestCorr > 0.45) {
        const threshold = bestCorr * 0.92;
        for (let lag = minLag + 1; lag < maxLag; lag++) {
          if (corrs[lag] >= threshold && corrs[lag] >= corrs[lag - 1] && corrs[lag] >= corrs[lag + 1]) {
            chosenLag = lag;
            break;
          }
        }
      }
      if (chosenLag > 0) {
        f0Candidates.push(sampleRate / chosenLag);
      }
    }
  }

  f0Candidates.sort((a, b) => a - b);
  const medianF0 =
    f0Candidates.length > 0
      ? f0Candidates[Math.floor(f0Candidates.length / 2)]
      : preferredRegister === 'male'
        ? 122
        : 205;
  const f0Hz = Number(medianF0.toFixed(1));

  const register: 'Female' | 'Male' =
    preferredRegister === 'female'
      ? 'Female'
      : preferredRegister === 'male'
        ? 'Male'
        : f0Hz >= 165
          ? 'Female'
          : 'Male';

  let baseVoiceId: string;
  if (language === 'hi') {
    baseVoiceId = register === 'Female' ? 'hi-IN-SwaraNeural' : 'hi-IN-MadhurNeural';
  } else if (register === 'Female') {
    baseVoiceId = f0Hz >= 210 ? 'en-US-EmmaMultilingualNeural' : 'en-US-AvaMultilingualNeural';
  } else {
    baseVoiceId = f0Hz <= 115 ? 'en-US-BrianMultilingualNeural' : 'en-US-AndrewMultilingualNeural';
  }

  const refF0 = register === 'Female' ? 200 : 120;
  const delta = Math.max(-25, Math.min(25, Math.round(f0Hz - refF0)));
  const pitchTag = `${delta >= 0 ? '+' : ''}${delta}Hz`;

  return { f0Hz, register, baseVoiceId, pitchTag, durationMs };
}

async function tryElevenLabsInstantClone(
  name: string,
  audioBuf: Buffer,
  filename: string
): Promise<string | null> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) return null;
  try {
    const form = new FormData();
    form.append('name', `AURA Clone: ${name}`);
    form.append('description', 'User voice demo cloned via AURA Voice Studio');
    form.append('files', new Blob([new Uint8Array(audioBuf)]), filename || 'demo.wav');

    const res = await fetch('https://api.elevenlabs.io/v1/voices/add', {
      method: 'POST',
      headers: { 'xi-api-key': apiKey },
      body: form,
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { voice_id?: string };
    return json.voice_id || null;
  } catch {
    return null;
  }
}

export async function cloneVoiceFromDemo(opts: {
  userId: string;
  name: string;
  audioBuffer: Buffer;
  filename: string;
  preferredRegister?: 'auto' | 'female' | 'male';
  language?: 'en' | 'hi';
}): Promise<VoiceCloneProfile> {
  ensureVoiceClonesTable();
  const id = crypto.randomBytes(6).toString('hex');
  const analysis = await analyzeVoiceDemo(
    opts.audioBuffer,
    opts.preferredRegister ?? 'auto',
    opts.language ?? 'en'
  );
  const elevenVoiceId = await tryElevenLabsInstantClone(opts.name, opts.audioBuffer, opts.filename);

  const dir = cloneStorageDir();
  await fs.mkdir(dir, { recursive: true });
  const ext = path.extname(opts.filename || '').replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
  const storedFilename = `${id}${ext}`;
  await fs.writeFile(path.join(dir, storedFilename), opts.audioBuffer, { mode: 0o600 });

  const profile: VoiceCloneProfile = {
    id,
    userId: opts.userId,
    name: opts.name.trim().slice(0, 60),
    register: analysis.register,
    language: opts.language ?? 'en',
    f0Hz: analysis.f0Hz,
    baseVoiceId: analysis.baseVoiceId,
    pitchTag: analysis.pitchTag,
    engine: elevenVoiceId ? 'elevenlabs-instant' : 'acoustic-neural-twin',
    elevenVoiceId,
    demoFilename: storedFilename,
    durationMs: analysis.durationMs,
    createdAt: new Date().toISOString(),
  };

  getDb()
    .prepare(
      `INSERT INTO voice_clones (id, user_id, name, register, language, f0_hz, base_voice_id, pitch_tag, engine, eleven_voice_id, demo_filename, duration_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      profile.id,
      profile.userId,
      profile.name,
      profile.register,
      profile.language,
      profile.f0Hz,
      profile.baseVoiceId,
      profile.pitchTag,
      profile.engine,
      profile.elevenVoiceId,
      profile.demoFilename,
      profile.durationMs,
      profile.createdAt
    );

  return profile;
}

export function listVoiceClones(userId = 'default'): VoiceCloneProfile[] {
  ensureVoiceClonesTable();
  const rows = getDb()
    .prepare(
      `SELECT id, user_id, name, register, language, f0_hz, base_voice_id, pitch_tag, engine, eleven_voice_id, demo_filename, duration_ms, created_at
       FROM voice_clones WHERE user_id = ? ORDER BY created_at DESC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    name: String(r.name),
    register: r.register === 'Male' ? 'Male' : 'Female',
    language: r.language === 'hi' ? 'hi' : 'en',
    f0Hz: Number(r.f0_hz),
    baseVoiceId: String(r.base_voice_id),
    pitchTag: String(r.pitch_tag),
    engine: r.engine === 'elevenlabs-instant' ? 'elevenlabs-instant' : 'acoustic-neural-twin',
    elevenVoiceId: r.eleven_voice_id ? String(r.eleven_voice_id) : null,
    demoFilename: String(r.demo_filename),
    durationMs: Number(r.duration_ms),
    createdAt: String(r.created_at),
  }));
}

export function getVoiceClone(id: string, userId = 'default'): VoiceCloneProfile | null {
  ensureVoiceClonesTable();
  const row = getDb()
    .prepare(
      `SELECT id, user_id, name, register, language, f0_hz, base_voice_id, pitch_tag, engine, eleven_voice_id, demo_filename, duration_ms, created_at
       FROM voice_clones WHERE id = ? AND user_id = ?`
    )
    .get(id, userId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    register: row.register === 'Male' ? 'Male' : 'Female',
    language: row.language === 'hi' ? 'hi' : 'en',
    f0Hz: Number(row.f0_hz),
    baseVoiceId: String(row.base_voice_id),
    pitchTag: String(row.pitch_tag),
    engine: row.engine === 'elevenlabs-instant' ? 'elevenlabs-instant' : 'acoustic-neural-twin',
    elevenVoiceId: row.eleven_voice_id ? String(row.eleven_voice_id) : null,
    demoFilename: String(row.demo_filename),
    durationMs: Number(row.duration_ms),
    createdAt: String(row.created_at),
  };
}

export async function readVoiceCloneDemo(id: string, userId = 'default'): Promise<Buffer | null> {
  const clone = getVoiceClone(id, userId);
  if (!clone) return null;
  try {
    return await fs.readFile(path.join(cloneStorageDir(), clone.demoFilename));
  } catch {
    return null;
  }
}

export async function deleteVoiceClone(id: string, userId = 'default'): Promise<boolean> {
  const clone = getVoiceClone(id, userId);
  if (!clone) return false;
  getDb().prepare('DELETE FROM voice_clones WHERE id = ? AND user_id = ?').run(id, userId);
  await fs.rm(path.join(cloneStorageDir(), clone.demoFilename), { force: true }).catch(() => {});
  return true;
}
