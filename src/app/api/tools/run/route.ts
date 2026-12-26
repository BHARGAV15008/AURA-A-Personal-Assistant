import { resolveUserFromRequest } from '@/lib/auth';
import { executeTool } from '@/lib/tools';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as {
    tool?: string;
    args?: Record<string, unknown>;
    sessionId?: string;
  };

  const tool = String(body.tool ?? '').trim();
  if (!tool) {
    return Response.json({ ok: false, error: 'Tool name is required.' }, { status: 400 });
  }

  const result = await executeTool(tool, body.args ?? {}, body.sessionId || 'console', authCtx.userId);
  return Response.json(result, { status: result.ok ? 200 : 400 });
}
