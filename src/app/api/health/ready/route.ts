import { getDb } from '@/lib/db';
import { getPromptCacheStats } from '@/lib/prompt-cache';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const db = getDb();
    const row = db.prepare('SELECT 1 as ok').get() as { ok?: number } | undefined;
    const journalRow = db.prepare('PRAGMA journal_mode').get() as { journal_mode?: string } | undefined;
    if (row?.ok !== 1) {
      return Response.json({ status: 'degraded', db: 'error' }, { status: 503 });
    }
    return Response.json({
      status: 'ready',
      service: 'aura-assistant',
      db: 'ok',
      journalMode: journalRow?.journal_mode ?? 'unknown',
      promptCache: getPromptCacheStats(),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return Response.json(
      { status: 'degraded', db: 'error', error: err instanceof Error ? err.message : 'db_error' },
      { status: 503 }
    );
  }
}
