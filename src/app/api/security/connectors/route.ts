import { runSecurityConnector, SECURITY_CONNECTORS } from '@/lib/security/connectors';

export const runtime = 'nodejs';

export async function GET() {
  return Response.json({ connectors: SECURITY_CONNECTORS });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    connector?: string;
    target?: string;
    recordType?: string;
    flags?: string;
  };

  const connector = String(body.connector ?? '').trim();
  if (!connector) {
    return Response.json({ error: 'Connector name is required.' }, { status: 400 });
  }

  const result = await runSecurityConnector(connector, {
    target: body.target,
    recordType: body.recordType,
    flags: body.flags,
  });

  if (!result.ok) {
    const isRefusal = result.error?.startsWith('ROE_REFUSAL:');
    return Response.json(result, { status: isRefusal ? 403 : 400 });
  }

  return Response.json(result);
}
