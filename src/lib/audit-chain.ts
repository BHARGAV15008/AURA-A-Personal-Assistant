import { createHash, randomUUID } from 'node:crypto';
import { getDb } from './db';
import type { ActionReceipt } from './types';

interface AuditEntry {
  id: string;
  prevHash: string;
  timestamp: string;
  userId: string;
  action: string;
  tool: string;
  tier: number;
  argsHash: string;
  resultHash: string;
  metadata: Record<string, unknown>;
}

/**
 * Generate hash for an audit entry
 */
function hashEntry(entry: Omit<AuditEntry, 'id' | 'prevHash'>): string {
  const content = JSON.stringify(entry, Object.keys(entry).sort());
  return createHash('sha256').update(content).digest('hex');
}

/**
 * Generate hash for tool arguments (for verification)
 */
export function hashArgs(args: Record<string, unknown>): string {
  const normalized = JSON.stringify(args, Object.keys(args).sort());
  return createHash('sha256').update(normalized).digest('hex');
}

/**
 * Generate hash for tool result (for verification)
 */
export function hashResult(result: unknown): string {
  const normalized = JSON.stringify(result, Object.keys(result as object).sort());
  return createHash('sha256').update(normalized).digest('hex');
}

/**
 * Initialize audit chain table
 */
export function initAuditChain(): void {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS audit_chain (
      id TEXT PRIMARY KEY,
      prev_hash TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      user_id TEXT NOT NULL,
      action TEXT NOT NULL,
      tool TEXT NOT NULL,
      tier INTEGER NOT NULL,
      args_hash TEXT NOT NULL,
      result_hash TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      hash TEXT NOT NULL UNIQUE
    );
    
    CREATE INDEX IF NOT EXISTS idx_audit_chain_user ON audit_chain(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_chain_tool ON audit_chain(tool);
    CREATE INDEX IF NOT EXISTS idx_audit_chain_time ON audit_chain(timestamp);
  `);
}

/**
 * Append an entry to the audit chain
 */
export function appendAuditEntry(entry: Omit<AuditEntry, 'id' | 'prevHash' | 'hash' | 'timestamp'>): { id: string; hash: string; prevHash: string } {
  const db = getDb();
  const id = randomUUID();
  const timestamp = new Date().toISOString();

  // Get previous entry's hash
  const prev = db.prepare('SELECT hash FROM audit_chain ORDER BY timestamp DESC LIMIT 1').get() as { hash: string } | undefined;
  const prevHash = prev?.hash || '0'.repeat(64); // Genesis hash

  const fullEntry: Omit<AuditEntry, 'id' | 'hash'> = {
    ...entry,
    prevHash,
    timestamp,
    userId: entry.userId,
    action: entry.action,
    tool: entry.tool,
    tier: entry.tier,
    argsHash: entry.argsHash,
    resultHash: entry.resultHash,
    metadata: entry.metadata,
  };

  const hash = hashEntry(fullEntry);

  db.prepare(`
    INSERT INTO audit_chain (id, prev_hash, timestamp, user_id, action, tool, tier, args_hash, result_hash, metadata_json, hash)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, prevHash, timestamp, entry.userId, entry.action, entry.tool, entry.tier, entry.argsHash, entry.resultHash, JSON.stringify(entry.metadata), hash);

  return { id, hash, prevHash };
}

/**
 * Verify the integrity of the audit chain
 * Returns { valid: true } or { valid: false, brokenAt: entryId, expectedHash: string, actualHash: string }
 */
