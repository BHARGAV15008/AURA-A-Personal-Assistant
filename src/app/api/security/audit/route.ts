import { getDb } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET() {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM security_audit_logs ORDER BY created_at DESC LIMIT 50')
    .all() as Array<{
    id: string;
    action: string;
    target: string;
    in_scope: number;
    reason: string;
    badge: string;
    result_summary: string;
    created_at: string;
  }>;

  return Response.json({
    logs: rows.map((r) => ({
      id: r.id,
      action: r.action,
      target: r.target,
      inScope: Boolean(r.in_scope),
      reason: r.reason,
      badge: r.badge,
      resultSummary: r.result_summary,
      createdAt: r.created_at,
    })),
  });
}
