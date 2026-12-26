import { listCommunityTools, registerCommunityTool, validateToolPackage, type CommunityToolPackage } from '@/lib/tool-sdk';

export const runtime = 'nodejs';

export async function GET() {
  return Response.json({ tools: listCommunityTools() });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Partial<CommunityToolPackage>;
  const validation = validateToolPackage(body);
  if (!validation.ok) {
    return Response.json({ ok: false, errors: validation.errors }, { status: 400 });
  }
  const saved = registerCommunityTool(body as CommunityToolPackage);
  return Response.json({ ok: true, ...saved }, { status: 201 });
}
