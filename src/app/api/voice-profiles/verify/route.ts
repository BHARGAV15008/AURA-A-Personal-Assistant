import { resolveUserFromRequest } from '@/lib/auth';
import { issueVerifiedSession } from '@/lib/auth-gate';
import { updateSettings } from '@/lib/db';
import { isSttConfigured, transcribeAudio } from '@/lib/server-stt';
import {
  decodeAudioTo16kMono,
  extractVoiceFeatures,
  listVoiceProfiles,
  verifyChallengeAttempt,
} from '@/lib/voiceprint';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const contentType = req.headers.get('content-type') || '';

  let token = '';
  let sessionId: string | null = null;
  let audioBuffer: Buffer | null = null;
  let mimeHint = 'audio/wav';

  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    token = String(form.get('token') ?? '').trim();
    const sid = form.get('sessionId');
    if (typeof sid === 'string' && sid.trim()) sessionId = sid.trim();
    const file = form.get('audio');
    if (file instanceof File) {
      audioBuffer = Buffer.from(await file.arrayBuffer());
      mimeHint = file.type || mimeHint;
    }
  } else {
    const body = (await req.json().catch(() => ({}))) as {
      token?: string;
      sessionId?: string;
      audioBase64?: string;
      mimeType?: string;
      envelope?: unknown;
      durationMs?: unknown;
      cv?: unknown;
      embedding?: unknown;
    };
    if (
      body.envelope !== undefined ||
      body.durationMs !== undefined ||
      body.cv !== undefined ||
      body.embedding !== undefined
    ) {
      return Response.json(
        {
          error:
            'Raw feature payloads are not accepted. Upload the audio attempt; features are extracted server-side.',
        },
        { status: 400 }
      );
    }
    token = String(body.token ?? '').trim();
    if (typeof body.sessionId === 'string' && body.sessionId.trim()) sessionId = body.sessionId.trim();
    if (body.audioBase64) {
      const clean = body.audioBase64.replace(/^data:[^;]+;base64,/, '');
      audioBuffer = Buffer.from(clean, 'base64');
    }
    if (body.mimeType) mimeHint = body.mimeType;
  }

  if (!token) {
    return Response.json({ error: 'Challenge token is required.' }, { status: 400 });
  }
  if (!audioBuffer || audioBuffer.length === 0) {
    return Response.json(
      { error: 'Audio attempt is required. Client-computed feature arrays are not accepted.' },
      { status: 400 }
    );
  }

  try {
    const decoded = await decodeAudioTo16kMono(audioBuffer, mimeHint);
    const features = extractVoiceFeatures(decoded.samples, decoded.sampleRate);
    if (features.embedding.length === 0) {
      return Response.json(
        { error: 'Audio attempt is too short or silent. Speak the three-word challenge clearly and retry.' },
        { status: 400 }
      );
    }

    // When Whisper is configured, the spoken phrase must match the issued
    // challenge (liveness against pre-recorded/replayed audio). We transcribe
    // with language 'en' because challenge words are English.
    let transcript: string | undefined;
    const requireTranscript = isSttConfigured();
    if (requireTranscript) {
      const stt = await transcribeAudio(audioBuffer, { mimeType: mimeHint, language: 'en' });
      if (!stt.ok) {
        return Response.json(
          {
            error: stt.unavailable
              ? 'Server transcription is unavailable; cannot verify the spoken challenge phrase.'
              : stt.error,
            mode: 'stt-error',
          },
          { status: stt.status === 422 ? 422 : 502 }
        );
      }
      transcript = stt.transcript;
    }

    const result = verifyChallengeAttempt(token, features, { transcript, requireTranscript });
    let session = null as ReturnType<typeof issueVerifiedSession>;
    if (result.unlocked) {
      const profiles = listVoiceProfiles(authCtx.userId);
      const profile = profiles.find((p) => p.id === result.profileId);
      if (profile) {
        updateSettings(authCtx.userId, {
          activeVoiceProfileId: profile.id,
          language: profile.language,
          tone: profile.tone,
        });
      }
      // Only a passed challenge-response (and matching spoken phrase when
      // Whisper is configured) can issue the voice-verified session.
      session = issueVerifiedSession({ voice: true, existingSessionId: sessionId });
    }

    return Response.json({ ...result, session });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Verification failed.' },
      { status: 400 }
    );
  }
}
