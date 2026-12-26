import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { inferVoiceProvider } from './voice-catalog';
import { getVoiceClone } from './voice-clone';

const execFileAsync = promisify(execFile);

export type TtsProviderPref = 'auto' | 'local' | 'groq' | 'browser';

export interface SpeechSynthesisOptions {
  language?: 'en' | 'hi';
  tone?: 'formal' | 'friendly';
  /** Optional internet neural voice ID (Edge / ElevenLabs / OpenAI). */
  voiceId?: string;
  voiceProvider?: string;
  rate?: string;
  pitch?: string;
}

export interface SpeechSynthesisResult {
  audio: Buffer;
  contentType: string;
  provider: 'local-espeak' | 'groq-orpheus' | 'edge-neural' | 'elevenlabs' | 'openai';
  model: string;
  voice: string;
  sampleRate: number;
}

/** Strip markdown/URLs so the synthesiser speaks clean prose. */
export function plainTextForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' code block ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' link ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function ttsProviderPref(): TtsProviderPref {
  const raw = (process.env.AURA_TTS_PROVIDER || 'auto').trim().toLowerCase();
  if (raw === 'local' || raw === 'groq' || raw === 'browser') return raw;
  return 'auto';
}

let localBinPromise: Promise<string | null> | null = null;

async function resolveLocalTtsBin(): Promise<string | null> {
  if (!localBinPromise) {
    localBinPromise = (async () => {
      if (process.platform !== 'linux') return null;
      for (const bin of ['espeak-ng', 'espeak']) {
        try {
          await execFileAsync(bin, ['--version'], { timeout: 2000 });
          return bin;
        } catch {
          // try next candidate
        }
      }
      return null;
    })();
  }
  return localBinPromise;
}

async function synthesizeWithEspeak(
  text: string,
  opts: SpeechSynthesisOptions
): Promise<SpeechSynthesisResult | null> {
  const bin = await resolveLocalTtsBin();
  if (!bin) return null;

  const language = opts.language === 'hi' ? 'hi' : 'en';
  const voice = language === 'hi' ? 'hi' : process.env.AURA_ESPEAK_VOICE_EN || 'en-us';
  const tone = opts.tone === 'formal' ? 'formal' : 'friendly';
  // espeak scales: speed in words/min (default 175), pitch 0..99.
  const speed = tone === 'formal' ? 150 : 168;
  const pitch = tone === 'formal' ? 42 : 52;

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aura-tts-'));
  const inputPath = path.join(tmpDir, 'input.txt');
  const outPath = path.join(tmpDir, 'speech.wav');
  try {
    await fs.writeFile(inputPath, text, 'utf8');
    await execFileAsync(
      bin,
      ['-v', voice, '-s', String(speed), '-p', String(pitch), '-a', '140', '-f', inputPath, '-w', outPath],
      { timeout: 12000, maxBuffer: 1024 * 1024 }
    );
    const audio = await fs.readFile(outPath);
    if (audio.length < 44 || audio.toString('ascii', 0, 4) !== 'RIFF') return null;
    const sampleRate = audio.readUInt32LE(24) || 22050;
    return {
      audio,
      contentType: 'audio/wav',
      provider: 'local-espeak',
      model: bin,
      voice,
      sampleRate,
    };
  } catch {
    return null;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

// Once Groq reports that the org has not accepted the Orpheus model terms,
// stop retrying it for the lifetime of this server process.
let groqTtsBlockedReason: string | null = null;

async function synthesizeWithGroq(
  text: string,
  opts: SpeechSynthesisOptions
): Promise<SpeechSynthesisResult | null> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey || groqTtsBlockedReason) return null;
  // Orpheus on Groq is English-only today; Hindi uses the local engine.
  if (opts.language === 'hi') return null;

  const model = process.env.GROQ_TTS_MODEL?.trim() || 'canopylabs/orpheus-v1-english';
  const voice = process.env.GROQ_TTS_VOICE?.trim() || 'autumn';
  const input = text.slice(0, 1200);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model, input, voice, response_format: 'mp3' }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      if (/terms acceptance|requires terms/i.test(detail)) {
        groqTtsBlockedReason = 'Groq Orpheus TTS requires model terms acceptance in the Groq console.';
      }
      return null;
    }
    const audio = Buffer.from(await res.arrayBuffer());
    if (audio.length === 0) return null;
    return {
      audio,
      contentType: res.headers.get('content-type') || 'audio/mpeg',
      provider: 'groq-orpheus',
      model,
      voice,
      sampleRate: 44100,
    };
  } catch {
    return null;
  }
}


/* ───────────────────── Internet neural voices ───────────────────── */

