import { resolveUserFromRequest } from '@/lib/auth';
import { getDb, updateSettings } from '@/lib/db';
import {
  createVoiceProfile,
  decodeAudioTo16kMono,
  deleteVoiceProfile,
  extractVoiceFeatures,
  listVoiceProfiles,
  toPublicVoiceProfile,
} from '@/lib/voiceprint';
import type { AuraLanguage, PersonaTone } from '@/lib/types';

export const runtime = 'nodejs';

function getAuthCtx(req: Request) {
  return resolveUserFromRequest(req);
}

export async function GET(req: Request) {
  const authCtx = getAuthCtx(req);
  const profiles = listVoiceProfiles(authCtx.userId).map(toPublicVoiceProfile);
  return Response.json({
    profiles,
    cloningEngine: {
      prototype: 'spectral voiceprint (32-D) + rhythm profile',
      productionTarget: 'Coqui XTTS-v2 (17 langs incl. Hindi) / F5-TTS / OpenVoice V2',
      connected: false,
    },
  });
}

export async function POST(req: Request) {
  const authCtx = getAuthCtx(req);
  const contentType = req.headers.get('content-type') || '';

  let name = '';
  let language: AuraLanguage = 'en';
  let tone: PersonaTone = 'friendly';
  let consent = false;
  let consentText: string | undefined;
  let audioBuffer: Buffer | null = null;
  let mimeHint = 'audio/wav';

  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    name = String(form.get('name') ?? '').trim();
    const lang = String(form.get('language') ?? 'en');
    language = lang === 'hi' ? 'hi' : 'en';
    const t = String(form.get('tone') ?? 'friendly');
    tone = t === 'formal' ? 'formal' : 'friendly';
    consent = String(form.get('consent') ?? '') === 'true';
    const ct = form.get('consentText');
    if (typeof ct === 'string' && ct.trim()) consentText = ct.trim();
    const file = form.get('audio');
    if (file instanceof File) {
      audioBuffer = Buffer.from(await file.arrayBuffer());
      mimeHint = file.type || mimeHint;
    }
  } else {
    const body = (await req.json().catch(() => ({}))) as {
      name?: string;
      language?: AuraLanguage;
      tone?: PersonaTone;
      consent?: boolean;
      consentText?: string;
      audioBase64?: string;
      mimeType?: string;
    };
    name = String(body.name ?? '').trim();
    language = body.language === 'hi' ? 'hi' : 'en';
    tone = body.tone === 'formal' ? 'formal' : 'friendly';
    consent = Boolean(body.consent);
    consentText = body.consentText;
    if (body.audioBase64) {
      const clean = body.audioBase64.replace(/^data:[^;]+;base64,/, '');
      audioBuffer = Buffer.from(clean, 'base64');
    }
    if (body.mimeType) mimeHint = body.mimeType;
  }

  if (!name) {
    return Response.json({ error: 'Profile name is required.' }, { status: 400 });
  }
  if (!consent) {
    return Response.json(
      { error: 'Explicit consent declaration is required before enrolling a voice profile.' },
      { status: 400 }
    );
  }
  if (!audioBuffer || audioBuffer.length === 0) {
    return Response.json(
      { error: 'A real voice recording is required. Client-computed feature arrays are not accepted.' },
      { status: 400 }
    );
  }

  try {
    const decoded = await decodeAudioTo16kMono(audioBuffer, mimeHint);
    const features = extractVoiceFeatures(decoded.samples, decoded.sampleRate);
    if (features.embedding.length === 0) {
      return Response.json(
        { error: 'Audio sample is too short or silent. Record 2–3 seconds of clear speech.' },
        { status: 400 }
      );
    }

    const profile = createVoiceProfile({
      name,
      language,
      tone,
      consent,
      consentText,
      envelope: features.envelope,
      durationMs: features.durationMs,
      cv: features.cv,
      embedding: features.embedding,
      userId: authCtx.userId,
    });

    if (profile.isPrimary) {
      updateSettings(authCtx.userId, { activeVoiceProfileId: profile.id, language: profile.language, tone: profile.tone });
    }

    return Response.json({ profile: toPublicVoiceProfile(profile) }, { status: 201 });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Failed to enroll voice profile.' },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const authCtx = getAuthCtx(req);
  const body = (await req.json().catch(() => ({}))) as { id?: string; action?: string };
  const id = String(body.id ?? '').trim();
  if (!id) {
    return Response.json({ error: 'Profile id is required.' }, { status: 400 });
  }

  const db = getDb();
  const profiles = listVoiceProfiles(authCtx.userId);
  const profile = profiles.find((p) => p.id === id);
  if (!profile) {
    return Response.json({ error: 'Voice profile not found.' }, { status: 404 });
  }

  if (body.action === 'setPrimary' || !body.action) {
    db.prepare('UPDATE voice_profiles SET is_primary = 0 WHERE user_id = ?').run(authCtx.userId);
    db.prepare('UPDATE voice_profiles SET is_primary = 1 WHERE id = ?').run(id);
    updateSettings(authCtx.userId, { activeVoiceProfileId: id, language: profile.language, tone: profile.tone });
  }

  return Response.json({
    profiles: listVoiceProfiles(authCtx.userId).map(toPublicVoiceProfile),
    activeVoiceProfileId: id,
  });
}

export async function DELETE(req: Request) {
  const authCtx = getAuthCtx(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) {
    return Response.json({ error: 'Profile id is required.' }, { status: 400 });
  }
  const res = deleteVoiceProfile(id, authCtx.userId);
  if (!res.ok) {
    return Response.json({ error: 'Voice profile not found.' }, { status: 404 });
  }
  const remaining = listVoiceProfiles(authCtx.userId);
  updateSettings(authCtx.userId, { activeVoiceProfileId: remaining[0]?.id ?? null });
  return Response.json({ ok: true, profiles: remaining.map(toPublicVoiceProfile) });
}
