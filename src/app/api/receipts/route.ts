import { resolveUserFromRequest } from '@/lib/auth';
import { listActionReceipts, undoActionReceipt } from '@/lib/policy';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const ctx = resolveUserFromRequest(req);
  return Response.json({ receipts: listActionReceipts(ctx.userId) });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { id?: string };
  const id = String(body.id ?? '').trim();
  if (!id) {
    return Response.json({ error: 'Receipt id is required.' }, { status: 400 });
  }
  const res = undoActionReceipt(id);
  return Response.json(res, { status: res.ok ? 200 : 400 });
}
