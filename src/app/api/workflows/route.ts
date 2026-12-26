import { resolveUserFromRequest } from '@/lib/auth';
import {
  createWorkflow,
  deleteWorkflow,
  ensureWorkflowScheduler,
  listWorkflowRuns,
  listWorkflows,
  updateWorkflow,
  type WorkflowInput,
} from '@/lib/workflows';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  ensureWorkflowScheduler();
  return Response.json({
    workflows: listWorkflows(authCtx.userId),
    runs: listWorkflowRuns(authCtx.userId, undefined, 25),
  });
}

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as Partial<WorkflowInput>;
  const res = createWorkflow(authCtx.userId, {
    name: String(body.name ?? ''),
    description: body.description,
    schedule: body.schedule,
    steps: Array.isArray(body.steps) ? body.steps : [],
    enabled: body.enabled,
    notifyOnComplete: body.notifyOnComplete,
  });
  return Response.json(res, { status: res.ok ? 201 : 400 });
}

export async function PATCH(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as Partial<WorkflowInput> & { id?: string };
  if (!body.id) return Response.json({ ok: false, errors: ['Workflow id is required.'] }, { status: 400 });
  const res = updateWorkflow(authCtx.userId, String(body.id), body);
  return Response.json(res, { status: res.ok ? 200 : 400 });
}

export async function DELETE(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return Response.json({ ok: false, error: 'Workflow id is required.' }, { status: 400 });
  const ok = deleteWorkflow(authCtx.userId, id);
  return Response.json({ ok }, { status: ok ? 200 : 404 });
}
