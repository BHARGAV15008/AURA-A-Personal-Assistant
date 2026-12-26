#!/usr/bin/env npx tsx
/**
 * Migration: Add user_id to all tables for multi-user support
 * Run: npx tsx scripts/migrate-add-user-id.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dbPath = process.env.AURA_DB_PATH || path.join(process.cwd(), 'data', 'aura.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);

console.log('🔄 Running migration: Add user_id columns...');

try {
  // 1. Add user_id to memories
  db.exec(`
    ALTER TABLE memories ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_memories_user_id ON memories(user_id);
  `);
  console.log('✅ memories: added user_id');

  // 2. Add user_id to kb_documents
  db.exec(`
    ALTER TABLE kb_documents ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_kb_documents_user_id ON kb_documents(user_id);
  `);
  console.log('✅ kb_documents: added user_id');

  // 3. Add user_id to kb_chunks (via doc_id join, but add for direct queries)
  db.exec(`
    ALTER TABLE kb_chunks ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_kb_chunks_user_id ON kb_chunks(user_id);
  `);
  console.log('✅ kb_chunks: added user_id');

  // 4. Add user_id to voice_profiles
  db.exec(`
    ALTER TABLE voice_profiles ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_voice_profiles_user_id ON voice_profiles(user_id);
  `);
  console.log('✅ voice_profiles: added user_id');

  // 5. Add user_id to voice_challenges
  db.exec(`
    ALTER TABLE voice_challenges ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_voice_challenges_user_id ON voice_challenges(user_id);
  `);
  console.log('✅ voice_challenges: added user_id');

  // 6. Add user_id to voice_audit_logs
  db.exec(`
    ALTER TABLE voice_audit_logs ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_voice_audit_logs_user_id ON voice_audit_logs(user_id);
  `);
  console.log('✅ voice_audit_logs: added user_id');

  // 7. Add user_id to roe_scopes
  db.exec(`
    ALTER TABLE roe_scopes ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_roe_scopes_user_id ON roe_scopes(user_id);
  `);
  console.log('✅ roe_scopes: added user_id');

  // 8. Add user_id to security_audit_logs
  db.exec(`
    ALTER TABLE security_audit_logs ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_security_audit_logs_user_id ON security_audit_logs(user_id);
  `);
  console.log('✅ security_audit_logs: added user_id');

  // 9. Add user_id to live_tasks
  db.exec(`
    ALTER TABLE live_tasks ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_live_tasks_user_id ON live_tasks(user_id);
  `);
  console.log('✅ live_tasks: added user_id');

  // 10. Add user_id to task_runs
  db.exec(`
    ALTER TABLE task_runs ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_task_runs_user_id ON task_runs(user_id);
  `);
  console.log('✅ task_runs: added user_id');

  // 11. Add user_id to devices
  db.exec(`
    ALTER TABLE devices ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_devices_user_id ON devices(user_id);
  `);
  console.log('✅ devices: added user_id');

  // 12. Add user_id to tool_calls
  db.exec(`
    ALTER TABLE tool_calls ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_tool_calls_user_id ON tool_calls(user_id);
  `);
  console.log('✅ tool_calls: added user_id');

  // 13. Add user_id to agent_jobs
  db.exec(`
    ALTER TABLE agent_jobs ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_agent_jobs_user_id ON agent_jobs(user_id);
  `);
  console.log('✅ agent_jobs: added user_id');

  // 14. Add user_id to notifications
  db.exec(`
    ALTER TABLE notifications ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
  `);
  console.log('✅ notifications: added user_id');

  // 15. Add user_id to sessions
  db.exec(`
    ALTER TABLE sessions ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  `);
  console.log('✅ sessions: added user_id');

  // 16. Add user_id to messages
  db.exec(`
    ALTER TABLE messages ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_messages_user_id ON messages(user_id);
  `);
  console.log('✅ messages: added user_id');

  // 17. Add user_id to digitalised_docs
  db.exec(`
    ALTER TABLE digitalised_docs ADD COLUMN user_id TEXT NOT NULL DEFAULT 'default';
    CREATE INDEX IF NOT EXISTS idx_digitalised_docs_user_id ON digitalised_docs(user_id);
  `);
  console.log('✅ digitalised_docs: added user_id');

  // 18. Update settings table to be per-user (replace single row with user-scoped)
  // First, rename existing settings to settings_global for backup
  db.exec(`
    ALTER TABLE settings RENAME TO settings_global;
  `);

  // Create new per-user settings table
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      user_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value_json TEXT NOT NULL,
      PRIMARY KEY (user_id, key)
    );
  `);
  console.log('✅ settings: migrated to per-user table');

  // Migrate existing global settings to a default user
  const defaultSettings = db.prepare('SELECT value_json FROM settings_global WHERE key = ?').get('aura_settings');
  if (defaultSettings) {
    db.prepare('INSERT INTO settings (user_id, key, value_json) VALUES (?, ?, ?)').run('default', 'aura_settings', defaultSettings.value_json);
    console.log('✅ Migrated default settings to user "default"');
  }

  // 19. Verify foreign key indexes on users table
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_api_tokens_user_id ON api_tokens(user_id);
    CREATE INDEX IF NOT EXISTS idx_usage_quotas_user_id ON usage_quotas(user_id);
    CREATE INDEX IF NOT EXISTS idx_action_receipts_user_id ON action_receipts(user_id);
  `);
  console.log('✅ Existing user tables: indexes verified');

  console.log('\n🎉 Migration complete! All tables now have user_id columns.');
  console.log('📝 Note: Existing data assigned to user_id="default". Update via app after auth is live.');

} catch (err) {
  console.error('❌ Migration failed:', err);
  process.exit(1);
} finally {
  db.close();
}