import { NextRequest, NextResponse } from 'next/server';
import { verifyJwt, getUserById, createApiToken, listApiTokens, revokeApiToken } from '@/lib/auth';

function getUserFromReq(req: NextRequest) {
  const accessToken = req.cookies.get('access_token')?.value;
  if (!accessToken) return null;
  const payload = verifyJwt(accessToken);
  if (!payload || payload.type !== 'access') return null;
  return getUserById(payload.userId);
}

export async function GET(req: NextRequest) {
  try {
    const user = getUserFromReq(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.tier !== 'pro') return NextResponse.json({ error: 'API tokens require Pro tier' }, { status: 403 });

    const tokens = listApiTokens(user.id);
    return NextResponse.json({ tokens });
  } catch (err) {
    console.error('List API tokens error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = getUserFromReq(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.tier !== 'pro') return NextResponse.json({ error: 'API tokens require Pro tier' }, { status: 403 });

    const body = await req.json();
    const { label } = body;
    if (!label || label.trim().length < 2) {
      return NextResponse.json({ error: 'Label is required (min 2 chars)' }, { status: 400 });
    }

    const { token, prefix } = createApiToken(user.id, label.trim());
    return NextResponse.json({ token, prefix, message: 'Save this token now - it will not be shown again' });
  } catch (err) {
    console.error('Create API token error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = getUserFromReq(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.tier !== 'pro') return NextResponse.json({ error: 'API tokens require Pro tier' }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const tokenId = searchParams.get('id');
    if (!tokenId) return NextResponse.json({ error: 'Token ID required' }, { status: 400 });

    const ok = revokeApiToken(user.id, tokenId);
    if (!ok) return NextResponse.json({ error: 'Token not found' }, { status: 404 });

    return NextResponse.json({ message: 'Token revoked' });
  } catch (err) {
    console.error('Revoke API token error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}