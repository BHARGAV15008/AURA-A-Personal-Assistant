import { resolveUserFromRequest } from '@/lib/auth';
import { getSwarmMission } from '@/lib/swarm';

export const runtime = 'nodejs';

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const authCtx = resolveUserFromRequest(req);
  const mission = getSwarmMission(authCtx.userId, id);
  if (!mission) {
    return Response.json({ ok: false, error: 'Swarm mission not found.' }, { status: 404 });
  }
  const url = new URL(req.url);
  if (url.searchParams.get('format') === 'md') {
    return new Response(mission.reportMd, {
      status: 200,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="aura-swarm-report-${mission.id}.md"`,
      },
    });
  }
  return Response.json({ ok: true, mission });
}
