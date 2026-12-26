import { afterEach, describe, expect, it } from 'vitest';
import { GET as catalogGet } from '../src/app/api/voice/catalog/route';
import { POST as ttsPost } from '../src/app/api/tts/route';
import { filterInternetVoices, inferVoiceProvider, INTERNET_VOICES } from '../src/lib/voice-catalog';
import { synthesizeWithInternetVoice } from '../src/lib/server-tts';

const ENV_KEYS = ['ELEVENLABS_API_KEY', 'OPENAI_API_KEY', 'AURA_EDGE_TTS_BIN', 'AURA_PYTHON_BIN'] as const;
const ORIGINAL: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) ORIGINAL[key] = process.env[key];

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (ORIGINAL[key] === undefined) delete process.env[key];
    else process.env[key] = ORIGINAL[key];
  }
});

describe('Internet neural voice catalog (Voice Studio)', () => {
  it('lists 17 curated voices across Edge, ElevenLabs and OpenAI', () => {
    expect(INTERNET_VOICES).toHaveLength(17);
    expect(INTERNET_VOICES.filter((v) => v.provider === 'edge')).toHaveLength(11);
    expect(INTERNET_VOICES.filter((v) => v.provider === 'elevenlabs')).toHaveLength(3);
    expect(INTERNET_VOICES.filter((v) => v.provider === 'openai')).toHaveLength(3);
    expect(new Set(INTERNET_VOICES.map((v) => v.voiceId)).size).toBe(17);
    expect(filterInternetVoices({ provider: 'edge', gender: 'female' })).toHaveLength(6);
    expect(filterInternetVoices({ q: 'hindi' }).every((v) => /hindi|hi-IN/i.test(`${v.label} ${v.locale} ${v.style}`))).toBe(true);
    expect(inferVoiceProvider('en-US-AvaMultilingualNeural')).toBe('edge');
    expect(inferVoiceProvider('nova')).toBe('openai');
    expect(inferVoiceProvider('21m00Tcm4TlvDq8ikWAM')).toBe('elevenlabs');
    expect(inferVoiceProvider('custom-id', 'elevenlabs')).toBe('elevenlabs');
  });

  it('reports provider availability honestly through /api/voice/catalog', async () => {
    delete process.env.ELEVENLABS_API_KEY;
    delete process.env.OPENAI_API_KEY;
    process.env.AURA_EDGE_TTS_BIN = '/nonexistent/edge-tts';
    const res = await catalogGet(new Request('http://localhost/api/voice/catalog?provider=edge'));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      total: number;
      voices: Array<{ provider: string; available: boolean }>;
      providers: Record<string, { available: boolean; requirement: string }>;
    };
    expect(json.total).toBe(17);
    expect(json.voices).toHaveLength(11);
    expect(json.voices.every((v) => v.provider === 'edge')).toBe(true);
    expect(json.providers.elevenlabs.available).toBe(false);
    expect(json.providers.openai.available).toBe(false);
    expect(json.providers.elevenlabs.requirement).toMatch(/ELEVENLABS_API_KEY/);
  });

  it('returns explicit errors when a selected internet voice provider is not configured', async () => {
    delete process.env.ELEVENLABS_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const eleven = await synthesizeWithInternetVoice('Hello', '21m00Tcm4TlvDq8ikWAM', { voiceProvider: 'elevenlabs' });
    expect(eleven.result).toBeUndefined();
    expect(eleven.error).toMatch(/ELEVENLABS_API_KEY/);
    const openai = await synthesizeWithInternetVoice('Hello', 'nova', { voiceProvider: 'openai' });
    expect(openai.result).toBeUndefined();
    expect(openai.error).toMatch(/OPENAI_API_KEY/);

    process.env.AURA_EDGE_TTS_BIN = '/nonexistent/edge-tts';
    const res = await ttsPost(
      new Request('http://localhost/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Hello from an unconfigured voice', voiceId: '21m00Tcm4TlvDq8ikWAM', voiceProvider: 'elevenlabs' }),
      })
    );
    expect(res.status).toBe(503);
    const json = (await res.json()) as { error: string; fallback: string; voiceId: string };
    expect(json.fallback).toBe('browser');
    expect(json.error).toMatch(/ELEVENLABS_API_KEY/);
    expect(json.voiceId).toBe('21m00Tcm4TlvDq8ikWAM');
  });
});
