import { afterEach, describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { POST as ttsPost } from '../src/app/api/tts/route';
import { POST as sttPost } from '../src/app/api/voice/stt/route';
import { POST as voiceSessionPost } from '../src/app/api/voice/session/route';
import { plainTextForSpeech } from '../src/lib/server-tts';

const ENV_KEYS = [
  'AURA_TTS_PROVIDER',
  'GROQ_API_KEY',
  'GROQ_TTS_MODEL',
  'GROQ_TTS_VOICE',
  'GROQ_STT_MODEL',
] as const;
const ORIGINAL_ENV: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) ORIGINAL_ENV[key] = process.env[key];

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of ENV_KEYS) {
    if (ORIGINAL_ENV[key] === undefined) delete process.env[key];
    else process.env[key] = ORIGINAL_ENV[key];
  }
});

function jsonRequest(url: string, body: unknown): Request {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function makeWav(durationMs = 320, sampleRate = 16000): Buffer {
  const samples = Math.floor((sampleRate * durationMs) / 1000);
  const dataSize = samples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 6000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

function hasLocalEspeak(): boolean {
  return (
    spawnSync('espeak-ng', ['--version']).status === 0 ||
    spawnSync('espeak', ['--version']).status === 0
  );
}

describe('Voice pipeline (real server TTS + STT)', () => {
  it('speaks markdown-stripped text via local espeak-ng, or signals browser fallback when unavailable', async () => {
    process.env.AURA_TTS_PROVIDER = 'local';
    delete process.env.GROQ_API_KEY;

    const res = await ttsPost(
      jsonRequest('http://localhost/api/tts', { text: '# Hello **Aura**\n`code` here' })
    );
    if (hasLocalEspeak()) {
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('audio/wav');
      expect(res.headers.get('x-aura-tts-mode')).toBe('local-espeak');
      const wav = Buffer.from(await res.arrayBuffer());
      expect(wav.length).toBeGreaterThan(2000);
      expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
      expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    } else {
      expect(res.status).toBe(503);
      expect(res.headers.get('x-aura-tts-mode')).toBe('browser-fallback');
    }
  });

  it('returns 503 browser fallback when server TTS is disabled', async () => {
    process.env.AURA_TTS_PROVIDER = 'browser';
    const res = await ttsPost(jsonRequest('http://localhost/api/tts', { text: 'Hello there' }));
    expect(res.status).toBe(503);
    expect(res.headers.get('x-aura-tts-mode')).toBe('browser-fallback');
    const json = (await res.json()) as { fallback?: string; error?: string };
    expect(json.fallback).toBe('browser');
    expect(json.error).toMatch(/no server tts engine/i);
  });

  it('uses Groq Orpheus TTS when selected and configured', async () => {
    process.env.AURA_TTS_PROVIDER = 'groq';
    process.env.GROQ_API_KEY = 'test-groq-key';
    process.env.GROQ_TTS_MODEL = 'canopylabs/orpheus-v1-english';
    process.env.GROQ_TTS_VOICE = 'autumn';

    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(new Uint8Array([0x49, 0x44, 0x33, 1, 2, 3, 4]), {
        status: 200,
        headers: { 'content-type': 'audio/mpeg' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await ttsPost(
      jsonRequest('http://localhost/api/tts', {
        text: '# Heading\nHello **there**',
        language: 'en',
        tone: 'formal',
      })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect(res.headers.get('x-aura-tts-mode')).toBe('groq-orpheus');
    expect(res.headers.get('x-aura-tts-voice')).toBe('autumn');
    const body = Buffer.from(await res.arrayBuffer());
    expect(body.length).toBe(7);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(capturedUrl).toBe('https://api.groq.com/openai/v1/audio/speech');
    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer test-groq-key');
    const sent = JSON.parse(String(capturedInit?.body)) as {
      model: string;
      input: string;
      voice: string;
      response_format: string;
    };
    expect(sent.model).toBe('canopylabs/orpheus-v1-english');
    expect(sent.voice).toBe('autumn');
    expect(sent.response_format).toBe('mp3');
    expect(sent.input).toBe('Heading Hello there');
  });

  it('falls back from Groq TTS to local espeak when model terms are not accepted', async () => {
    process.env.AURA_TTS_PROVIDER = 'groq';
    process.env.GROQ_API_KEY = 'test-groq-key';
    delete process.env.GROQ_TTS_MODEL;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({ error: { message: 'requires terms acceptance at console.groq.com' } }),
          { status: 400, headers: { 'content-type': 'application/json' } }
        )
      )
    );

    const res = await ttsPost(jsonRequest('http://localhost/api/tts', { text: 'Fallback check' }));
    if (hasLocalEspeak()) {
      expect(res.status).toBe(200);
      expect(res.headers.get('x-aura-tts-mode')).toBe('local-espeak');
      expect(res.headers.get('content-type')).toBe('audio/wav');
    } else {
      expect(res.status).toBe(503);
      expect(res.headers.get('x-aura-tts-mode')).toBe('browser-fallback');
    }
    const bodyText = res.headers.get('content-type') === 'application/wav' ? '' : await res.text();
    expect(bodyText).not.toContain('test-groq-key');
  });

  it('strips markdown for speech', () => {
    expect(plainTextForSpeech('## Title\n**Bold** [link](https://example.com) and `code`')).toBe(
      'Title Bold link and code'
    );
    expect(plainTextForSpeech('   ')).toBe('');
  });

  it('refuses to fake transcription when no STT provider is configured', async () => {
    delete process.env.GROQ_API_KEY;
    const wav = makeWav();
    const res = await sttPost(
      jsonRequest('http://localhost/api/voice/stt', {
        audioBase64: wav.toString('base64'),
        mimeType: 'audio/wav',
        language: 'en',
      })
    );
    expect(res.status).toBe(503);
    expect(res.headers.get('x-aura-stt-mode')).toBe('unavailable');
    const json = (await res.json()) as {
      error?: string;
      mode?: string;
      fallback?: string;
      transcript?: string;
      durationMs?: number;
    };
    expect(json.mode).toBe('unavailable');
    expect(json.fallback).toBe('browser-web-speech');
    expect(json.transcript).toBeUndefined();
    expect(json.error).toMatch(/not configured/i);
    expect(json.durationMs).toBeGreaterThan(0);
  });

  it('transcribes uploaded audio through Groq Whisper', async () => {
    process.env.GROQ_API_KEY = 'test-groq-key';
    delete process.env.GROQ_STT_MODEL;
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          text: ' hello from whisper ',
          language: 'en',
          duration: 0.36,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const wav = makeWav();
    const res = await sttPost(
      jsonRequest('http://localhost/api/voice/stt', {
        audioBase64: wav.toString('base64'),
        mimeType: 'audio/wav',
        language: 'en',
      })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('x-aura-stt-mode')).toBe('groq-whisper');
    const json = (await res.json()) as {
      transcript: string;
      language: string;
      provider: string;
      model: string;
      mode: string;
      durationMs: number;
    };
    expect(json.transcript).toBe('hello from whisper');
    expect(json.provider).toBe('groq-whisper');
    expect(json.model).toBe('whisper-large-v3-turbo');
    expect(json.mode).toBe('server-asr');
    expect(json.language).toBe('en');
    expect(json.durationMs).toBeGreaterThan(0);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(capturedUrl).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
    expect(capturedInit?.method).toBe('POST');
    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer test-groq-key');
    const form = capturedInit?.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get('model')).toBe('whisper-large-v3-turbo');
    expect(form.get('language')).toBe('en');
    const file = form.get('file');
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe('audio.wav');
    expect((file as File).size).toBe(wav.length);
    expect(JSON.stringify(json)).not.toContain('test-groq-key');
  });

  it('retries with the stable Whisper model when the default is rejected', async () => {
    process.env.GROQ_API_KEY = 'test-groq-key';
    delete process.env.GROQ_STT_MODEL;
    const models: string[] = [];
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const form = init?.body as FormData;
      models.push(String(form.get('model')));
      if (models.length === 1) {
        return new Response(
          JSON.stringify({ error: { message: 'model whisper-large-v3-turbo is not available' } }),
          { status: 404, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ text: 'fallback transcript', language: 'en' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const wav = makeWav();
    const res = await sttPost(
      jsonRequest('http://localhost/api/voice/stt', {
        audioBase64: `data:audio/wav;base64,${wav.toString('base64')}`,
        language: 'en',
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { transcript: string; model: string };
    expect(json.transcript).toBe('fallback transcript');
    expect(json.model).toBe('whisper-large-v3');
    expect(models).toEqual(['whisper-large-v3-turbo', 'whisper-large-v3']);
  });

  it('reports empty Whisper transcripts as 422 no-speech instead of inventing text', async () => {
    process.env.GROQ_API_KEY = 'test-groq-key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ text: '   ' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      )
    );
    const res = await sttPost(
      jsonRequest('http://localhost/api/voice/stt', {
        audioBase64: makeWav().toString('base64'),
        mimeType: 'audio/wav',
      })
    );
    expect(res.status).toBe(422);
    const json = (await res.json()) as { error?: string; transcript?: string };
    expect(json.error).toMatch(/no speech/i);
    expect(json.transcript).toBeUndefined();
  });

  it('reports real provider availability from /api/voice/session', async () => {
    process.env.AURA_TTS_PROVIDER = 'browser';
    delete process.env.GROQ_API_KEY;
    const res = await voiceSessionPost(
      new Request('http://localhost/api/voice/session', { method: 'POST' })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      mode: string;
      serverStt: { available: boolean };
      tts: { available: boolean; mode: string };
    };
    expect(json.mode).toBe('browser-webspeech');
    expect(json.serverStt.available).toBe(false);
    expect(json.tts).toEqual({ endpoint: '/api/tts', mode: 'browser-webspeech', available: false });
  });
});
