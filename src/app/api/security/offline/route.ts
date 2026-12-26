import { runOfflineLab, type OfflineOp } from '@/lib/security/offline';

export const runtime = 'nodejs';

const VALID_OPS: OfflineOp[] = ['hash', 'encode', 'jwt', 'urlparse', 'xor', 'rot13', 'entropy'];

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    op?: string;
    input?: string;
    options?: Record<string, string>;
  };

  const op = String(body.op ?? '').trim() as OfflineOp;
  if (!VALID_OPS.includes(op)) {
    return Response.json({ error: `Unsupported offline op. Use one of: ${VALID_OPS.join(', ')}` }, { status: 400 });
  }

  const input = String(body.input ?? '');
  const result = runOfflineLab(op, input, body.options);
  return Response.json({ ok: true, op, result });
}
