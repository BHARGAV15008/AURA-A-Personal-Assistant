import { resolveUserFromRequest } from '@/lib/auth';
import { getDb, getSettings } from '@/lib/db';
import { resolveAiEndpoint } from '@/lib/llm';
import { getAllToolDescriptors } from '@/lib/tools';
import { SECURITY_CONNECTORS } from '@/lib/security/connectors';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const db = getDb();
  const settings = getSettings(authCtx.userId);
  const aiEndpoint = await resolveAiEndpoint(settings);

  const memoryCount = (db.prepare('SELECT COUNT(*) as cnt FROM memories WHERE user_id = ?').get(authCtx.userId) as { cnt: number }).cnt;
  const kbDocCount = (db.prepare('SELECT COUNT(*) as cnt FROM kb_documents WHERE user_id = ?').get(authCtx.userId) as { cnt: number }).cnt;
  const deviceCount = (db.prepare('SELECT COUNT(*) as cnt FROM devices WHERE user_id = ?').get(authCtx.userId) as { cnt: number }).cnt;
  const voiceProfileCount = (db.prepare('SELECT COUNT(*) as cnt FROM voice_profiles WHERE user_id = ?').get(authCtx.userId) as { cnt: number }).cnt;
  const activeRoeCount = (db.prepare('SELECT COUNT(*) as cnt FROM roe_scopes WHERE active = 1 AND user_id = ?').get(authCtx.userId) as { cnt: number }).cnt;
  const unreadNotifications = (db.prepare('SELECT COUNT(*) as cnt FROM notifications WHERE read = 0 AND user_id = ?').get(authCtx.userId) as { cnt: number }).cnt;
  const avgRow = db
    .prepare('SELECT AVG(latency_ms) as avgMs FROM messages WHERE role = ? AND latency_ms IS NOT NULL AND user_id = ?')
    .get('assistant', authCtx.userId) as { avgMs: number | null };

  const activeModel = aiEndpoint
    ? `${aiEndpoint.provider}:${aiEndpoint.model}`
    : 'saved+global memory -> web fallback (configure any AI in Settings)';

  return Response.json({
    model: activeModel,
    llmProvider: settings.llmProvider,
    mode: settings.mode,
    toolCount: getAllToolDescriptors(authCtx.userId).length,
    securityConnectorCount: SECURITY_CONNECTORS.length,
    memoryCount,
    kbDocCount,
    deviceCount,
    voiceProfileCount,
    activeRoeCount,
    unreadNotifications,
    avgLatencyMs: avgRow.avgMs ? Math.round(avgRow.avgMs) : 0,
  });
}
