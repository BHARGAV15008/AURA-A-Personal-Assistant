import { resolveUserFromRequest } from '@/lib/auth';
import { getSettings } from '@/lib/db';
import { synthesizeSpeech, synthesizeWithInternetVoice, type SpeechSynthesisResult } from '@/lib/server-tts';
import { listVoiceProfiles } from '@/lib/voiceprint';

export const runtime = 'nodejs';

const MAX_TTS_CHARS = 4000;

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as {
    text?: string;
    profileId?: string;
    language?: 'en' | 'hi';
    tone?: 'formal' | 'friendly';
    voiceId?: string;
    voiceProvider?: string;
  };
  const text = String(body.text ?? '').trim();
  if (!text) {
    return Response.json({ error: 'Text is required for TTS.' }, { status: 400 });
  }

  const settings = getSettings(authCtx.userId);
  const profileId = body.profileId || settings.activeVoiceProfileId;
  const profile = profileId
    ? listVoiceProfiles(authCtx.userId).find((p) => p.id === profileId) ||
      listVoiceProfiles().find((p) => p.id === profileId)
    : undefined;

  const language = profile?.language || body.language || settings.language;
  const tone = profile?.tone || body.tone || settings.tone;

  const internetVoiceId = (body.voiceId || settings.internetVoiceId || '').trim();
  const internetProvider = body.voiceProvider || settings.internetVoiceProvider;
  let result: SpeechSynthesisResult | null = null;
  let internetError: string | undefined;
  if (internetVoiceId) {
    const internet = await synthesizeWithInternetVoice(text.slice(0, MAX_TTS_CHARS), internetVoiceId, {
      language,
      tone,
      voiceProvider: internetProvider,
    });
    result = internet.result ?? null;
    internetError = internet.error;
  } else {
    result = await synthesizeSpeech(text.slice(0, MAX_TTS_CHARS), { language, tone });
  }

  if (!result) {
    // No server engine available: tell the client to use Web Speech API.
    return Response.json(
      {
        error:
          internetError ||
          'No server TTS engine is available. Install espeak-ng on Linux, configure Groq Orpheus (GROQ_TTS_MODEL), or let the browser synthesize speech.',
        fallback: 'browser',
        ...(internetVoiceId ? { voiceId: internetVoiceId } : {}),
      },
      {
        status: 503,
        headers: {
          'X-AURA-TTS-Mode': 'browser-fallback',
          'X-AURA-Voice-Profile': profile ? profile.name : 'default',
        },
      }
    );
  }

  return new Response(new Uint8Array(result.audio), {
    status: 200,
    headers: {
      'Content-Type': result.contentType,
      'Content-Length': String(result.audio.length),
      'Cache-Control': 'no-store',
      'X-AURA-Sample-Rate': String(result.sampleRate),
      'X-AURA-TTS-Mode': result.provider,
      'X-AURA-TTS-Model': result.model,
      'X-AURA-TTS-Voice': result.voice,
      'X-AURA-Voice-Profile': profile ? profile.name : 'default',
      ...(internetVoiceId ? { 'X-AURA-Internet-Voice': internetVoiceId } : {}),
      'X-AURA-Cloning-Engine': profile?.cloningEngine || 'system default',
    },
  });
}
