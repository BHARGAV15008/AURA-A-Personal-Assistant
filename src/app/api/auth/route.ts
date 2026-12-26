import { resolveUserFromRequest } from '@/lib/auth';
import { getQuotaSnapshot, consumeQuota, checkRateLimit } from '@/lib/policy';
import type { PlanTier } from '@/lib/types';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const ctx = resolveUserFromRequest(req);
  const quotas = getQuotaSnapshot(ctx.userId, ctx.tier);

  return Response.json({
    authenticated: ctx.authenticated,
    user: ctx.user,
    quotas,
    tokens: [], // API tokens now at /api/auth/tokens
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    action?: 'register' | 'login' | 'logout' | 'issueToken' | 'revokeToken' | 'setTier';
    email?: string;
    password?: string;
    displayName?: string;
    label?: string;
    tokenId?: string;
    tier?: PlanTier;
  };

  const action = body.action || 'login';

  if (action === 'logout') {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Set-Cookie': 'access_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; refresh_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
      },
    });
  }

  // Redirect to new auth endpoints
  const baseUrl = new URL(req.url).origin;

  if (action === 'register') {
    return Response.json({
      error: 'Use /api/auth/signup for registration',
      redirect: `${baseUrl}/api/auth/signup`,
    }, { status: 307 });
  }

  if (action === 'login') {
    return Response.json({
      error: 'Use /api/auth/signin + /api/auth/verify-otp for login',
      redirect: `${baseUrl}/api/auth/signin`,
    }, { status: 307 });
  }

  const ctx = resolveUserFromRequest(req);
  if (!ctx.authenticated || !ctx.user) {
    return Response.json({ error: 'Authentication required.' }, { status: 401 });
  }

  if (action === 'issueToken') {
    return Response.json({
      error: 'Use /api/auth/tokens for API tokens',
      redirect: `${baseUrl}/api/auth/tokens`,
    }, { status: 307 });
  }

  if (action === 'revokeToken') {
    return Response.json({
      error: 'Use DELETE /api/auth/tokens?id=<tokenId> to revoke',
    }, { status: 400 });
  }

  if (action === 'setTier' && body.tier && ['free', 'plus', 'pro'].includes(body.tier)) {
    return Response.json({
      error: 'Tier changes via payment webhook (Razorpay)',
    }, { status: 400 });
  }

  return Response.json({ error: 'Unsupported auth action. Use new auth endpoints.' }, { status: 400 });
}