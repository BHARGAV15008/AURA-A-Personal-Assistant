import { resolveUserFromRequest } from '@/lib/auth';
import { getPromptCacheStats, clearPromptCache, invalidateUserPromptCache } from '@/lib/prompt-cache';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const stats = getPromptCacheStats();

  return Response.json({
    ...stats,
    userId: authCtx.userId,
  });
}

export async function DELETE(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const { searchParams } = new URL(req.url);

  if (searchParams.get('all') === 'true') {
    const count = clearPromptCache();
    return Response.json({ cleared: count, message: 'All prompt cache cleared' });
  }

  const count = invalidateUserPromptCache(authCtx.userId);
  return Response.json({ invalidated: count, message: `Invalidated ${count} entries for user ${authCtx.userId}` });
}