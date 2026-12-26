import { resolveUserFromRequest } from '@/lib/auth';
import { createSuite, deleteSuite, listSuites, updateSuite } from '@/lib/model-lab';
import type { EvalSuiteInput } from '@/lib/types';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  return Response.json({ suites: listSuites(authCtx.userId) });
}

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as Partial<EvalSuiteInput>;
  const res = createSuite(authCtx.userId, body);
  if (!res.ok) return Response.json(res, { status: 400 });
  return Response.json(res, { status: 201 });
}

export async function PATCH(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as Partial<EvalSuiteInput> & { id?: string };
  const id = String(body.id ?? '').trim();
  if (!id) return Response.json({ ok: false, error: 'Suite id is required.' }, { status: 400 });
  const res = updateSuite(authCtx.userId, id, body);
  if (!res.ok) return Response.json(res, { status: 400 });
  return Response.json(res);
}

export async function DELETE(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  if (!id) return Response.json({ ok: false, error: 'Suite id is required.' }, { status: 400 });
  const ok = deleteSuite(authCtx.userId, id);
  if (!ok) return Response.json({ ok: false, error: 'Eval suite not found.' }, { status: 404 });
  return Response.json({ ok: true });
}
