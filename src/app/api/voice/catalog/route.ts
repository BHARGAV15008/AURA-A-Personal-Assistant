import { filterInternetVoices, INTERNET_VOICES } from '@/lib/voice-catalog';
import { describeInternetVoiceAvailability } from '@/lib/server-tts';

export const runtime = 'nodejs';

/**
 * Searchable catalog of internet neural voice IDs with honest availability
 * flags for each provider (Edge needs the optional edge-tts package; cloud
 * providers need their API keys in the server environment).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const voices = filterInternetVoices({
    q: url.searchParams.get('q') || '',
    provider: url.searchParams.get('provider') || 'all',
    gender: url.searchParams.get('gender') || 'all',
  });
  const providers = await describeInternetVoiceAvailability();
  return Response.json({
    total: INTERNET_VOICES.length,
    voices: voices.map((v) => ({ ...v, available: providers[v.provider].available })),
    providers,
    note:
      'Internet neural voices use network TTS. When the selected provider is unavailable AURA falls back to the browser voice and reports the reason in the /api/tts response.',
  });
}
