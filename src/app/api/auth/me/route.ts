import { NextRequest, NextResponse } from 'next/server';
import { verifyJwt, getUserById, verifyApiToken, getQuotaSnapshot } from '@/lib/auth';

export async function GET(req: NextRequest) {
  try {
    // Try API token first (Authorization: Bearer <token>)
    const authHeader = req.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7);
      const user = verifyApiToken(token);
      if (user) {
        const quota = getQuotaSnapshot(user.id, user.tier);
        return NextResponse.json({ user: { id: user.id, email: user.email, displayName: user.displayName, tier: user.tier, locale: user.locale }, quota, authType: 'api_token' });
      }
    }

    // Try access token cookie
    const accessToken = req.cookies.get('access_token')?.value;
    if (!accessToken) {
      return NextResponse.json({ user: null }, { status: 401 });
    }

    const payload = verifyJwt(accessToken);
    if (!payload || payload.type !== 'access') {
      return NextResponse.json({ user: null }, { status: 401 });
    }

    const user = getUserById(payload.userId);
    if (!user) {
      return NextResponse.json({ user: null }, { status: 401 });
    }

    const quota = getQuotaSnapshot(user.id, user.tier);
    return NextResponse.json({ user: { id: user.id, email: user.email, displayName: user.displayName, tier: user.tier, locale: user.locale }, quota, authType: 'cookie' });
  } catch (err) {
    console.error('Auth me error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}