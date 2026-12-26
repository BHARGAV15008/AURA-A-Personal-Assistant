import { randomUUID } from 'node:crypto';
import { resolveUserFromRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);

  // Only Pro tier or admin can send invites
  if (authCtx.tier !== 'pro') {
    return Response.json({ error: 'Beta invites require Pro tier' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({})) as { email?: string; tier?: 'free' | 'plus' | 'pro' };
  const email = body.email?.toLowerCase().trim();
  const tier = body.tier || 'plus';

  if (!email || !email.includes('@')) {
    return Response.json({ error: 'Valid email required' }, { status: 400 });
  }

  if (!['free', 'plus', 'pro'].includes(tier)) {
    return Response.json({ error: 'Invalid tier' }, { status: 400 });
  }

  const db = getDb();

  // Check if already invited
  const existing = db.prepare('SELECT * FROM beta_invites WHERE email = ?').get(email);
  if (existing) {
    return Response.json({ error: 'Email already invited', invite: existing }, { status: 409 });
  }

  // Create invite
  const invite = {
    id: randomUUID(),
    email,
    tier,
    invitedBy: authCtx.userId,
    token: randomUUID(),
    status: 'pending',
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // 7 days
    createdAt: new Date().toISOString(),
  };

  db.prepare(`
    INSERT INTO beta_invites (id, email, tier, invited_by, token, status, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(invite.id, invite.email, invite.tier, invite.invitedBy, invite.token, invite.status, invite.expiresAt, invite.createdAt);

  // In production: send email with invite link
  const inviteUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/beta/accept?token=${invite.token}`;

  return Response.json({
    invite: { ...invite, inviteUrl },
    message: 'Invite created. Send this link to the user.',
  }, { status: 201 });
}

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);

  if (authCtx.tier !== 'pro') {
    return Response.json({ error: 'Pro tier required' }, { status: 403 });
  }

  const db = getDb();
  const invites = db.prepare('SELECT * FROM beta_invites WHERE invited_by = ? ORDER BY created_at DESC').all(authCtx.userId);

  return Response.json({ invites });
}