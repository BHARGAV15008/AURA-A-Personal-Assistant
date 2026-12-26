import { NextRequest, NextResponse } from 'next/server';
import { getUserByEmail, verifyOtp, createTokens, getUserById } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, code, purpose = 'signin' } = body;

    if (!email || !code) {
      return NextResponse.json({ error: 'Email and code are required' }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = getUserByEmail(normalizedEmail);
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const { valid, error } = verifyOtp(normalizedEmail, code, purpose as 'signup' | 'signin' | 'verify');
    if (!valid) {
      return NextResponse.json({ error: error || 'Invalid or expired code' }, { status: 400 });
    }

    // Create tokens
    const { accessToken, refreshToken } = createTokens(user);

    // Set HttpOnly cookies
    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        tier: user.tier,
        locale: user.locale,
      },
      accessToken, // Also return in body for mobile/API clients
    });

    response.cookies.set('access_token', accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 15 * 60, // 15 minutes
      path: '/',
    });

    response.cookies.set('refresh_token', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60, // 30 days
      path: '/',
    });

    return response;
  } catch (err) {
    console.error('Verify OTP error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}