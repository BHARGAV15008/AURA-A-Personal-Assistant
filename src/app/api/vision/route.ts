import { resolveUserFromRequest } from '@/lib/auth';
import { analyzeImage, CAMERA_PROMPT, parseImageDataUrl } from '@/lib/vision';

export const runtime = 'nodejs';

const MAX_BODY_BYTES = 12 * 1024 * 1024;

/** One-frame vision look for webcam Vision mode (ported from OpenUltron vision_mode). */
export async function POST(req: Request) {
  resolveUserFromRequest(req);
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) {
    return Response.json({ ok: false, error: 'Frame too large (max 12 MB).' }, { status: 413 });
  }
  let body: { image?: string; question?: string; mode?: string };
  try {
    body = JSON.parse(raw) as { image?: string; question?: string; mode?: string };
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  if (!parseImageDataUrl(body.image)) {
    return Response.json({ ok: false, error: 'image must be a JPEG/PNG/WebP data URL.' }, { status: 400 });
  }
  const question = String(body.question ?? '').trim().slice(0, 400) || 'What do you see?';
  const prompt =
    body.mode === 'camera'
      ? CAMERA_PROMPT.replace('{q}', question.replace(/"/g, "'"))
      : undefined;
  const result = await analyzeImage({ image: String(body.image), question, prompt });
  return Response.json(result, { status: result.ok ? 200 : 422 });
}
