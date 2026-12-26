import crypto from 'node:crypto';
import { resolveUserFromRequest } from '@/lib/auth';
import { getSettings } from '@/lib/db';
import { defaultSttModel, isSttConfigured } from '@/lib/server-stt';
import { describeServerTts } from '@/lib/server-tts';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const settings = getSettings(authCtx.userId);

  // GLM-ASR websocket support (only when explicitly configured).
  const hasGlmAsr = !!process.env.GLM_ASR_API_KEY;
  const serverStt = isSttConfigured();
  const tts = await describeServerTts();

  return Response.json({
    sessionId: crypto.randomUUID(),
    mode: serverStt
      ? 'groq-whisper'
      : hasGlmAsr
        ? 'glm-asr-websocket'
        : 'browser-webspeech',
    wsUrl: hasGlmAsr ? '/api/voice/asr/ws' : null,
    wakeWord: settings.wakeWord,
    language: settings.language,
    fallbackSttEndpoint: '/api/voice/stt',
    serverStt: {
      available: serverStt,
      provider: serverStt ? 'groq-whisper' : null,
      model: serverStt ? defaultSttModel() : null,
    },
    tts: {
      endpoint: '/api/tts',
      mode: tts.provider,
      available: tts.available,
    },
    ttsEndpoint: '/api/tts',
  });
}
