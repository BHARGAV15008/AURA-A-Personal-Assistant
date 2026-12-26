import { resolveUserFromRequest } from '@/lib/auth';
import {
  getSwarmCatalog,
  listSwarmMissions,
  runSwarmMission,
  selectSwarmAgents,
  type SwarmMissionInput,
} from '@/lib/swarm';

export const runtime = 'nodejs';
// Multi-agent missions run several tools sequentially in a bounded pool.
export const maxDuration = 120;

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const missions = listSwarmMissions(authCtx.userId, 10);
  const catalog = getSwarmCatalog();
  return Response.json({
    missions: missions.map((m) => ({
      id: m.id,
      goal: m.goal,
      target: m.target,
      status: m.status,
      createdAt: m.createdAt,
      finishedAt: m.finishedAt,
      totals: m.totals,
    })),
    counts: catalog.counts,
    groups: catalog.groups,
    agents: catalog.agents.map((a) => ({
      id: a.id,
      name: a.name,
      role: a.role,
      category: a.category,
      group: a.group,
      accent: a.accent,
      topology: a.topology,
      tools: a.tools,
    })),
  });
}

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as Partial<SwarmMissionInput>;
  const goal = String(body.goal ?? '').trim();
  if (!goal) {
    return Response.json({ ok: false, error: 'Mission goal is required.' }, { status: 400 });
  }
  if (goal.length > 4000) {
    return Response.json({ ok: false, error: 'Mission goal is too long (max 4000 characters).' }, { status: 400 });
  }
  const category =
    body.category === 'cyber' || body.category === 'aiml' || body.category === 'core' ? body.category : 'all';
  const agentIds = Array.isArray(body.agentIds) ? body.agentIds.map(String).slice(0, 50) : undefined;
  const group = typeof body.group === 'string' ? body.group : undefined;
  const selected = selectSwarmAgents({
    agentIds,
    group,
    category,
    maxAgents: Number(body.maxAgents) || 20,
  });
  if (selected.length === 0) {
    return Response.json(
      { ok: false, error: 'No catalog agents matched that selection. Check category, group or agentIds.' },
      { status: 400 }
    );
  }
  try {
    const mission = await runSwarmMission(
      { goal, target: body.target ? String(body.target) : undefined, agentIds, group, category, maxAgents: selected.length },
      authCtx.userId
    );
    return Response.json({ ok: true, mission }, { status: 201 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Swarm mission failed.' },
      { status: 500 }
    );
  }
}
