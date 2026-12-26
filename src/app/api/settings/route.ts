import { resolveUserFromRequest } from '@/lib/auth';
import { getSettings, updateSettings } from '@/lib/db';
import type { AuraSettings, LlmProviderOption } from '@/lib/types';

export const runtime = 'nodejs';

const VALID_PROVIDERS: LlmProviderOption[] = [
  'auto',
  'glm',
  'openai',
  'gemini',
  'openrouter',
  'groq',
  'nvidia',
  'anthropic',
  'ollama',
  'custom',
  'local',
];

function sanitizeSettingsForClient(s: AuraSettings) {
  return {
    ...s,
    customAiApiKey: s.customAiApiKey ? '********' : '',
    hasCustomAiApiKey: Boolean(s.customAiApiKey),
  };
}

function getAuthCtx(req: Request) {
  return resolveUserFromRequest(req);
}

export async function GET(req: Request) {
  const authCtx = getAuthCtx(req);
  return Response.json({ settings: sanitizeSettingsForClient(getSettings(authCtx.userId)) });
}

export async function PUT(req: Request) {
  const authCtx = getAuthCtx(req);
  const body = (await req.json().catch(() => ({}))) as Partial<AuraSettings>;
  const patch: Partial<AuraSettings> = {};

  if (
    body.mode &&
    [
      'general',
      'developer',
      'researcher',
      'aiml',
      'projects',
      'security',
      'pentest',
      'monitoring',
      'forensics',
      'ethicalhacking',
    ].includes(body.mode)
  )
    patch.mode = body.mode;
  if (body.tone && ['formal', 'friendly'].includes(body.tone)) patch.tone = body.tone;
  if (body.language && ['en', 'hi'].includes(body.language)) patch.language = body.language;
  if (typeof body.wakeWord === 'string' && body.wakeWord.trim()) patch.wakeWord = body.wakeWord.trim();
  if (typeof body.autoSpeak === 'boolean') patch.autoSpeak = body.autoSpeak;
  if (body.llmProvider && VALID_PROVIDERS.includes(body.llmProvider)) {
    patch.llmProvider = body.llmProvider;
  }
  if (typeof body.customAiBaseUrl === 'string') {
    patch.customAiBaseUrl = body.customAiBaseUrl.trim();
  }
  if (typeof body.customAiModel === 'string') {
    patch.customAiModel = body.customAiModel.trim();
  }
  if (typeof body.customAiApiKey === 'string' && body.customAiApiKey !== '********') {
    patch.customAiApiKey = body.customAiApiKey.trim();
  }
  if (body.activeVoiceProfileId !== undefined) {
    patch.activeVoiceProfileId = body.activeVoiceProfileId;
  }
  if (body.orbStyle === 'orb' || body.orbStyle === 'humanoid') {
    patch.orbStyle = body.orbStyle;
  }
  if (typeof body.internetVoiceId === 'string') {
    patch.internetVoiceId = body.internetVoiceId.trim().slice(0, 80);
  }
  if (
    body.internetVoiceProvider === 'auto' ||
    body.internetVoiceProvider === 'edge' ||
    body.internetVoiceProvider === 'elevenlabs' ||
    body.internetVoiceProvider === 'openai'
  ) {
    patch.internetVoiceProvider = body.internetVoiceProvider;
  }
  if (typeof body.instantCommands === 'boolean') {
    patch.instantCommands = body.instantCommands;
  }
  if (typeof body.autoFocusWindows === 'boolean') {
    patch.autoFocusWindows = body.autoFocusWindows;
  }
  if (typeof body.fullscreenMode === 'boolean') {
    patch.fullscreenMode = body.fullscreenMode;
  }
  if (
    body.companionMode === 'none' ||
    body.companionMode === 'friend' ||
    body.companionMode === 'girlfriend' ||
    body.companionMode === 'romantic'
  ) {
    patch.companionMode = body.companionMode;
  }
  if (typeof body.customPersona === 'string') {
    patch.customPersona = body.customPersona.trim().slice(0, 80);
  }

  const next = updateSettings(authCtx.userId, patch);
  return Response.json({ settings: sanitizeSettingsForClient(next) });
}

export async function POST(req: Request) {
  return PUT(req);
}
