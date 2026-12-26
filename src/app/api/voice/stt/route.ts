import { resolveUserFromRequest } from '@/lib/auth';
import { getSettings } from '@/lib/db';
import { isSttConfigured, transcribeAudio } from '@/lib/server-stt';
import { decodeAudioTo16kMono, extractRmsEnvelope } from '@/lib/voiceprint';

export const runtime = 'nodejs';

function mimeFromDataUrl(value: string): string | null {
  const match = /^data:([^;]+);base64,/.exec(value);
  return match ? match[1] : null;
}

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const settings = getSettings(authCtx.userId);
  const contentType = req.headers.get('content-type') || '';

  let audioBuffer: Buffer | null = null;
  let mimeHint = 'audio/wav';
  let language: 'en' | 'hi' = settings.language === 'hi' ? 'hi' : 'en';

  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    const file = form.get('audio') || form.get('file');
    if (file instanceof File) {
      audioBuffer = Buffer.from(await file.arrayBuffer());
      mimeHint = file.type || mimeHint;
    }
    const lang = form.get('language');
    if (typeof lang === 'string' && (lang === 'en' || lang === 'hi')) language = lang;
  } else {
    const body = (await req.json().catch(() => ({}))) as {
      audioBase64?: string;
      mimeType?: string;
      language?: 'en' | 'hi';
    };
    if (body.audioBase64) {
      const dataUrlMime = mimeFromDataUrl(body.audioBase64);
      if (dataUrlMime) mimeHint = dataUrlMime;
      const cleanB64 = body.audioBase64.replace(/^data:[^;]+;base64,/, '');
      audioBuffer = Buffer.from(cleanB64, 'base64');
    }
    if (body.mimeType) mimeHint = body.mimeType;
    if (body.language === 'en' || body.language === 'hi') language = body.language;
  }

  if (!audioBuffer || audioBuffer.length === 0) {
    return Response.json({ error: 'Audio payload is required.' }, { status: 400 });
  }

  let durationMs: number;
  let sampleRate: number;
  try {
    const decoded = await decodeAudioTo16kMono(audioBuffer, mimeHint);
    const envelope = extractRmsEnvelope(decoded.samples, decoded.sampleRate);
    durationMs = envelope.durationMs;
    sampleRate = decoded.sampleRate;
  } catch {
    return Response.json({ error: 'Unable to decode the audio sample. Send a valid WAV/WebM/MP3 file.' }, { status: 400 });
  }

  if (!isSttConfigured()) {
    return Response.json(
      {
        error:
          'Server transcription is not configured. Set GROQ_API_KEY in .env.local for Whisper transcription, or use browser SpeechRecognition.',
        mode: 'unavailable',
        fallback: 'browser-web-speech',
        durationMs,
        sampleRate,
        language,
      },
      { status: 503, headers: { 'X-AURA-STT-Mode': 'unavailable' } }
    );
  }

  const outcome = await transcribeAudio(audioBuffer, { mimeType: mimeHint, language });
  if (!outcome.ok) {
    return Response.json(
      {
        error: outcome.error,
        mode: outcome.unavailable ? 'unavailable' : 'error',
        ...(outcome.unavailable ? { fallback: 'browser-web-speech' } : {}),
        durationMs,
        sampleRate,
        language,
      },
      {
        status: outcome.status,
        headers: { 'X-AURA-STT-Mode': outcome.unavailable ? 'unavailable' : 'error' },
      }
    );
  }

  return Response.json(
    {
      transcript: outcome.transcript,
      language,
      durationMs,
      sampleRate,
      provider: outcome.provider,
      model: outcome.model,
      durationSec: outcome.durationSec,
      mode: 'server-asr',
    },
    { headers: { 'X-AURA-STT-Mode': outcome.provider } }
  );
}
