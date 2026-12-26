import { NextRequest, NextResponse } from 'next/server';
import { createUser, getUserByEmail, hashPassword, generateOtp, storeOtp, createTokens, TIER_LIMITS } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, displayName, password, tier = 'free', locale = 'en' } = body;

    if (!email || !displayName || !password) {
      return NextResponse.json({ error: 'Email, display name, and password are required' }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = getUserByEmail(normalizedEmail);
    if (existing) {
      return NextResponse.json({ error: 'Email already registered' }, { status: 409 });
    }

    if (password.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
    }

    if (!['free', 'plus', 'pro'].includes(tier)) {
      return NextResponse.json({ error: 'Invalid tier' }, { status: 400 });
    }

    // Create user (unverified)
    const passwordHash = hashPassword(password);
    const user = createUser(normalizedEmail, displayName.trim(), passwordHash, tier as 'free' | 'plus' | 'pro', locale);

    // Send OTP for verification
    const code = generateOtp();
    storeOtp(normalizedEmail, code, 'signup');

    // In production, send email here. For prototype, return code in response (dev only).
    const isDev = process.env.NODE_ENV === 'development';

    return NextResponse.json({
      message: 'Account created. Please verify your email.',
      userId: user.id,
      devOtp: isDev ? code : undefined,
      tierLimits: TIER_LIMITS[tier as keyof typeof TIER_LIMITS],
    });
  } catch (err) {
    console.error('Signup error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}