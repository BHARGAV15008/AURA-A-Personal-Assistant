import { resolveUserFromRequest } from '@/lib/auth';
import {
  getDefaultBudgetUsd,
  getRun,
  listAvailableTargets,
  listRuns,
  listSuites,
} from '@/lib/model-lab';


export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const { searchParams } = new URL(req.url);
  const suiteId = searchParams.get('suiteId') || undefined;
  const limitRaw = Number(searchParams.get('limit') || 15);
  const limit = Number.isFinite(limitRaw) ? limitRaw : 15;

  const runId = searchParams.get('runId');
  if (runId) {
    const run = getRun(authCtx.userId, runId);
    if (!run) return Response.json({ ok: false, error: 'Eval run not found.' }, { status: 404 });
    return Response.json({ run });
  }

  const [targets] = await Promise.all([listAvailableTargets(authCtx.userId)]);
  return Response.json({
    suites: listSuites(authCtx.userId),
    runs: listRuns(authCtx.userId, suiteId, limit),
    targets,
    defaults: { budgetUsd: getDefaultBudgetUsd() },
  });
}
