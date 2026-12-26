import { resolveUserFromRequest } from '@/lib/auth';
import {
  cloneVoiceFromDemo,
  deleteVoiceClone,
  listVoiceClones,
  readVoiceCloneDemo,
} from '@/lib/voice-clone';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const { searchParams } = new URL(req.url);
  const demoId = searchParams.get('demo');
  if (demoId) {
    const audio = await readVoiceCloneDemo(demoId, authCtx.userId);
    if (!audio) {
      return Response.json({ error: 'Clone demo not found.' }, { status: 404 });
    }
    return new Response(new Uint8Array(audio), {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Cache-Control': 'no-store',
      },
    });
  }

  return Response.json({ clones: listVoiceClones(authCtx.userId) });
}

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const form = await req.formData().catch(() => null);
  if (!form) {
    return Response.json({ error: 'Expected multipart/form-data with audio file.' }, { status: 400 });
  }

  const name = String(form.get('name') ?? '').trim();
  const registerRaw = String(form.get('register') ?? 'auto').trim().toLowerCase();
  const languageRaw = String(form.get('language') ?? 'en').trim().toLowerCase();
  const audio = form.get('audio');

  if (!name) {
    return Response.json({ error: 'Voice clone name is required.' }, { status: 400 });
  }
  if (!(audio instanceof File) || audio.size === 0) {
    return Response.json({ error: 'A non-empty voice demo audio file is required.' }, { status: 400 });
  }
  if (audio.size > 15 * 1024 * 1024) {
    return Response.json({ error: 'Voice demo file exceeds 15 MB limit.' }, { status: 413 });
  }

  const preferredRegister = registerRaw === 'female' ? 'female' : registerRaw === 'male' ? 'male' : 'auto';
  const language = languageRaw === 'hi' ? 'hi' : 'en';
  const buffer = Buffer.from(await audio.arrayBuffer());

  const clone = await cloneVoiceFromDemo({
    userId: authCtx.userId,
    name,
    audioBuffer: buffer,
    filename: audio.name || 'demo.wav',
    preferredRegister,
    language,
  });

  return Response.json({ ok: true, clone }, { status: 201 });
}

export async function DELETE(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id')?.trim();
  if (!id) {
    return Response.json({ error: 'Clone id is required.' }, { status: 400 });
  }
  const deleted = await deleteVoiceClone(id, authCtx.userId);
  if (!deleted) {
    return Response.json({ error: 'Voice clone not found.' }, { status: 404 });
  }
  return Response.json({ ok: true, id });
}