export function verifyAuditChain(): { valid: boolean; brokenAt?: string; expectedHash?: string; actualHash?: string; checked: number } {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM audit_chain ORDER BY timestamp ASC').all() as Array<{
    id: string;
    prev_hash: string;
    timestamp: string;
    user_id: string;
    action: string;
    tool: string;
    tier: number;
    args_hash: string;
    result_hash: string;
    metadata_json: string;
    hash: string;
  }>;

  let prevHash = '0'.repeat(64);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];

    // Verify chain linkage
    if (row.prev_hash !== prevHash) {
      return {
        valid: false,
        brokenAt: row.id,
        expectedHash: prevHash,
        actualHash: row.prev_hash,
        checked: i,
      };
    }

    // Recompute hash
    const entry: Omit<AuditEntry, 'id' | 'hash'> = {
      prevHash: row.prev_hash,
      timestamp: row.timestamp,
      userId: row.user_id,
      action: row.action,
      tool: row.tool,
      tier: row.tier,
      argsHash: row.args_hash,
      resultHash: row.result_hash,
      metadata: JSON.parse(row.metadata_json),
    };

    const computedHash = hashEntry(entry);
    if (computedHash !== row.hash) {
      return {
        valid: false,
        brokenAt: row.id,
        expectedHash: computedHash,
        actualHash: row.hash,
        checked: i,
      };
    }

    prevHash = row.hash;
  }

  return { valid: true, checked: rows.length };
}

/**
 * Get audit chain entries for a user
 */
export function getUserAuditChain(userId: string, limit = 100): Array<AuditEntry & { hash: string }> {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM audit_chain WHERE user_id = ? ORDER BY timestamp DESC LIMIT ?').all(userId, limit) as Array<{
    id: string;
    prev_hash: string;
    timestamp: string;
    user_id: string;
    action: string;
    tool: string;
    tier: number;
    args_hash: string;
    result_hash: string;
    metadata_json: string;
    hash: string;
  }>;

  return rows.map(r => ({
    id: r.id,
    prevHash: r.prev_hash,
    timestamp: r.timestamp,
    userId: r.user_id,
    action: r.action,
    tool: r.tool,
    tier: r.tier,
    argsHash: r.args_hash,
    resultHash: r.result_hash,
    metadata: JSON.parse(r.metadata_json),
    hash: r.hash,
  }));
}

/**
 * Create audit entry from tool execution
 */
export function createToolAuditEntry(
  userId: string,
  tool: string,
  tier: number,
  args: Record<string, unknown>,
  result: unknown,
  metadata: Record<string, unknown> = {}
): { id: string; hash: string; prevHash: string } {
  return appendAuditEntry({
    userId,
    action: 'tool_execution',
    tool,
    tier,
    argsHash: hashArgs(args),
    resultHash: hashResult(result),
    metadata,
  });
}

/**
 * Get audit statistics
 */
export function getAuditStats(): { totalEntries: number; chainValid: boolean; oldestEntry: string | null; newestEntry: string | null } {
  const db = getDb();
  const count = db.prepare('SELECT COUNT(*) as c FROM audit_chain').get() as { c: number };
  const oldest = db.prepare('SELECT timestamp FROM audit_chain ORDER BY timestamp ASC LIMIT 1').get() as { timestamp: string } | undefined;
  const newest = db.prepare('SELECT timestamp FROM audit_chain ORDER BY timestamp DESC LIMIT 1').get() as { timestamp: string } | undefined;

  const verification = verifyAuditChain();

  return {
    totalEntries: count.c,
    chainValid: verification.valid,
    oldestEntry: oldest?.timestamp || null,
    newestEntry: newest?.timestamp || null,
  };
}

/**
 * Export audit chain for external verification
 */
export function exportAuditChain(): Array<AuditEntry & { hash: string }> {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM audit_chain ORDER BY timestamp ASC').all() as Array<{
    id: string;
    prev_hash: string;
    timestamp: string;
    user_id: string;
    action: string;
    tool: string;
    tier: number;
    args_hash: string;
    result_hash: string;
    metadata_json: string;
    hash: string;
  }>;

  return rows.map(r => ({
    id: r.id,
    prevHash: r.prev_hash,
    timestamp: r.timestamp,
    userId: r.user_id,
    action: r.action,
    tool: r.tool,
    tier: r.tier,
    argsHash: r.args_hash,
    resultHash: r.result_hash,
    metadata: JSON.parse(r.metadata_json),
    hash: r.hash,
  }));
}