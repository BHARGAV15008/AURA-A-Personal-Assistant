import { resolveUserFromRequest } from '@/lib/auth';
import { getAllToolDescriptors } from '@/lib/tools';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  return Response.json({ tools: getAllToolDescriptors(authCtx.userId) });
}
