export const DEFAULT_GROQ_STT_MODEL = 'whisper-large-v3-turbo';
export const GROQ_STT_FALLBACK_MODEL = 'whisper-large-v3';

export function isSttConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

export function defaultSttModel(): string {
  return process.env.GROQ_STT_MODEL?.trim() || DEFAULT_GROQ_STT_MODEL;
}

function audioFilename(mimeHint: string): string {
  const mime = mimeHint.toLowerCase();
  if (mime.includes('webm')) return 'audio.webm';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'audio.mp3';
  if (mime.includes('mp4') || mime.includes('m4a')) return 'audio.m4a';
  if (mime.includes('ogg')) return 'audio.ogg';
  if (mime.includes('flac')) return 'audio.flac';
  return 'audio.wav';
}

function providerErrorMessage(raw: string, status: number): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } | string };
    const msg =
      typeof parsed.error === 'string' ? parsed.error : parsed.error?.message || '';
    if (msg) return msg.slice(0, 200);
  } catch {
    // non-JSON body
  }
  return `provider returned HTTP ${status}`;
}

export type TranscribeOutcome =
  | {
      ok: true;
      transcript: string;
      provider: 'groq-whisper';
      model: string;
      language: string;
      durationSec?: number;
    }
  | {
      ok: false;
      status: number;
      error: string;
      unavailable?: boolean;
    };

/**
 * Real server-side speech-to-text via Groq Whisper (OpenAI-compatible
 * `/audio/transcriptions`). Returns an explicit failure when no provider is
 * configured — never a fabricated transcript.
 */
export async function transcribeAudio(
  audio: Buffer,
  opts: { mimeType?: string; language?: 'en' | 'hi' } = {}
): Promise<TranscribeOutcome> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      unavailable: true,
      error:
        'Server transcription is not configured. Set GROQ_API_KEY in .env.local to transcribe uploaded audio server-side, or use browser SpeechRecognition.',
    };
  }

  const mime = opts.mimeType || 'audio/wav';
  const language = opts.language === 'hi' ? 'hi' : 'en';
  const primary = defaultSttModel();
  const models = primary === GROQ_STT_FALLBACK_MODEL ? [primary] : [primary, GROQ_STT_FALLBACK_MODEL];
  let lastError = '';

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(audio)], { type: mime }), audioFilename(mime));
    form.append('model', model);
    form.append('language', language);
    form.append('response_format', 'json');
    form.append('temperature', '0');

    let res: Response;
    try {
      res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(45000),
      });
    } catch (err) {
      return {
        ok: false,
        status: 502,
        error: `Transcription provider unreachable${err instanceof Error ? `: ${err.message}` : ''}.`,
      };
    }

    const raw = await res.text().catch(() => '');
    if (res.ok) {
      let json: { text?: string; language?: string; duration?: number } = {};
      try {
        json = JSON.parse(raw) as typeof json;
      } catch {
        return { ok: false, status: 502, error: 'Transcription provider returned an unreadable response.' };
      }
      const transcript = String(json.text ?? '').trim();
      if (!transcript) {
        return { ok: false, status: 422, error: 'No speech was detected in the audio sample.' };
      }
      return {
        ok: true,
        transcript,
        provider: 'groq-whisper',
        model,
        language: typeof json.language === 'string' && json.language ? json.language : language,
        durationSec: typeof json.duration === 'number' ? json.duration : undefined,
      };
    }

    lastError = providerErrorMessage(raw, res.status);
    const modelRejected =
      (res.status === 400 || res.status === 404) &&
      /model|decommission|not found|does not exist|invalid/i.test(raw);
    if (modelRejected && i < models.length - 1) continue;
    break;
  }

  return {
    ok: false,
    status: 502,
    error: `Transcription failed: ${lastError || 'provider error'}.`,
  };
}
