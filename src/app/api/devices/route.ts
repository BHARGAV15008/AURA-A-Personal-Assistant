import { resolveUserFromRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { executeTool } from '@/lib/tools';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const db = getDb();
  const rows = db.prepare('SELECT * FROM devices WHERE user_id = ? ORDER BY room ASC, name ASC').all(authCtx.userId) as Array<{
    id: string;
    name: string;
    room: string;
    capability: string;
    state_json: string;
    last_seen: string;
  }>;

  return Response.json({
    devices: rows.map((r) => ({
      id: r.id,
      name: r.name,
      room: r.room,
      capability: r.capability,
      state: JSON.parse(r.state_json),
      lastSeen: r.last_seen,
    })),
  });
}

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as {
    deviceId?: string;
    action?: string;
    value?: number;
  };
  const deviceId = String(body.deviceId ?? '').trim();
  const action = String(body.action ?? 'toggle').trim();

  if (!deviceId) {
    return Response.json({ error: 'deviceId is required.' }, { status: 400 });
  }

  const result = await executeTool('smart_home_control', { deviceId, action, value: body.value }, 'devices', authCtx.userId);
  return Response.json(result, { status: result.ok ? 200 : 400 });
}
