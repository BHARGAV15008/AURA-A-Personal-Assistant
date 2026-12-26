import { describe, expect, it } from 'vitest';
import {
  VOICEPRINT_DIM,
  createVoiceProfile,
  extractRmsEnvelope,
  extractVoiceFeatures,
  issueChallenge,
  parseWavPcm16,
  scoreVoiceAttempt,
  transcriptMatchesPhrase,
  verifyChallengeAttempt,
} from '../src/lib/voiceprint';

function makePcm16Wav(samples: Float32Array, sampleRate = 16000): Buffer {
  const dataSize = samples.length * 2;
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
  for (let i = 0; i < samples.length; i++) {
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  }
  return buf;
}

function makeSpeechLikeSignal(sampleRate = 16000, seconds = 2.0): Float32Array {
  const total = Math.floor(sampleRate * seconds);
  const out = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    // Dynamic syllabic amplitude modulation (CV >= 0.25)
    const syllable = Math.abs(Math.sin(Math.PI * 3.2 * t)) > 0.35 ? 0.6 : 0.05;
    out[i] = syllable * Math.sin(2 * Math.PI * 190 * t);
  }
  return out;
}

function makeFlatToneSignal(sampleRate = 16000, seconds = 2.0): Float32Array {
  const total = Math.floor(sampleRate * seconds);
  const out = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    out[i] = 0.5 * Math.sin(2 * Math.PI * 220 * (i / sampleRate));
  }
  return out;
}

describe('Voiceprint & Challenge-Response Suite', () => {
  it('enforces mandatory consent before profile creation', () => {
    expect(() =>
      createVoiceProfile({
        name: 'NoConsent',
        language: 'en',
        tone: 'friendly',
        consent: false,
        envelope: new Array(64).fill(0.1),
        durationMs: 2000,
        cv: 0.4,
      })
    ).toThrow(/consent/i);
  });

  it('passes matching speech dynamics and rejects flat-tone synthetic impostor', () => {
    const refWav = makePcm16Wav(makeSpeechLikeSignal());
    const parsedRef = parseWavPcm16(refWav);
    expect(parsedRef).not.toBeNull();
    const refFeatures = extractRmsEnvelope(parsedRef!.samples, parsedRef!.sampleRate);
    expect(refFeatures.cv).toBeGreaterThanOrEqual(0.25);

    const passScore = scoreVoiceAttempt(refFeatures, refFeatures);
    expect(passScore.score).toBeGreaterThanOrEqual(0.72);
    expect(passScore.band).toBe('pass');
    expect(passScore.unlocked).toBe(true);

    const flatFeatures = extractRmsEnvelope(makeFlatToneSignal(), 16000);
    expect(flatFeatures.cv).toBeLessThan(0.2);
    const spoofScore = scoreVoiceAttempt(refFeatures, flatFeatures);
    expect(spoofScore.flatTonePenalized).toBe(true);
    expect(spoofScore.score).toBeLessThan(0.6);
    expect(spoofScore.band).toBe('fail');
    expect(spoofScore.unlocked).toBe(false);
  });

  it('extracts a 32-D spectral voiceprint and enforces the spoken challenge phrase', () => {
    const features = extractVoiceFeatures(makeSpeechLikeSignal(), 16000);
    expect(features.embedding).toHaveLength(VOICEPRINT_DIM);
    expect(features.envelope).toHaveLength(64);

    const profile = createVoiceProfile({
      name: 'SpectralSpeaker',
      language: 'en',
      tone: 'friendly',
      consent: true,
      envelope: features.envelope,
      durationMs: features.durationMs,
      cv: features.cv,
      embedding: features.embedding,
    });
    expect(profile.hasVoiceprint).toBe(true);

    expect(transcriptMatchesPhrase('amber beacon cipher', 'um, amber then beacon and cipher')).toBe(true);
    expect(transcriptMatchesPhrase('amber beacon cipher', 'cipher beacon amber')).toBe(false);

    // Wrong spoken phrase fails even when the voiceprint matches.
    const wrongChallenge = issueChallenge(profile.id);
    const wrong = verifyChallengeAttempt(wrongChallenge.token, features, {
      transcript: 'completely different words',
      requireTranscript: true,
    });
    expect(wrong.transcriptVerified).toBe(false);
    expect(wrong.unlocked).toBe(false);
    expect(wrong.band).toBe('fail');
    expect(wrong.spectralUsed).toBe(true);

    // Missing transcript fails when transcription is required.
    const missingChallenge = issueChallenge(profile.id);
    const missing = verifyChallengeAttempt(missingChallenge.token, features, {
      requireTranscript: true,
    });
    expect(missing.transcriptVerified).toBe(false);
    expect(missing.unlocked).toBe(false);

    // Matching voiceprint + spoken phrase passes.
    const goodChallenge = issueChallenge(profile.id);
    const spoken = goodChallenge.challengePhrase
      .split(' ')
      .map((w) => ` ${w} `)
      .join('and');
    const good = verifyChallengeAttempt(goodChallenge.token, features, {
      transcript: spoken,
      requireTranscript: true,
    });
    expect(good.transcriptVerified).toBe(true);
    expect(good.unlocked).toBe(true);
    expect(good.band).toBe('pass');
    expect(good.spectralUsed).toBe(true);
  });

  it('enforces single-use 3-word challenge tokens', () => {
    const refFeatures = extractRmsEnvelope(makeSpeechLikeSignal(), 16000);
    const profile = createVoiceProfile({
      name: 'TestSpeaker',
      language: 'en',
      tone: 'friendly',
      consent: true,
      envelope: refFeatures.envelope,
      durationMs: refFeatures.durationMs,
      cv: refFeatures.cv,
    });

    const challenge = issueChallenge(profile.id);
    expect(challenge.challengePhrase.split(' ').length).toBe(3);

    const res = verifyChallengeAttempt(challenge.token, refFeatures);
    expect(res.unlocked).toBe(true);
    expect(() => verifyChallengeAttempt(challenge.token, refFeatures)).toThrow(/already been used/i);
  });
});
