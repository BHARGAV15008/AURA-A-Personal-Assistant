import { ensureSchedulerStarted, listNotifications, markNotificationsRead } from '@/lib/scheduler';

export const runtime = 'nodejs';

export async function GET() {
  ensureSchedulerStarted();
  return Response.json(listNotifications());
}

export async function PATCH(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { id?: string };
  markNotificationsRead(body.id);
  return Response.json(listNotifications());
}
