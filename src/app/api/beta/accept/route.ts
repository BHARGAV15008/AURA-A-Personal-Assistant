import { randomUUID } from 'node:crypto';
import { getDb } from '@/lib/db';
import { hashPassword } from '@/lib/auth';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({})) as {
    token?: string;
    email?: string;
    password?: string;
    displayName?: string;
  };

  const token = body.token?.trim();
  const email = body.email?.toLowerCase().trim();
  const password = body.password;
  const displayName = body.displayName?.trim() || email?.split('@')[0] || 'Beta User';

  if (!token || !email || !password) {
    return Response.json({ error: 'Token, email, and password required' }, { status: 400 });
  }

  const db = getDb();

  // Verify invite
  const invite = db.prepare('SELECT * FROM beta_invites WHERE token = ? AND email = ? AND status = ?').get(token, email, 'pending');
  if (!invite) {
    return Response.json({ error: 'Invalid or expired invite' }, { status: 400 });
  }

  // Check expiry
  const expiresAt = invite.expires_at as string;
  if (new Date(expiresAt) < new Date()) {
    return Response.json({ error: 'Invite expired' }, { status: 400 });
  }

  // Check if user already exists
  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (existing) {
    return Response.json({ error: 'User already exists' }, { status: 409 });
  }

  // Create user with invited tier
  const userId = randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  db.prepare(`
    INSERT INTO users (id, email, display_name, password_hash, tier, locale, created_at)
    VALUES (?, ?, ?, ?, ?, 'en', ?)
  `).run(userId, email, displayName, passwordHash, invite.tier, now);

  // Mark invite as used
  db.prepare('UPDATE beta_invites SET status = ?, accepted_at = ?, accepted_by = ? WHERE id = ?')
    .run('accepted', now, userId, invite.id);

  // Create default voice profile for new user
  // (Will be created on first voice enrollment)

  // Return tokens (simplified - in production use /api/auth/verify-otp flow)
  return Response.json({
    userId,
    email,
    displayName,
    tier: invite.tier,
    message: 'Beta account created! Sign in at /api/auth/signin',
  }, { status: 201 });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');

  if (!token) {
    return Response.json({ error: 'Token required' }, { status: 400 });
  }

  const db = getDb();
  const invite = db.prepare('SELECT * FROM beta_invites WHERE token = ? AND status = ?').get(token, 'pending');

  if (!invite) {
    return Response.json({ valid: false, error: 'Invalid or expired invite' });
  }

  const expiresAt = invite.expires_at as string;
  if (new Date(expiresAt) < new Date()) {
    return Response.json({ valid: false, error: 'Invite expired' });
  }

  return Response.json({
    valid: true,
    email: invite.email,
    tier: invite.tier,
    expiresAt,
  });
}