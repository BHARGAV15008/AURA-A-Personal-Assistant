import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getUserByEmail, createUser, createTokens, TIER_LIMITS } from '@/lib/auth';

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/auth/oauth/google/callback`;
const FRONTEND_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

export async function GET(req: NextRequest) {
  try {
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
      return NextResponse.redirect(`${FRONTEND_URL}/auth?error=oauth_not_configured`);
    }

    const { searchParams } = new URL(req.url);
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const storedState = req.cookies.get('oauth_state')?.value;

    if (!code || !state || state !== storedState) {
      return NextResponse.redirect(`${FRONTEND_URL}/auth?error=invalid_state`);
    }

    // Exchange code for tokens
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      console.error('Google token exchange failed:', await tokenRes.text());
      return NextResponse.redirect(`${FRONTEND_URL}/auth?error=token_exchange_failed`);
    }

    const tokenData = await tokenRes.json();

    // Get user info
    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userInfoRes.ok) {
      return NextResponse.redirect(`${FRONTEND_URL}/auth?error=userinfo_failed`);
    }

    const googleUser = await userInfoRes.json();
    const email = googleUser.email?.toLowerCase();
    const displayName = googleUser.name || email.split('@')[0];

    if (!email) {
      return NextResponse.redirect(`${FRONTEND_URL}/auth?error=no_email`);
    }

    // Find or create user
    let user = getUserByEmail(email);
    if (!user) {
      // Create new user with random password (OAuth only)
      const randomPassword = crypto.randomBytes(32).toString('hex');
      user = createUser(email, displayName, randomPassword, 'free', 'en');
    }

    // Create tokens
    const { accessToken, refreshToken } = createTokens(user);

    // Redirect to frontend with tokens in URL (for SPA) or set cookies
    const response = NextResponse.redirect(`${FRONTEND_URL}/auth/callback`);

    response.cookies.set('access_token', accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 15 * 60,
      path: '/',
    });

    response.cookies.set('refresh_token', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60,
      path: '/',
    });

    // Clear OAuth state
    response.cookies.set('oauth_state', '', { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 0, path: '/' });

    return response;
  } catch (err) {
    console.error('OAuth callback error:', err);
    return NextResponse.redirect(`${FRONTEND_URL}/auth?error=internal_error`);
  }
}