type EdgeRunner = { kind: 'python'; bin: string } | { kind: 'cli'; bin: string };

let edgeRunnerPromise: Promise<EdgeRunner | null> | null = null;

export async function resolveEdgeTtsRunner(): Promise<EdgeRunner | null> {
  if (!edgeRunnerPromise) {
    edgeRunnerPromise = (async () => {
      const explicit = process.env.AURA_EDGE_TTS_BIN?.trim();
      if (explicit) {
        return explicit.toLowerCase().includes('edge-tts') && !/python/i.test(path.basename(explicit))
          ? { kind: 'cli', bin: explicit }
          : { kind: 'python', bin: explicit };
      }
      const python = process.env.AURA_PYTHON_BIN?.trim() || 'python3';
      try {
        await execFileAsync(python, ['-c', 'import edge_tts'], { timeout: 3000 });
        return { kind: 'python', bin: python };
      } catch {
        // fall through to CLI check
      }
      try {
        await execFileAsync('edge-tts', ['--version'], { timeout: 3000 });
        return { kind: 'cli', bin: 'edge-tts' };
      } catch {
        return null;
      }
    })();
  }
  return edgeRunnerPromise;
}

export async function describeInternetVoiceAvailability(): Promise<{
  edge: { available: boolean; requirement: string };
  elevenlabs: { available: boolean; requirement: string };
  openai: { available: boolean; requirement: string };
}> {
  const edge = Boolean(await resolveEdgeTtsRunner());
  return {
    edge: {
      available: edge,
      requirement: 'Optional: pip install edge-tts (network needed; no API key).',
    },
    elevenlabs: {
      available: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
      requirement: 'Set ELEVENLABS_API_KEY.',
    },
    openai: {
      available: Boolean(process.env.OPENAI_TTS_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim()),
      requirement: 'Set OPENAI_API_KEY.',
    },
  };
}

