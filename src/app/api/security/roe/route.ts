import { checkScope, createRoeScope, deleteRoeScope, listRoeScopes } from '@/lib/security/roe';

export const runtime = 'nodejs';

export async function GET() {
  return Response.json({ scopes: listRoeScopes() });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    targets?: string[] | string;
    windowStart?: string;
    windowEnd?: string;
    authorizationRef?: string;
    notes?: string;
  };

  const targets = Array.isArray(body.targets)
    ? body.targets
    : String(body.targets ?? '')
        .split(/[,\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const now = Date.now();
  const windowStart = body.windowStart || new Date(now - 60_000).toISOString();
  const windowEnd = body.windowEnd || new Date(now + 24 * 3_600_000).toISOString();
  const authorizationRef = String(body.authorizationRef ?? '').trim();

  try {
    const scope = createRoeScope({
      targets,
      windowStart,
      windowEnd,
      authorizationRef,
      notes: body.notes,
    });
    return Response.json({ scope }, { status: 201 });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Invalid ROE scope.' },
      { status: 400 }
    );
  }
}

export async function PUT(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { target?: string };
  const target = String(body.target ?? '').trim();
  const result = checkScope(target);
  return Response.json(result);
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) {
    return Response.json({ error: 'ROE scope id is required.' }, { status: 400 });
  }
  const deleted = deleteRoeScope(id);
  if (!deleted) {
    return Response.json({ error: 'ROE scope not found.' }, { status: 404 });
  }
  return Response.json({ ok: true });
}
