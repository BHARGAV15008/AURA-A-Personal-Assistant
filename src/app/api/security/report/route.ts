import { getDb } from '@/lib/db';
import { listRoeScopes } from '@/lib/security/roe';

export const runtime = 'nodejs';

export async function GET() {
  const db = getDb();
  const scopes = listRoeScopes();
  const logs = db
    .prepare('SELECT * FROM security_audit_logs ORDER BY created_at DESC LIMIT 100')
    .all() as Array<{
    action: string;
    target: string;
    in_scope: number;
    reason: string;
    badge: string;
    result_summary: string;
    created_at: string;
  }>;

  const realCount = logs.filter((l) => l.badge === 'REAL').length;
  const simCount = logs.filter((l) => l.badge === 'SIMULATED').length;
  const refusedCount = logs.filter((l) => l.badge === 'GATE' && !l.in_scope).length;

  const lines = [
    '# AURA PTES Security Assessment Report',
    '',
    `Generated: ${new Date().toISOString()}`,
    'Classification: Authorized Security Engineering Engagement Only',
    '',
    '## 1. Executive Summary',
    `- Active ROE Scopes: ${scopes.length}`,
    `- Audited Events: ${logs.length} (${realCount} REAL, ${simCount} SIMULATED, ${refusedCount} ROE Gate Refusals)`,
    '',
    '## 2. Rules of Engagement (Authorized Scope)',
    ...(scopes.length > 0
      ? scopes.map(
          (s) =>
            `- **${s.authorizationRef}**: \`${s.targets.join(', ')}\` (${s.windowStart} to ${s.windowEnd}) — ${s.notes || 'No notes'}`
        )
      : ['- No active ROE records currently registered.']),
    '',
    '## 3. Execution & Audit Trail',
    ...(logs.length > 0
      ? logs.map(
          (l) =>
            `- [${l.badge}] \`${l.action}\` on \`${l.target || 'N/A'}\` | In-Scope: ${l.in_scope ? 'YES' : 'NO'} | ${l.result_summary} (${l.created_at})`
        )
      : ['- No security actions recorded yet.']),
    '',
    '## 4. Remediation & Verification Guidance',
    '- Treat all `[SIMULATED]` outputs as prototype structural placeholders; verify with local operator binaries inside ROE.',
    '- Re-run ROE scope checks (`check_scope`) before every engagement window change.',
  ];

  const markdown = lines.join('\n');
  return new Response(markdown, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': 'attachment; filename="aura-ptes-report.md"',
    },
  });
}
