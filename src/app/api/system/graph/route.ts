import { resolveUserFromRequest } from '@/lib/auth';
import { buildSystemGraph } from '@/lib/system-graph';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  try {
    const payload = await buildSystemGraph(authCtx.userId);
    return Response.json(payload, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Unable to build system graph.' },
      { status: 500 }
    );
  }
}
