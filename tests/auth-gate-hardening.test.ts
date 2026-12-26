import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import {
  POST as authGatePost,
  GET as authGateGet,
} from '../src/app/api/auth-gate/route';
import { POST as instantPost } from '../src/app/api/instant/route';
import { POST as voiceProfilesPost, GET as voiceProfilesGet } from '../src/app/api/voice-profiles/route';
import { POST as voiceVerifyPost } from '../src/app/api/voice-profiles/verify/route';
import { middleware } from '../src/middleware';
import {
  getAuthSession,
  hasAuthorizedExecutionSession,
  issueVerifiedSession,
  listFaceProfiles,
} from '../src/lib/auth-gate';
import { executeTool } from '../src/lib/tools';
import { runInstantCommand } from '../src/lib/instant-commands';
import { getSettings } from '../src/lib/db';
import { issueChallenge } from '../src/lib/voiceprint';

function b64Vector(values: number[]): string {
  return Buffer.from(JSON.stringify(values)).toString('base64');
}

function jsonRequest(url: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function pcm16Wav(samples: Float32Array, sampleRate = 16000): Buffer {
  const total = samples.length;
  const dataSize = total * 2;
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
  for (let i = 0; i < total; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

function makeSpeechWav(opts: { seconds?: number; carrierHz?: number; syllableHz?: number } = {}): Buffer {
  const sampleRate = 16000;
  const seconds = opts.seconds ?? 2.0;
  const carrierHz = opts.carrierHz ?? 190;
  const syllableHz = opts.syllableHz ?? 3.2;
  const total = Math.floor(sampleRate * seconds);
  const samples = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    const mod = Math.abs(Math.sin(Math.PI * syllableHz * t)) > 0.35 ? 0.6 : 0.05;
    const harmonic = 0.3 * Math.sin(2 * Math.PI * carrierHz * 2 * t) + 0.15 * Math.sin(2 * Math.PI * carrierHz * 3 * t);
    samples[i] = mod * (Math.sin(2 * Math.PI * carrierHz * t) + harmonic);
  }
  return pcm16Wav(samples);
}

function makeNoiseWav(): Buffer {
  const sampleRate = 16000;
  const total = sampleRate * 2;
  const samples = new Float32Array(total);
  let s = 12345;
  for (let i = 0; i < total; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const n = (s / 0x7fffffff) * 2 - 1;
    const gate = Math.sin(2 * Math.PI * 2.7 * (i / sampleRate)) > 0 ? 1 : 0.1;
    samples[i] = n * 0.35 * gate;
  }
  return pcm16Wav(samples);
}

const FACE_VECTOR = Array.from({ length: 40 }, (_, i) => Math.sin(i * 0.7 + 0.3) + 0.5);
const FACE_IMPOSTOR = Array.from({ length: 40 }, (_, i) => Math.cos(i * 1.9 + 1.1) - 0.2);

type LivenessAction = 'blink' | 'smile' | 'open-mouth';

function makeFaceFrames(
  descriptor: number[],
  action: LivenessAction,
  opts: { count?: number; staticFrames?: boolean } = {}
) {
  const count = opts.count ?? 12;
  return Array.from({ length: count }, (_, i) => {
    const t = i * 200;
    const vec = opts.staticFrames
      ? descriptor
      : descriptor.map((v, idx) => v + 0.015 * Math.sin(i * 0.9 + idx * 0.3));
    let blink = 0.05;
    let smile = 0.04;
    let jawOpen = 0.04;
    if (i >= 3 && i <= 6) {
      if (action === 'blink') blink = 0.82;
      if (action === 'smile') smile = 0.78;
      if (action === 'open-mouth') jawOpen = 0.8;
    }
    return { signature: b64Vector(vec), blink, smile, jawOpen, t };
  });
}

function otherAction(action: string): LivenessAction {
  return action === 'blink' ? 'smile' : 'blink';
}

async function withoutGroqKey<T>(fn: () => Promise<T>): Promise<T> {
  const prev = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  try {
    return await fn();
  } finally {
    if (prev !== undefined) process.env.GROQ_API_KEY = prev;
  }
}

describe('Biometric auth gate hardening', () => {
  it('refuses client-asserted sessions and direct unlock', async () => {
    const create = await authGatePost(
      jsonRequest('http://localhost/api/auth-gate', {
        action: 'create-session',
        voice: true,
        face: true,
      })
    );
    expect(create.status).toBe(403);
    const createJson = (await create.json()) as { ok: boolean; session?: unknown };
    expect(createJson.ok).toBe(false);
    expect(createJson.session).toBeUndefined();

    // No session + client query flags claiming factors must stay unauthorized.
    const unauthGet = await authGateGet(
      new Request('http://localhost/api/auth-gate?action=gesture&voice=1&face=1')
    );
    expect(unauthGet.status).toBe(403);

    // Locked sessions cannot be unlocked from the client.
    const issued = issueVerifiedSession({ voice: true });
    expect(issued).not.toBeNull();
    const lockRes = await authGatePost(
      jsonRequest('http://localhost/api/auth-gate', {
        action: 'lock',
        sessionId: issued!.id,
        reason: 'test lock',
      })
    );
    expect(lockRes.status).toBe(200);
    expect(getAuthSession(issued!.id)?.locked).toBe(true);
    expect(hasAuthorizedExecutionSession(issued!.id)).toBe(false);

    const unlock = await authGatePost(
      jsonRequest('http://localhost/api/auth-gate', {
        action: 'unlock',
        sessionId: issued!.id,
      })
    );
    expect(unlock.status).toBe(403);
    expect(getAuthSession(issued!.id)?.locked).toBe(true);
  });

  it('issues a face-verified session only after liveness challenge + descriptor match', async () => {
    const captured = b64Vector(FACE_VECTOR);
    const enroll = await authGatePost(
      jsonRequest('http://localhost/api/auth-gate', {
        action: 'enroll-face',
        name: 'Owner',
        signature: captured,
        appearancePatch: 'cGF0Y2g=',
      })
    );
    expect(enroll.status).toBe(200);
    expect(listFaceProfiles().length).toBeGreaterThan(0);

    // Single static descriptors are no longer accepted.
    const legacy = await authGatePost(
      jsonRequest('http://localhost/api/auth-gate', {
        action: 'verify-face',
        signature: captured,
      })
    );
    expect(legacy.status).toBe(400);
    expect(((await legacy.json()) as { session?: unknown }).session).toBeUndefined();

    const requestChallenge = async () => {
      const res = await authGatePost(
        jsonRequest('http://localhost/api/auth-gate', { action: 'face-challenge' })
      );
      expect(res.status).toBe(200);
      return (await res.json()) as { token: string; challenge: LivenessAction; instruction: string };
    };

    // Replayed/static frame sequences fail liveness.
    const staticChallenge = await requestChallenge();
    const staticVerify = await authGatePost(
      jsonRequest('http://localhost/api/auth-gate', {
        action: 'verify-face',
        challengeToken: staticChallenge.token,
        frames: makeFaceFrames(FACE_VECTOR, staticChallenge.challenge, { staticFrames: true }),
      })
    );
    expect(staticVerify.status).toBe(401);
    expect(((await staticVerify.json()) as { session?: unknown }).session).toBeUndefined();

    // Wrong action fails liveness.
    const wrongChallenge = await requestChallenge();
    const wrongVerify = await authGatePost(
      jsonRequest('http://localhost/api/auth-gate', {
        action: 'verify-face',
        challengeToken: wrongChallenge.token,
        frames: makeFaceFrames(FACE_VECTOR, otherAction(wrongChallenge.challenge)),
      })
    );
    expect(wrongVerify.status).toBe(401);

    // Right action but wrong person fails the descriptor match.
    const impostorChallenge = await requestChallenge();
    const impostor = await authGatePost(
      jsonRequest('http://localhost/api/auth-gate', {
        action: 'verify-face',
        challengeToken: impostorChallenge.token,
        frames: makeFaceFrames(FACE_IMPOSTOR, impostorChallenge.challenge),
      })
    );
    expect(impostor.status).toBe(401);
    const impostorJson = (await impostor.json()) as { ok: boolean; session?: unknown };
    expect(impostorJson.ok).toBe(false);
    expect(impostorJson.session).toBeUndefined();

    // Live capture performing the requested action + matching descriptor succeeds.
    const challenge = await requestChallenge();
    expect(challenge.challenge).toMatch(/blink|smile|open-mouth/);
    expect(challenge.instruction.length).toBeGreaterThan(3);
    const verify = await authGatePost(
      jsonRequest('http://localhost/api/auth-gate', {
        action: 'verify-face',
        challengeToken: challenge.token,
        frames: makeFaceFrames(FACE_VECTOR, challenge.challenge),
      })
    );
    expect(verify.status).toBe(200);
    const verifyJson = (await verify.json()) as {
      ok: boolean;
      liveness: LivenessAction;
      session: { id: string; faceVerified: boolean; voiceVerified: boolean } | null;
    };
    expect(verifyJson.ok).toBe(true);
    expect(verifyJson.liveness).toBe(challenge.challenge);
    expect(verifyJson.session?.faceVerified).toBe(true);
    expect(verifyJson.session?.voiceVerified).toBe(false);
    const stored = getAuthSession(verifyJson.session!.id);
    expect(stored?.faceVerified).toBe(true);
    expect(hasAuthorizedExecutionSession(verifyJson.session!.id)).toBe(true);

    // Challenge tokens are single-use.
    const replay = await authGatePost(
      jsonRequest('http://localhost/api/auth-gate', {
        action: 'verify-face',
        challengeToken: challenge.token,
        frames: makeFaceFrames(FACE_VECTOR, challenge.challenge),
      })
    );
    expect(replay.status).toBe(409);

    // Merging face onto an existing voice session yields a strict-MFA (both) session.
    const voiceSession = issueVerifiedSession({ voice: true })!;
    const mergeChallenge = await requestChallenge();
    const merged = await authGatePost(
      jsonRequest('http://localhost/api/auth-gate', {
        action: 'verify-face',
        challengeToken: mergeChallenge.token,
        frames: makeFaceFrames(FACE_VECTOR, mergeChallenge.challenge),
        sessionId: voiceSession.id,
      })
    );
    expect(merged.status).toBe(200);
    const mergedJson = (await merged.json()) as {
      session: { id: string; voiceVerified: boolean; faceVerified: boolean };
    };
    expect(mergedJson.session.voiceVerified).toBe(true);
    expect(mergedJson.session.faceVerified).toBe(true);
    expect(getAuthSession(voiceSession.id)).toBeNull();
  });

  it('retires client-computed voice embeddings and issues voice sessions from server audio analysis', async () => {
    // Old client-computed embedding actions are gone from /api/auth-gate.
    for (const action of ['enroll-voice', 'verify-voice']) {
      const res = await authGatePost(
        jsonRequest('http://localhost/api/auth-gate', {
          action,
          name: 'Owner',
          embedding: b64Vector(Array.from({ length: 34 }, (_, i) => i / 34)),
        })
      );
      expect(res.status).toBe(410);
      const json = (await res.json()) as { ok: boolean; session?: unknown };
      expect(json.ok).toBe(false);
      expect(json.session).toBeUndefined();
    }

    await withoutGroqKey(async () => {
      // Enroll via the audio route: features are extracted server-side.
      const ownerWav = makeSpeechWav();
      const enroll = await voiceProfilesPost(
        jsonRequest('http://localhost/api/voice-profiles', {
          name: 'Audio Owner',
          language: 'en',
          tone: 'friendly',
          consent: true,
          audioBase64: ownerWav.toString('base64'),
          mimeType: 'audio/wav',
        })
      );
      expect(enroll.status).toBe(201);
      const enrollJson = (await enroll.json()) as {
        profile: { id: string; hasVoiceprint: boolean; embedding?: unknown };
      };
      expect(enrollJson.profile.hasVoiceprint).toBe(true);
      expect(enrollJson.profile.embedding).toBeUndefined();

      // Public profile list never leaks feature vectors.
      const listRes = await voiceProfilesGet(new Request('http://localhost/api/voice-profiles'));
      const listJson = (await listRes.json()) as {
        profiles: Array<Record<string, unknown>>;
      };
      expect(listJson.profiles.some((p) => p.id === enrollJson.profile.id)).toBe(true);
      for (const p of listJson.profiles) {
        expect(p.embedding).toBeUndefined();
        expect(p.envelope).toBeUndefined();
      }

      // Raw client-computed feature payloads are rejected.
      const rawChallenge = issueChallenge(enrollJson.profile.id);
      const rawFeatures = await voiceVerifyPost(
        jsonRequest('http://localhost/api/voice-profiles/verify', {
          token: rawChallenge.token,
          envelope: new Array(64).fill(0.1),
          durationMs: 2000,
          cv: 0.4,
        })
      );
      expect(rawFeatures.status).toBe(400);
      expect(((await rawFeatures.json()) as { session?: unknown }).session).toBeUndefined();

      // An impostor audio sample must not unlock or mint a session.
      const impostorChallenge = issueChallenge(enrollJson.profile.id);
      const impostorWav = makeNoiseWav();
      const impostor = await voiceVerifyPost(
        jsonRequest('http://localhost/api/voice-profiles/verify', {
          token: impostorChallenge.token,
          audioBase64: impostorWav.toString('base64'),
          mimeType: 'audio/wav',
        })
      );
      expect(impostor.status).toBe(200);
      const impostorJson = (await impostor.json()) as {
        unlocked: boolean;
        band: string;
        session: unknown;
      };
      expect(impostorJson.unlocked).toBe(false);
      expect(impostorJson.band).not.toBe('pass');
      expect(impostorJson.session).toBeNull();

      // The owner's audio passes and the verify endpoint issues the voice session.
      const challenge = issueChallenge(enrollJson.profile.id);
      const verify = await voiceVerifyPost(
        jsonRequest('http://localhost/api/voice-profiles/verify', {
          token: challenge.token,
          audioBase64: ownerWav.toString('base64'),
          mimeType: 'audio/wav',
        })
      );
      expect(verify.status).toBe(200);
      const verifyJson = (await verify.json()) as {
        unlocked: boolean;
        band: string;
        spectralUsed: boolean;
        session: { id: string; voiceVerified: boolean; faceVerified: boolean } | null;
      };
      expect(verifyJson.unlocked).toBe(true);
      expect(verifyJson.band).toBe('pass');
      expect(verifyJson.spectralUsed).toBe(true);
      expect(verifyJson.session?.voiceVerified).toBe(true);
      expect(verifyJson.session?.faceVerified).toBe(false);
      expect(hasAuthorizedExecutionSession(verifyJson.session!.id)).toBe(true);

      // Merging voice onto an existing face session yields both factors.
      const faceSession = issueVerifiedSession({ face: true })!;
      const mergeChallenge = issueChallenge(enrollJson.profile.id);
      const merged = await voiceVerifyPost(
        jsonRequest('http://localhost/api/voice-profiles/verify', {
          token: mergeChallenge.token,
          audioBase64: ownerWav.toString('base64'),
          mimeType: 'audio/wav',
          sessionId: faceSession.id,
        })
      );
      expect(merged.status).toBe(200);
      const mergedJson = (await merged.json()) as {
        unlocked: boolean;
        session: { id: string; voiceVerified: boolean; faceVerified: boolean };
      };
      expect(mergedJson.unlocked).toBe(true);
      expect(mergedJson.session.voiceVerified).toBe(true);
      expect(mergedJson.session.faceVerified).toBe(true);
      expect(getAuthSession(faceSession.id)).toBeNull();
    });
  });

  it('middleware trusts only the server session, ignores factor headers, and covers execution routes', async () => {
    const faceSession = issueVerifiedSession({ face: true })!;

    // Forged factor headers without a session must not authorize anything.
    const forged = middleware(
      new NextRequest('http://localhost/api/tools/run', {
        method: 'POST',
        headers: { 'x-auth-voice': '1', 'x-auth-face': '1' },
      })
    );
    expect(forged.status).toBe(403);

    // A valid session authorizes protected execution routes using only x-auth-session.
    for (const [method, path] of [
      ['POST', '/api/tools/run'],
      ['POST', '/api/gesture'],
      ['POST', '/api/workflows/run'],
      ['POST', '/api/agents/swarm'],
      ['POST', '/api/mcp'],
      ['POST', '/api/tools/sdk'],
      ['POST', '/api/security/offline'],
    ] as const) {
      const res = middleware(
        new NextRequest(`http://localhost${path}`, {
          method,
          headers: { 'x-auth-session': faceSession.id },
        })
      );
      expect(res.headers.get('x-middleware-next')).toBe('1');
    }

    // Read-only endpoints stay public.
    const gestureGet = middleware(new NextRequest('http://localhost/api/gesture', { method: 'GET' }));
    expect(gestureGet.headers.get('x-middleware-next')).toBe('1');
    const mcpGet = middleware(new NextRequest('http://localhost/api/mcp', { method: 'GET' }));
    expect(mcpGet.headers.get('x-middleware-next')).toBe('1');
    const roeGet = middleware(new NextRequest('http://localhost/api/security/roe', { method: 'GET' }));
    expect(roeGet.headers.get('x-middleware-next')).toBe('1');

    // Protected mutations without a session are rejected.
    const mcpPost = middleware(new NextRequest('http://localhost/api/mcp', { method: 'POST' }));
    expect(mcpPost.status).toBe(403);
    const sdkPost = middleware(new NextRequest('http://localhost/api/tools/sdk', { method: 'POST' }));
    expect(sdkPost.status).toBe(403);
    const secPost = middleware(new NextRequest('http://localhost/api/security/offline', { method: 'POST' }));
    expect(secPost.status).toBe(403);
    const swarmPost = middleware(new NextRequest('http://localhost/api/agents/swarm', { method: 'POST' }));
    expect(swarmPost.status).toBe(403);
    const swarmGet = middleware(new NextRequest('http://localhost/api/agents/swarm', { method: 'GET' }));
    expect(swarmGet.headers.get('x-middleware-next')).toBe('1');
  });

  it('blocks Tier 1+ tools in chat when execution is not authorized but keeps Tier 0 tools', async () => {
    const blockedTier2 = await executeTool(
      'shell_exec',
      { command: 'echo hi', confirm: true },
      'test-session',
      'default',
      { executionAuthorized: false }
    );
    expect(blockedTier2.ok).toBe(false);
    expect((blockedTier2.data as { authRequired?: boolean }).authRequired).toBe(true);

    const blockedTier1 = await executeTool(
      'file_write',
      { path: 'data/workspace/never-created.txt', content: 'x' },
      'test-session',
      'default',
      { executionAuthorized: false }
    );
    expect(blockedTier1.ok).toBe(false);
    expect((blockedTier1.data as { authRequired?: boolean }).authRequired).toBe(true);

    const allowedTier0 = await executeTool('get_time', {}, 'test-session', 'default', {
      executionAuthorized: false,
    });
    expect(allowedTier0.ok).toBe(true);
  });

  it('refuses side-effect instant commands without a verified session', async () => {
    const settings = getSettings('default');

    const blocked = await runInstantCommand('mute', {
      userId: 'default',
      settings,
      authorized: false,
    });
    expect(blocked?.blocked).toBe(true);
    expect(blocked?.ok).toBe(false);

    const allowedInfo = await runInstantCommand("what's the time", {
      userId: 'default',
      settings,
      authorized: false,
    });
    expect(allowedInfo?.blocked).toBeUndefined();
    expect(allowedInfo?.ok).toBe(true);

    const res = await instantPost(
      jsonRequest('http://localhost/api/instant', { text: 'mute' })
    );
    expect(res.status).toBe(403);
    const json = (await res.json()) as { ok: boolean; authorized: boolean; matched: boolean };
    expect(json.ok).toBe(false);
    expect(json.authorized).toBe(false);
    expect(json.matched).toBe(true);

    const faceSession = issueVerifiedSession({ face: true })!;
    const blockedWithSpoofedHeaders = await instantPost(
      jsonRequest(
        'http://localhost/api/instant',
        { text: 'mute' },
        { 'x-auth-voice': '1', 'x-auth-face': '1' }
      )
    );
    expect(blockedWithSpoofedHeaders.status).toBe(403);

    // With a real session the route proceeds to execute the instant command
    // (mute is harmless on hosts without audio tooling; it reports ok/error data).
    const authorized = await instantPost(
      jsonRequest(
        'http://localhost/api/instant',
        { text: "what's the time" },
        { 'x-auth-session': faceSession.id }
      )
    );
    expect(authorized.status).toBe(200);
  });
});
