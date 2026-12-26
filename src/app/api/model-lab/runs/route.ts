import { resolveUserFromRequest } from '@/lib/auth';
import { hasAuthorizedExecutionSession } from '@/lib/auth-gate';
import {
  compareEvalRuns,
  getRun,
  listRuns,
  renderRunMarkdown,
  runEvalSuite,
} from '@/lib/model-lab';
import type { EvalTargetSpec } from '@/lib/types';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (id) {
    const run = getRun(authCtx.userId, id);
    if (!run) return Response.json({ ok: false, error: 'Eval run not found.' }, { status: 404 });

    const format = (searchParams.get('format') || '').toLowerCase();
    if (format === 'markdown' || format === 'md') {
      return new Response(renderRunMarkdown(run), {
        status: 200,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': `attachment; filename="aura-model-lab-${run.id}.md"`,
        },
      });
    }
    if (format === 'json') {
      return new Response(JSON.stringify({ ...run, exportedAt: new Date().toISOString() }, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="aura-model-lab-${run.id}.json"`,
        },
      });
    }

    const compareId = searchParams.get('compare');
    if (compareId) {
      const baseline = getRun(authCtx.userId, compareId);
      if (!baseline) return Response.json({ ok: false, error: 'Baseline run not found.' }, { status: 404 });
      return Response.json({
        ok: true,
        run,
        baseline,
        comparison: compareEvalRuns(baseline, run),
      });
    }
    return Response.json({ ok: true, run });
  }

  const suiteId = searchParams.get('suiteId') || undefined;
  const limitRaw = Number(searchParams.get('limit') || 15);
  const limit = Number.isFinite(limitRaw) ? limitRaw : 15;
  return Response.json({ ok: true, runs: listRuns(authCtx.userId, suiteId, limit) });
}

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  // Running evals spends provider credits and sends prompts to external models,
  // so it requires a server-verified voice/face session (same gate as Tier 1+
  // tools). Middleware enforces this too; keep the route check for defense in depth.
  if (!hasAuthorizedExecutionSession(req.headers.get('x-auth-session'))) {
    return Response.json(
      {
        ok: false,
        authRequired: true,
        error:
          'Biometric verification required before running Model Lab evaluations. Verify voice or face in Voice & Vault or Gesture Control, then try again.',
      },
      { status: 403 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    suiteId?: string;
    targets?: EvalTargetSpec[];
    budgetUsd?: number;
  };
  const res = await runEvalSuite(authCtx.userId, {
    suiteId: String(body.suiteId ?? ''),
    targets: Array.isArray(body.targets) ? body.targets : [],
    budgetUsd: body.budgetUsd,
  });
  if (!res.ok) return Response.json(res, { status: res.status ?? 400 });
  return Response.json({ ok: true, run: res.run }, { status: 201 });
}
