import { describe, expect, it } from 'vitest';
import {
  buildPersonaPrompt,
  detectBehaviorChangeRequest,
  extractAndStripBehaviorTags,
  getHostEnvironmentSummary,
} from '@/lib/persona';
import { runAgentLoop } from '@/lib/llm';
import { getSettings, updateSettings } from '@/lib/db';
import { DEFAULT_SETTINGS } from '@/lib/types';
import { analyzeVoiceDemo, cloneVoiceFromDemo, deleteVoiceClone, listVoiceClones } from '@/lib/voice-clone';
import { GET as getHealthLive } from '@/app/api/health/live/route';
import { GET as getHealthReady } from '@/app/api/health/ready/route';
import { GET as getTelemetry } from '@/app/api/telemetry/route';
import { GET as getClones, POST as postClone, DELETE as deleteCloneRoute } from '@/app/api/voice/clone/route';

function makeSineWav(freqHz: number, durationSec = 0.5, sampleRate = 16000): Buffer {
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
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
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * 12000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

describe('Host OS context & dynamic any-language behavior switching', () => {
  it('injects real host OS environment into persona prompt', () => {
    const summary = getHostEnvironmentSummary();
    expect(summary).toContain('host=');
    const prompt = buildPersonaPrompt({
      mode: 'general',
      tone: 'friendly',
      language: 'en',
      companionMode: 'girlfriend',
      customPersona: 'caring tech mentor',
    });
    expect(prompt).toContain('Host OS & Runtime Environment:');
    expect(prompt).toContain('Girlfriend');
    expect(prompt).toContain('caring tech mentor');
  });

  it('detects English/Hinglish companion and custom persona switches and strips LLM tags', () => {
    const gf = detectBehaviorChangeRequest('girlfriend ki tarah baat karo');
    expect(gf.matched).toBe(true);
    expect(gf.companionMode).toBe('girlfriend');

    const custom = detectBehaviorChangeRequest('behave like a strict startup investor');
    expect(custom.matched).toBe(true);
    expect(custom.customPersona).toBe('strict startup investor');

    const reset = detectBehaviorChangeRequest('normal assistant ban jao');
    expect(reset.matched).toBe(true);
    expect(reset.companionMode).toBe('none');
    expect(reset.customPersona).toBe('');

    const stripped = extractAndStripBehaviorTags('[[SET_MODE:friend]] [[SET_PERSONA:code coach]] Hey buddy!');
    expect(stripped.companionMode).toBe('friend');
    expect(stripped.customPersona).toBe('code coach');
    expect(stripped.cleaned).toBe('Hey buddy!');
  });

  it('persists behavior switch and scans open ports in deterministic local loop', async () => {
    const toolCalls: string[] = [];
    const switchReply = await runAgentLoop(
      'behave like a best friend',
      [],
      { ...DEFAULT_SETTINGS, llmProvider: 'local' },
      'test-session',
      {
        onToken: () => undefined,
        onToolCall: (name) => toolCalls.push(name),
        onToolResult: () => undefined,
        onCitation: () => undefined,
      },
      'default'
    );
    expect(switchReply).toContain('Best Friend');
    expect(getSettings('default').companionMode).toBe('friend');
    updateSettings('default', { companionMode: 'none', customPersona: '' });

    const portCalls: string[] = [];
    const portReply = await runAgentLoop(
      'scan all openports of my system',
      [],
      { ...DEFAULT_SETTINGS, llmProvider: 'local' },
      'test-session',
      {
        onToken: () => undefined,
        onToolCall: (name) => portCalls.push(name),
        onToolResult: () => undefined,
        onCitation: () => undefined,
      },
      'default',
      { executionAuthorized: true }
    );
    expect(portCalls).toContain('net_connections');
    expect(portReply.toLowerCase()).toMatch(/listening ports|active sockets|tool `net_connections`/);
  });
});

describe('Voice demo cloning & HTTP routes', () => {
  it('analyzes synthetic 215 Hz WAV as Female and clones/lists/deletes via API', async () => {
    const wav = makeSineWav(215);
    const analysis = await analyzeVoiceDemo(wav, 'auto', 'en');
    expect(analysis.register).toBe('Female');
    expect(analysis.f0Hz).toBeGreaterThan(180);
    expect(analysis.f0Hz).toBeLessThan(250);

    const created = await cloneVoiceFromDemo({
      userId: 'default',
      name: 'Test Female Demo',
      audioBuffer: wav,
      filename: 'demo.wav',
    });
    expect(created.register).toBe('Female');
    expect(listVoiceClones('default').some((c) => c.id === created.id)).toBe(true);

    const form = new FormData();
    form.append('name', 'Route Clone');
    form.append('register', 'female');
    form.append('audio', new File([new Uint8Array(wav)], 'route-demo.wav', { type: 'audio/wav' }));
    const postRes = await postClone(
      new Request('http://localhost/api/voice/clone', { method: 'POST', body: form })
    );
    expect(postRes.status).toBe(201);
    const postJson = (await postRes.json()) as { ok: boolean; clone: { id: string } };
    expect(postJson.ok).toBe(true);

    const listRes = await getClones(new Request('http://localhost/api/voice/clone'));
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { clones: Array<{ id: string }> };
    expect(listJson.clones.some((c) => c.id === postJson.clone.id)).toBe(true);

    const delRes = await deleteCloneRoute(
      new Request(`http://localhost/api/voice/clone?id=${postJson.clone.id}`, { method: 'DELETE' })
    );
    expect(delRes.status).toBe(200);
    await deleteVoiceClone(created.id, 'default');
  });
});

describe('Production health probes & P95 telemetry', () => {
  it('returns live, ready, and P50/P95/P99 latency percentiles', async () => {
    const liveRes = await getHealthLive();
    expect(liveRes.status).toBe(200);
    const liveJson = (await liveRes.json()) as { status: string };
    expect(liveJson.status).toBe('live');

    const readyRes = await getHealthReady();
    expect(readyRes.status).toBe(200);
    const readyJson = (await readyRes.json()) as { status: string; db: string; journalMode: string };
    expect(readyJson.status).toBe('ready');
    expect(readyJson.db).toBe('ok');
    expect(readyJson.journalMode.toLowerCase()).toBe('wal');

    const telRes = await getTelemetry(new Request('http://localhost/api/telemetry'));
    expect(telRes.status).toBe(200);
    const telJson = (await telRes.json()) as {
      latencyPercentiles: { p50Ms: number; p95Ms: number; p99Ms: number };
      promptCache: { totalRequests: number };
    };
    expect(typeof telJson.latencyPercentiles.p95Ms).toBe('number');
    expect(typeof telJson.promptCache.totalRequests).toBe('number');
  });
});
