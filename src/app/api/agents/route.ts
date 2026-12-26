import { listAgentJobs, spawnAgentJob } from '@/lib/agents';
import { resolveUserFromRequest } from '@/lib/auth';
import { consumeQuota } from '@/lib/policy';
import type { AgentJob } from '@/lib/types';

export const runtime = 'nodejs';

const VALID_TYPES: AgentJob['type'][] = ['research', 'coding-note', 'daily-plan', 'code-review', 'recon-report'];

export async function GET() {
  return Response.json({ jobs: listAgentJobs() });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { type?: AgentJob['type']; input?: string };
  const type = body.type;
  const input = String(body.input ?? '').trim();

  if (!type || !VALID_TYPES.includes(type)) {
    return Response.json({ error: `Invalid agent type. Choose: ${VALID_TYPES.join(', ')}` }, { status: 400 });
  }
  if (!input) {
    return Response.json({ error: 'Input prompt or target is required.' }, { status: 400 });
  }

  const authCtx = resolveUserFromRequest(req);
  const quota = consumeQuota(authCtx.userId, authCtx.tier, 'agent', 1);
  if (!quota.allowed) {
    return Response.json({ error: quota.reason, quotas: quota.snapshot }, { status: 429 });
  }

  const job = spawnAgentJob(type, input);
  return Response.json({ job }, { status: 201 });
}
