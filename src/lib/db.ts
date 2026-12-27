import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { AuraSettings } from './types';
import { DEFAULT_SETTINGS } from './types';

export { DEFAULT_SETTINGS };

const { DatabaseSync } = (
  process as unknown as { getBuiltinModule: (id: string) => typeof import('node:sqlite') }
).getBuiltinModule('node:sqlite');

const globalForDb = globalThis as unknown as {
  __auraDb?: DatabaseSyncType;
};

function initSchema(db: DatabaseSyncType): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      title TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT 'default',
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      tool_calls_json TEXT,
      citations_json TEXT,
      latency_ms INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      profile_id TEXT NOT NULL DEFAULT 'default',
      category TEXT NOT NULL,
      content TEXT NOT NULL,
      confidence REAL NOT NULL,
      provenance TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kb_documents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      filename TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      chunk_count INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kb_chunks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      doc_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      chunk_text TEXT NOT NULL,
      terms_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (doc_id) REFERENCES kb_documents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tool_calls (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      session_id TEXT NOT NULL,
      message_id TEXT,
      tool TEXT NOT NULL,
      args_json TEXT NOT NULL,
      result_json TEXT NOT NULL,
      tier INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      type TEXT NOT NULL,
      input TEXT NOT NULL,
      status TEXT NOT NULL,
      stages_json TEXT NOT NULL,
      report_md TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      name TEXT NOT NULL,
      room TEXT NOT NULL,
      capability TEXT NOT NULL,
      state_json TEXT NOT NULL,
      last_seen TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS voice_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      name TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      tone TEXT NOT NULL DEFAULT 'friendly',
      is_primary INTEGER NOT NULL DEFAULT 0,
      consent_declared INTEGER NOT NULL DEFAULT 0,
      consent_text TEXT NOT NULL,
      envelope_json TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      cv REAL NOT NULL,
      cloning_engine TEXT NOT NULL DEFAULT 'cloud default (pitch/rate approx)',
      created_at TEXT NOT NULL,
      embedding TEXT NOT NULL DEFAULT '',
      usage_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS voice_challenges (
      token TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT 'default',
      phrase TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS face_challenges (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      challenge TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS voice_audit_logs (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT 'default',
      token TEXT NOT NULL,
      score REAL NOT NULL,
      band TEXT NOT NULL,
      unlocked INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS roe_scopes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      targets_json TEXT NOT NULL,
      window_start TEXT NOT NULL,
      window_end TEXT NOT NULL,
      authorization_ref TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      action TEXT NOT NULL,
      target TEXT NOT NULL,
      in_scope INTEGER NOT NULL,
      reason TEXT NOT NULL,
      badge TEXT NOT NULL,
      result_summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS live_tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      title TEXT NOT NULL,
      kind TEXT NOT NULL,
      schedule TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      next_run_at TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_runs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      task_id TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      fired_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      kind TEXT NOT NULL,
      source_id TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      user_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value_json TEXT NOT NULL,
      PRIMARY KEY (user_id, key)
    );

    CREATE TABLE IF NOT EXISTS digitalised_docs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      magic_signature TEXT NOT NULL,
      entropy REAL NOT NULL,
      histogram_json TEXT NOT NULL,
      dimensions_json TEXT,
      page_count INTEGER,
      extracted_text TEXT NOT NULL,
      entities_json TEXT NOT NULL,
      badge TEXT NOT NULL,
      engine TEXT NOT NULL,
      indexed_kb_doc_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'free',
      locale TEXT NOT NULL DEFAULT 'en',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      prefix TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS usage_quotas (
      user_id TEXT NOT NULL,
      day_key TEXT NOT NULL,
      chat_count INTEGER NOT NULL DEFAULT 0,
      agent_count INTEGER NOT NULL DEFAULT 0,
      voice_seconds INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, day_key)
    );

    CREATE TABLE IF NOT EXISTS action_receipts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      tool TEXT NOT NULL,
      tier INTEGER NOT NULL,
      args_summary TEXT NOT NULL,
      status TEXT NOT NULL,
      reversible_until TEXT,
      undo_payload_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS beta_invites (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'plus',
      invited_by TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending',
      expires_at TEXT NOT NULL,
      accepted_at TEXT,
      accepted_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      context_json TEXT NOT NULL DEFAULT '{}',
      severity TEXT NOT NULL DEFAULT 'medium',
      url TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scheduler_lock (
      instance_id TEXT PRIMARY KEY,
      acquired_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
  `);

  const now = new Date().toISOString();

  // Seed default sessions
  db.prepare('INSERT OR IGNORE INTO sessions (id, title, created_at) VALUES (?, ?, ?)').run(
    'default',
    'Primary Chat',
    now
  );
  db.prepare('INSERT OR IGNORE INTO sessions (id, title, created_at) VALUES (?, ?, ?)').run(
    'voice',
    'Voice Loop',
    now
  );

  // Seed virtual smart-home devices per Developer Guide 2.3
  const deviceCount = db.prepare('SELECT COUNT(*) as cnt FROM devices').get() as { cnt: number };
  if (deviceCount.cnt === 0) {
    db.prepare(
      'INSERT INTO devices (id, name, room, capability, state_json, last_seen) VALUES (?, ?, ?, ?, ?, ?)'
    ).run('bedroom-fan', 'Bedroom Fan', 'Bedroom', 'fan', JSON.stringify({ power: false, speed: 2 }), now);
    db.prepare(
      'INSERT INTO devices (id, name, room, capability, state_json, last_seen) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      'living-room-lights',
      'Living-Room Lights',
      'Living Room',
      'dim',
      JSON.stringify({ power: true, brightness: 75 }),
      now
    );
    db.prepare(
      'INSERT INTO devices (id, name, room, capability, state_json, last_seen) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      'study-thermostat',
      'Study Thermostat',
      'Study',
      'thermostat',
      JSON.stringify({ power: true, setpointC: 24 }),
      now
    );
  }

  // Seed default settings
  db.prepare('INSERT OR IGNORE INTO settings (key, value_json) VALUES (?, ?)').run(
    'aura_settings',
    JSON.stringify(DEFAULT_SETTINGS)
  );
}

export function getDb(): DatabaseSyncType {
  if (!globalForDb.__auraDb) {
    const dbPath = process.env.AURA_DB_PATH || path.join(process.cwd(), 'data', 'aura.db');
    const dataDir = path.dirname(dbPath);
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(dbPath);
    // Local SQLite files hold settings (including provider keys) and memories;
    // keep them owner-only on multi-user machines (best effort).
    try {
      fs.chmodSync(dbPath, 0o600);
    } catch {
      // ignore filesystems without chmod support
    }
    initSchema(db);
    for (const suffix of ['-wal', '-shm']) {
      try {
        if (fs.existsSync(`${dbPath}${suffix}`)) fs.chmodSync(`${dbPath}${suffix}`, 0o600);
      } catch {
        // ignore
      }
    }
    globalForDb.__auraDb = db;
  }
  return globalForDb.__auraDb;
}

export function getSettings(userId = 'default'): AuraSettings {
  const db = getDb();
  const row = db.prepare('SELECT value_json FROM settings WHERE user_id = ? AND key = ?').get(userId, 'aura_settings') as
    | { value_json: string }
    | undefined;
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(row.value_json) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function updateSettings(userId: string, patch: Partial<AuraSettings>): AuraSettings {
  const db = getDb();
  const current = getSettings(userId);
  const next = { ...current, ...patch };
  db.prepare('INSERT OR REPLACE INTO settings (user_id, key, value_json) VALUES (?, ?, ?)').run(
    userId,
    'aura_settings',
    JSON.stringify(next)
  );
  return next;
}