async function synthesizeWithEdge(
  text: string,
  voiceId: string,
  opts: SpeechSynthesisOptions
): Promise<{ result?: SpeechSynthesisResult; error?: string }> {
  const runner = await resolveEdgeTtsRunner();
  if (!runner) {
    return {
      error:
        'Edge Neural voice requested but the optional edge-tts package is not installed (pip install edge-tts) and no bin was found.',
    };
  }
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aura-edge-tts-'));
  const outPath = path.join(tmpDir, 'speech.mp3');
  const rate = opts.rate?.trim() || '+0%';
  const pitch = opts.pitch?.trim() || '+0Hz';
  try {
    const cliArgs = [
      '--voice',
      voiceId,
      `--rate=${rate}`,
      `--pitch=${pitch}`,
      '--text',
      text,
      '--write-media',
      outPath,
    ];
    const args = runner.kind === 'python' ? ['-m', 'edge_tts', ...cliArgs] : cliArgs;
    await execFileAsync(runner.bin, args, { timeout: 25000, maxBuffer: 2 * 1024 * 1024 });
    const audio = await fs.readFile(outPath);
    if (audio.length < 512) return { error: 'Edge Neural TTS returned empty audio.' };
    return {
      result: {
        audio,
        contentType: 'audio/mpeg',
        provider: 'edge-neural',
        model: 'edge-tts',
        voice: voiceId,
        sampleRate: 24000,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Edge Neural TTS failed.';
    return { error: `Edge Neural TTS failed: ${msg.slice(0, 160)}` };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function synthesizeWithElevenLabs(
  text: string,
  voiceId: string
): Promise<{ result?: SpeechSynthesisResult; error?: string }> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) return { error: 'ElevenLabs voice requested but ELEVENLABS_API_KEY is not set.' };
  const base = (process.env.ELEVENLABS_BASE_URL?.trim() || 'https://api.elevenlabs.io/v1').replace(/\/$/, '');
  const model = process.env.ELEVENLABS_TTS_MODEL?.trim() || 'eleven_multilingual_v2';
  try {
    const res = await fetch(`${base}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'xi-api-key': apiKey },
      body: JSON.stringify({ text, model_id: model }),
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) return { error: `ElevenLabs TTS failed (HTTP ${res.status}).` };
    const audio = Buffer.from(await res.arrayBuffer());
    if (audio.length === 0) return { error: 'ElevenLabs TTS returned empty audio.' };
    return {
      result: { audio, contentType: 'audio/mpeg', provider: 'elevenlabs', model, voice: voiceId, sampleRate: 44100 },
    };
  } catch {
    return { error: 'ElevenLabs TTS request failed (network or timeout).' };
  }
}

async function synthesizeWithOpenAiVoice(
  text: string,
  voiceId: string
): Promise<{ result?: SpeechSynthesisResult; error?: string }> {
  const apiKey = (process.env.OPENAI_TTS_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim());
  if (!apiKey) return { error: 'OpenAI voice requested but OPENAI_API_KEY is not set.' };
  const base = (process.env.OPENAI_TTS_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.OPENAI_TTS_MODEL?.trim() || 'tts-1-hd';
  try {
    const res = await fetch(`${base}/audio/speech`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: text, voice: voiceId, response_format: 'mp3' }),
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) return { error: `OpenAI TTS failed (HTTP ${res.status}).` };
    const audio = Buffer.from(await res.arrayBuffer());
    if (audio.length === 0) return { error: 'OpenAI TTS returned empty audio.' };
    return {
      result: { audio, contentType: 'audio/mpeg', provider: 'openai', model, voice: voiceId, sampleRate: 44100 },
    };
  } catch {
    return { error: 'OpenAI TTS request failed (network or timeout).' };
  }
}

/**
 * Synthesize with a specific internet voice ID. Returns a concrete error
 * instead of silently falling back when the selected provider is not set up.
 */
export async function synthesizeWithInternetVoice(
  rawText: string,
  voiceId: string,
  opts: SpeechSynthesisOptions = {}
): Promise<{ result?: SpeechSynthesisResult; error?: string }> {
  const text = plainTextForSpeech(rawText);
  if (!text) return { error: 'No speakable text after cleanup.' };

  if (voiceId.startsWith('clone:')) {
    const cloneId = voiceId.slice('clone:'.length).trim();
    const clone = getVoiceClone(cloneId);
    if (!clone) return { error: `Cloned voice "${cloneId}" not found.` };
    if (clone.elevenVoiceId) {
      return synthesizeWithElevenLabs(text, clone.elevenVoiceId);
    }
    return synthesizeWithEdge(text, clone.baseVoiceId, {
      ...opts,
      pitch: opts.pitch || clone.pitchTag,
      language: clone.language,
    });
  }

  const provider = inferVoiceProvider(voiceId, opts.voiceProvider);
  if (provider === 'elevenlabs') return synthesizeWithElevenLabs(text, voiceId);
  if (provider === 'openai') return synthesizeWithOpenAiVoice(text, voiceId);
  return synthesizeWithEdge(text, voiceId, opts);
}

/**
 * Synthesize speech to real audio.
 *
 * Provider order (`AURA_TTS_PROVIDER`):
 * - `auto` (default): local offline espeak first; Groq Orpheus when
 *   `GROQ_TTS_MODEL` is explicitly configured and espeak is unavailable.
 * - `local`: espeak only.
 * - `groq`: Groq Orpheus first, local espeak fallback.
 * - `browser`: skip server synthesis so the client uses Web Speech API.
 */
export async function synthesizeSpeech(
  rawText: string,
  opts: SpeechSynthesisOptions = {}
): Promise<SpeechSynthesisResult | null> {
  const text = plainTextForSpeech(rawText);
  if (!text) return null;

  const pref = ttsProviderPref();
  if (pref === 'browser') return null;

  if (pref === 'local') {
    return synthesizeWithEspeak(text, opts);
  }

  if (pref === 'groq') {
    const groq = await synthesizeWithGroq(text, opts);
    if (groq) return groq;
    return synthesizeWithEspeak(text, opts);
  }

  // auto: local-first (offline, instant); optional cloud fallback when configured.
  const local = await synthesizeWithEspeak(text, opts);
  if (local) return local;
  if (process.env.GROQ_TTS_MODEL?.trim()) {
    return synthesizeWithGroq(text, opts);
  }
  return null;
}

/** Human-readable capability summary for /api/voice/session. */
export async function describeServerTts(): Promise<{ provider: string; available: boolean }> {
  const pref = ttsProviderPref();
  if (pref === 'browser') return { provider: 'browser-webspeech', available: false };
  const localBin = await resolveLocalTtsBin();
  if (pref === 'local') {
    return { provider: localBin ? 'local-espeak' : 'browser-webspeech', available: Boolean(localBin) };
  }
  if (pref === 'groq') {
    const groqPossible = Boolean(process.env.GROQ_API_KEY?.trim() && !groqTtsBlockedReason);
    return {
      provider: groqPossible ? 'groq-orpheus' : localBin ? 'local-espeak' : 'browser-webspeech',
      available: Boolean(groqPossible || localBin),
    };
  }
  if (localBin) return { provider: 'local-espeak', available: true };
  if (process.env.GROQ_TTS_MODEL?.trim() && process.env.GROQ_API_KEY?.trim() && !groqTtsBlockedReason) {
    return { provider: 'groq-orpheus', available: true };
  }
  return { provider: 'browser-webspeech', available: false };
}
