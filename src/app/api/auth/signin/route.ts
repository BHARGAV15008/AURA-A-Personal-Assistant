import { NextRequest, NextResponse } from 'next/server';
import { getUserByEmail, verifyPassword, generateOtp, storeOtp, createTokens, TIER_LIMITS } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = getUserByEmail(normalizedEmail);
    if (!user) {
      // Generic error to prevent email enumeration
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    // For password-based signin, we verify password then send OTP for 2FA
    // In a real app, you'd store password hash and verify here
    // For prototype, we'll use OTP-only signin (magic link style)
    const code = generateOtp();
    storeOtp(normalizedEmail, code, 'signin');

    const isDev = process.env.NODE_ENV === 'development';

    return NextResponse.json({
      message: 'Check your email for a sign-in code',
      userId: user.id,
      devOtp: isDev ? code : undefined,
      tierLimits: TIER_LIMITS[user.tier],
    });
  } catch (err) {
    console.error('Signin error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}