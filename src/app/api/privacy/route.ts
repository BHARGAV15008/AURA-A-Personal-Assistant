import crypto from 'node:crypto';
import { resolveUserFromRequest } from '@/lib/auth';
import { getDb, getSettings } from '@/lib/db';
import { sanitizeSettingsForClient } from '@/lib/settings-public';
import { listDigitalisedDocs } from '@/lib/digitalisation';
import { listMemories } from '@/lib/memory-extract';
import { listActionReceipts } from '@/lib/policy';
import { listKbDocuments } from '@/lib/rag';
import { listVoiceProfiles } from '@/lib/voiceprint';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const ctx = resolveUserFromRequest(req);
  const profileId = getSettings(ctx.userId).activeVoiceProfileId || 'default';

  const payload = {
    exportedAt: new Date().toISOString(),
    residencyRegion: process.env.AURA_REGION || 'ap-south-1',
    user: ctx.user ?? { id: 'default', displayName: 'Local Prototype User', tier: ctx.tier },
    settings: sanitizeSettingsForClient(getSettings(ctx.userId)),
    memories: listMemories(profileId),
    kbDocuments: listKbDocuments(),
    digitalisedDocs: listDigitalisedDocs().map((d) => ({
      id: d.id,
      filename: d.filename,
      sha256: d.sha256,
      entities: d.entities,
      createdAt: d.createdAt,
    })),
    voiceProfiles: listVoiceProfiles().map((v) => ({
      id: v.id,
      name: v.name,
      language: v.language,
      tone: v.tone,
      consentDeclared: v.consentDeclared,
      createdAt: v.createdAt,
    })),
    actionReceipts: listActionReceipts(ctx.userId),
  };

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="aura-dpdp-export.json"',
    },
  });
}

export async function DELETE(req: Request) {
  const ctx = resolveUserFromRequest(req);
  const db = getDb();
  const profileId = getSettings(ctx.userId).activeVoiceProfileId || 'default';

  db.prepare('DELETE FROM memories WHERE profile_id = ? AND user_id = ?').run(profileId, ctx.userId);
  db.prepare('DELETE FROM action_receipts WHERE user_id = ?').run(ctx.userId);
  db.prepare('DELETE FROM usage_quotas WHERE user_id = ?').run(ctx.userId);

  if (ctx.authenticated && ctx.user) {
    db.prepare('DELETE FROM users WHERE id = ?').run(ctx.user.id);
  }

  // Record minimal immutable deletion receipt
  db.prepare(
    'INSERT INTO security_audit_logs (id, action, target, in_scope, reason, badge, result_summary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    crypto.randomUUID(),
    'privacy:dpdp_purge',
    ctx.userId,
    1,
    'User-initiated one-tap DPDP/GDPR data deletion',
    'REAL',
    'Purged user memories, receipts, quotas, and account record',
    new Date().toISOString()
  );

  return new Response(JSON.stringify({ ok: true, purgedUserId: ctx.userId }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': 'aura_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
    },
  });
}
