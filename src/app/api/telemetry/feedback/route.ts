import { randomUUID } from 'node:crypto';
import { resolveUserFromRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = await req.json().catch(() => ({})) as {
    type?: 'bug' | 'feature' | 'confusion' | 'praise' | 'crash';
    title?: string;
    description?: string;
    context?: Record<string, unknown>;
    severity?: 'low' | 'medium' | 'high' | 'critical';
    url?: string;
    userAgent?: string;
  };

  const type = body.type || 'feature';
  const title = body.title?.trim();
  const description = body.description?.trim();

  if (!title || !description) {
    return Response.json({ error: 'Title and description required' }, { status: 400 });
  }

  const validTypes = ['bug', 'feature', 'confusion', 'praise', 'crash'];
  if (!validTypes.includes(type)) {
    return Response.json({ error: 'Invalid feedback type' }, { status: 400 });
  }

  const validSeverities = ['low', 'medium', 'high', 'critical'];
  const severity = body.severity || (type === 'crash' ? 'critical' : type === 'bug' ? 'high' : 'medium');
  if (!validSeverities.includes(severity)) {
    return Response.json({ error: 'Invalid severity' }, { status: 400 });
  }

  const db = getDb();
  const id = randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO feedback (id, user_id, type, title, description, context_json, severity, url, user_agent, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    authCtx.userId,
    type,
    title,
    description,
    JSON.stringify(body.context || {}),
    severity,
    body.url || '',
    body.userAgent || '',
    now
  );

  // Auto-create GitHub issue for critical bugs/crashes
  if (severity === 'critical' && (type === 'bug' || type === 'crash')) {
    // In production: call GitHub API
    console.log(`[Feedback] Critical issue auto-reported: ${title}`);
  }

  return Response.json({
    feedbackId: id,
    message: 'Thank you for your feedback!',
  }, { status: 201 });
}

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);

  // Only Pro tier can view all feedback
  if (authCtx.tier !== 'pro') {
    return Response.json({ error: 'Pro tier required' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type');
  const severity = searchParams.get('severity');
  const limit = parseInt(searchParams.get('limit') || '50', 10);

  const db = getDb();
  let query = 'SELECT * FROM feedback WHERE 1=1';
  const params: (string | number)[] = [];

  if (type) {
    query += ' AND type = ?';
    params.push(type);
  }
  if (severity) {
    query += ' AND severity = ?';
    params.push(severity);
  }

  query += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);

  const feedback = db.prepare(query).all(...params);

  return Response.json({ feedback });
}