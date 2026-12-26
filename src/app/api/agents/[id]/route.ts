import { getAgentJob } from '@/lib/agents';

export const runtime = 'nodejs';

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const job = getAgentJob(id);
  if (!job) {
    return Response.json({ error: 'Agent job not found.' }, { status: 404 });
  }
  return Response.json({ job });
}
