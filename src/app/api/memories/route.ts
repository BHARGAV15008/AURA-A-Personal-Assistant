import { resolveUserFromRequest } from '@/lib/auth';
import { getDb, getSettings } from '@/lib/db';
import { deleteMemory, listMemories, saveMemoryNode } from '@/lib/memory-extract';
import type { MemoryNode } from '@/lib/types';

export const runtime = 'nodejs';

function getAuthCtx(req: Request) {
  return resolveUserFromRequest(req);
}

function getProfileId(req: Request, explicitProfileId?: string, scope?: 'saved' | 'global'): string {
  if (scope === 'global') return 'global';
  if (explicitProfileId) return explicitProfileId;
  const authCtx = getAuthCtx(req);
  return getSettings(authCtx.userId).activeVoiceProfileId || 'default';
}

export async function GET(req: Request) {
  const authCtx = getAuthCtx(req);
  const { searchParams } = new URL(req.url);
  const profileId = getProfileId(req, searchParams.get('profileId') || undefined);
  const includeGlobal = searchParams.get('includeGlobal') !== 'false';
  return Response.json({ profileId, memories: listMemories(profileId, includeGlobal) });
}

export async function POST(req: Request) {
  const authCtx = getAuthCtx(req);
  const body = (await req.json().catch(() => ({}))) as {
    content?: string;
    category?: MemoryNode['category'];
    provenance?: string;
    confidence?: number;
    profileId?: string;
    scope?: 'saved' | 'global';
  };

  const content = String(body.content ?? '').trim();
  const category = body.category || 'fact';
  const profileId = getProfileId(req, body.profileId, body.scope);
  const node = saveMemoryNode(content, category, body.provenance || 'manual:ui', body.confidence ?? 0.95, profileId);

  if (!node) {
    return Response.json(
      { error: 'Rejected by memory write policy (empty or blocked credential/health/payment content).' },
      { status: 400 }
    );
  }
  return Response.json({ memory: node }, { status: 201 });
}

export async function DELETE(req: Request) {
  const authCtx = getAuthCtx(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  const all = searchParams.get('all') === 'true';

  if (all) {
    const profileId = getProfileId(req, searchParams.get('profileId') || undefined);
    const db = getDb();
    const res = db.prepare('DELETE FROM memories WHERE profile_id = ? AND user_id = ?').run(profileId, authCtx.userId);
    return Response.json({ ok: true, deletedCount: res.changes });
  }

  if (!id) {
    return Response.json({ error: 'Memory id is required.' }, { status: 400 });
  }
  const ok = deleteMemory(id);
  if (!ok) {
    return Response.json({ error: 'Memory node not found.' }, { status: 404 });
  }
  return Response.json({ ok: true });
}
