import { resolveUserFromRequest } from '@/lib/auth';
import {
  createCustomTool,
  deleteCustomTool,
  listCustomTools,
  updateCustomTool,
  type CustomToolInput,
} from '@/lib/custom-tools';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  return Response.json({ tools: listCustomTools(authCtx.userId) });
}

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as Partial<CustomToolInput>;
  if (body.id) {
    const res = updateCustomTool(authCtx.userId, String(body.id), body);
    return Response.json(res, { status: res.ok ? 200 : 400 });
  }
  const res = createCustomTool(authCtx.userId, {
    name: String(body.name ?? ''),
    description: String(body.description ?? ''),
    kind: (body.kind as CustomToolInput['kind']) || 'template',
    config: (body.config as Record<string, unknown>) || {},
    category: body.category,
    tier: body.tier,
    costEstimate: body.costEstimate,
    parameters: body.parameters as Record<string, unknown> | undefined,
    enabled: body.enabled,
  });
  return Response.json(res, { status: res.ok ? 201 : 400 });
}

export async function PATCH(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as Partial<CustomToolInput> & { id?: string };
  if (!body.id) return Response.json({ ok: false, errors: ['Tool id is required.'] }, { status: 400 });
  const res = updateCustomTool(authCtx.userId, String(body.id), body);
  return Response.json(res, { status: res.ok ? 200 : 400 });
}

export async function DELETE(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return Response.json({ ok: false, error: 'Tool id is required.' }, { status: 400 });
  const ok = deleteCustomTool(authCtx.userId, id);
  return Response.json({ ok }, { status: ok ? 200 : 404 });
}
