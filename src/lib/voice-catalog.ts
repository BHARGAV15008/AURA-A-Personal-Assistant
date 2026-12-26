/**
 * Curated internet neural voice IDs (ported from Dhiyami's Voice Studio).
 *
 * - edge: Microsoft Edge Neural voices via the optional `edge-tts` package
 *   (network access required; no API key).
 * - elevenlabs: requires ELEVENLABS_API_KEY.
 * - openai: requires OPENAI_API_KEY.
 *
 * Voices whose provider is not configured stay listed with `available: false`
 * so the UI can explain what is missing instead of silently pretending to use
 * them.
 */

export type InternetVoiceProvider = 'edge' | 'elevenlabs' | 'openai';

export interface InternetVoice {
  voiceId: string;
  provider: InternetVoiceProvider;
  label: string;
  gender: 'Female' | 'Male';
  locale: string;
  style: string;
  requiresKey: boolean;
}

export const INTERNET_VOICES: InternetVoice[] = [
  {
    voiceId: 'en-US-AvaMultilingualNeural',
    provider: 'edge',
    label: 'Ava Multilingual · Warm Lady (Companion)',
    gender: 'Female',
    locale: 'en-US',
    style: 'Expressive, Caring, Conversational (HD)',
    requiresKey: false,
  },
  {
    voiceId: 'en-US-EmmaMultilingualNeural',
    provider: 'edge',
    label: 'Emma Multilingual · Bright Lady / Girl',
    gender: 'Female',
    locale: 'en-US',
    style: 'Cheerful, Clear, Conversational (HD)',
    requiresKey: false,
  },
  {
    voiceId: 'en-IN-NeerjaExpressiveNeural',
    provider: 'edge',
    label: 'Neerja Expressive · Indian Lady',
    gender: 'Female',
    locale: 'en-IN',
    style: 'Friendly, Natural Indian English',
    requiresKey: false,
  },
  {
    voiceId: 'hi-IN-SwaraNeural',
    provider: 'edge',
    label: 'Swara · Hindi Lady',
    gender: 'Female',
    locale: 'hi-IN',
    style: 'Natural Hindi Female',
    requiresKey: false,
  },
  {
    voiceId: 'en-US-JennyNeural',
    provider: 'edge',
    label: 'Jenny · Friendly Girl',
    gender: 'Female',
    locale: 'en-US',
    style: 'Warm, Youthful, Comforting',
    requiresKey: false,
  },
  {
    voiceId: 'en-GB-HollieNeural',
    provider: 'edge',
    label: 'Hollie · British Lady',
    gender: 'Female',
    locale: 'en-GB',
    style: 'Warm British Female',
    requiresKey: false,
  },
  {
    voiceId: 'en-US-AndrewMultilingualNeural',
    provider: 'edge',
    label: 'Andrew Multilingual · Warm Man',
    gender: 'Male',
    locale: 'en-US',
    style: 'Warm, Confident, Authentic (HD)',
    requiresKey: false,
  },
  {
    voiceId: 'en-US-BrianMultilingualNeural',
    provider: 'edge',
    label: 'Brian Multilingual · Casual Man',
    gender: 'Male',
    locale: 'en-US',
    style: 'Approachable, Sincere (HD)',
    requiresKey: false,
  },
  {
    voiceId: 'en-IN-PrabhatNeural',
    provider: 'edge',
    label: 'Prabhat · Indian Man',
    gender: 'Male',
    locale: 'en-IN',
    style: 'Friendly Indian English Male',
    requiresKey: false,
  },
  {
    voiceId: 'hi-IN-MadhurNeural',
    provider: 'edge',
    label: 'Madhur · Hindi Man',
    gender: 'Male',
    locale: 'hi-IN',
    style: 'Natural Hindi Male',
    requiresKey: false,
  },
  {
    voiceId: 'en-GB-OliverNeural',
    provider: 'edge',
    label: 'Oliver · British Man',
    gender: 'Male',
    locale: 'en-GB',
    style: 'Natural British Male',
    requiresKey: false,
  },
  {
    voiceId: '21m00Tcm4TlvDq8ikWAM',
    provider: 'elevenlabs',
    label: 'ElevenLabs · Rachel (Warm Calm Lady)',
    gender: 'Female',
    locale: 'en-US',
    style: 'ElevenLabs Premade ID',
    requiresKey: true,
  },
  {
    voiceId: 'EXAVITQu4vr4xnSDxMaL',
    provider: 'elevenlabs',
    label: 'ElevenLabs · Sarah / Bella (Soft Girl)',
    gender: 'Female',
    locale: 'en-US',
    style: 'ElevenLabs Premade ID',
    requiresKey: true,
  },
  {
    voiceId: 'JBFqnCBsd6RMkjVDRZzb',
    provider: 'elevenlabs',
    label: 'ElevenLabs · George (Warm Man)',
    gender: 'Male',
    locale: 'en-GB',
    style: 'ElevenLabs Premade ID',
    requiresKey: true,
  },
  {
    voiceId: 'nova',
    provider: 'openai',
    label: 'OpenAI HD · Nova (Warm Lady)',
    gender: 'Female',
    locale: 'multi',
    style: 'OpenAI tts-1-hd',
    requiresKey: true,
  },
  {
    voiceId: 'shimmer',
    provider: 'openai',
    label: 'OpenAI HD · Shimmer (Bright Girl)',
    gender: 'Female',
    locale: 'multi',
    style: 'OpenAI tts-1-hd',
    requiresKey: true,
  },
  {
    voiceId: 'onyx',
    provider: 'openai',
    label: 'OpenAI HD · Onyx (Deep Man)',
    gender: 'Male',
    locale: 'multi',
    style: 'OpenAI tts-1-hd',
    requiresKey: true,
  },
];

const OPENAI_VOICES = new Set(['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'onyx', 'nova', 'sage', 'shimmer', 'verse']);

export function inferVoiceProvider(
  voiceId: string,
  provider?: string | null
): InternetVoiceProvider {
  const requested = (provider || 'auto').trim().toLowerCase();
  if (requested === 'edge' || requested === 'elevenlabs' || requested === 'openai') return requested;
  const id = (voiceId || '').trim();
  if (id.endsWith('Neural')) return 'edge';
  if (OPENAI_VOICES.has(id.toLowerCase())) return 'openai';
  if (INTERNET_VOICES.some((v) => v.voiceId === id && v.provider === 'elevenlabs')) return 'elevenlabs';
  return 'edge';
}

export function filterInternetVoices(opts: {
  q?: string;
  provider?: string;
  gender?: string;
}): InternetVoice[] {
  const q = (opts.q || '').trim().toLowerCase();
  const provider = (opts.provider || 'all').trim().toLowerCase();
  const gender = (opts.gender || 'all').trim().toLowerCase();
  return INTERNET_VOICES.filter((v) => {
    if (provider !== 'all' && v.provider !== provider) return false;
    if (gender !== 'all' && v.gender.toLowerCase() !== gender) return false;
    if (!q) return true;
    return [v.voiceId, v.provider, v.label, v.locale, v.style, v.gender]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });
}
