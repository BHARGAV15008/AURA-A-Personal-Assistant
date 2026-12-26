import { resolveUserFromRequest } from '@/lib/auth';
import { ensureWorkflowScheduler, runWorkflowByNameOrId } from '@/lib/workflows';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  ensureWorkflowScheduler();
  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    workflow?: string;
    input?: Record<string, unknown>;
  };
  const ref = String(body.id ?? body.workflow ?? '').trim();
  if (!ref) {
    return Response.json({ ok: false, error: 'Workflow id or name is required.' }, { status: 400 });
  }
  const input =
    body.input && typeof body.input === 'object' && !Array.isArray(body.input) ? body.input : {};
  const out = await runWorkflowByNameOrId(authCtx.userId, ref, input);
  return Response.json(out, { status: out.ok ? 200 : 400 });
}
