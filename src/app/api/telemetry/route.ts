import os from 'node:os';
import { getDb } from '@/lib/db';
import { resolveUserFromRequest } from '@/lib/auth';
import { getPromptCacheStats } from '@/lib/prompt-cache';
import { getAllToolDescriptors } from '@/lib/tools';
import { listRoeScopes } from '@/lib/security/roe';

function computePercentile(sorted: number[], pct: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1));
  return sorted[idx];
}

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const db = getDb();

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const memoryUsedPct = Number((((totalMem - freeMem) / Math.max(1, totalMem)) * 100).toFixed(1));

  const toolCallRows = db
    .prepare('SELECT tool, tier, duration_ms, created_at FROM tool_calls ORDER BY created_at DESC LIMIT 200')
    .all() as Array<{ tool: string; tier: number; duration_ms: number; created_at: string }>;

  const byToolMap = new Map<string, number>();
  const byTierMap = new Map<number, number>([
    [0, 0],
    [1, 0],
    [2, 0],
  ]);

  for (const row of toolCallRows) {
    byToolMap.set(row.tool, (byToolMap.get(row.tool) ?? 0) + 1);
    byTierMap.set(row.tier, (byTierMap.get(row.tier) ?? 0) + 1);
  }

  const latencyRows = db
    .prepare(
      'SELECT latency_ms, created_at FROM messages WHERE role = ? AND latency_ms IS NOT NULL ORDER BY created_at DESC LIMIT 24'
    )
    .all('assistant') as Array<{ latency_ms: number; created_at: string }>;

  const auditRows = db
    .prepare('SELECT action, target, in_scope, badge, created_at FROM security_audit_logs ORDER BY created_at DESC LIMIT 30')
    .all() as Array<{ action: string; target: string; in_scope: number; badge: string; created_at: string }>;

  const counts = {
    messages: (db.prepare('SELECT COUNT(*) as c FROM messages').get() as { c: number }).c,
    memories: (db.prepare('SELECT COUNT(*) as c FROM memories').get() as { c: number }).c,
    kbDocs: (db.prepare('SELECT COUNT(*) as c FROM kb_documents').get() as { c: number }).c,
    digitalisedDocs: (db.prepare('SELECT COUNT(*) as c FROM digitalised_docs').get() as { c: number }).c,
    agentJobs: (db.prepare('SELECT COUNT(*) as c FROM agent_jobs').get() as { c: number }).c,
    liveTasks: (db.prepare('SELECT COUNT(*) as c FROM live_tasks').get() as { c: number }).c,
    toolDescriptors: getAllToolDescriptors(authCtx.userId).length,
  };

  const memoryCategories = db
    .prepare('SELECT category, COUNT(*) as count FROM memories GROUP BY category')
    .all() as Array<{ category: string; count: number }>;

  const sortedLatencies = latencyRows.map((r) => r.latency_ms).sort((a, b) => a - b);

  return Response.json({
    system: {
      platform: `${os.platform()} ${os.arch()}`,
      nodeVersion: process.version,
      uptimeSec: Math.round(os.uptime()),
      loadAvg1m: Number(os.loadavg()[0].toFixed(2)),
      memoryUsedPct,
      totalMemGb: Number((totalMem / 1024 ** 3).toFixed(1)),
    },
    counts,
    latencyPercentiles: {
      sampleCount: sortedLatencies.length,
      p50Ms: computePercentile(sortedLatencies, 50),
      p95Ms: computePercentile(sortedLatencies, 95),
      p99Ms: computePercentile(sortedLatencies, 99),
    },
    promptCache: getPromptCacheStats(),
    toolBreakdown: Array.from(byToolMap.entries()).map(([tool, count]) => ({ tool, count })),
    tierBreakdown: Array.from(byTierMap.entries()).map(([tier, count]) => ({ tier: `T${tier}`, count })),
    latencySeries: latencyRows.reverse().map((r, idx) => ({ idx: idx + 1, ms: r.latency_ms })),
    memoryCategories,
    roeScopes: listRoeScopes(),
    recentSecurityAudits: auditRows.map((a) => ({
      action: a.action,
      target: a.target,
      inScope: Boolean(a.in_scope),
      badge: a.badge,
      createdAt: a.created_at,
    })),
  });
}
