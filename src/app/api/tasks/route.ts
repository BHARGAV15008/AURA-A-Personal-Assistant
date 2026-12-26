import { createLiveTask, deleteLiveTask, ensureSchedulerStarted, listLiveTasks } from '@/lib/scheduler';
import type { LiveTask } from '@/lib/types';

export const runtime = 'nodejs';

const VALID_KINDS: LiveTask['kind'][] = ['reminder', 'monitor', 'recon-check'];

export async function GET() {
  ensureSchedulerStarted();
  return Response.json(listLiveTasks());
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    title?: string;
    kind?: LiveTask['kind'];
    schedule?: string;
    payload?: Record<string, unknown>;
  };

  const title = String(body.title ?? '').trim();
  const kind = body.kind || 'reminder';
  const schedule = String(body.schedule ?? 'in:10m').trim();

  if (!title) {
    return Response.json({ error: 'Task title is required.' }, { status: 400 });
  }
  if (!VALID_KINDS.includes(kind)) {
    return Response.json({ error: `Invalid kind. Choose: ${VALID_KINDS.join(', ')}` }, { status: 400 });
  }

  const task = createLiveTask({ title, kind, schedule, payload: body.payload });
  return Response.json({ task }, { status: 201 });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) {
    return Response.json({ error: 'Task id is required.' }, { status: 400 });
  }
  const ok = deleteLiveTask(id);
  if (!ok) {
    return Response.json({ error: 'Task not found.' }, { status: 404 });
  }
  return Response.json({ ok: true });
}
