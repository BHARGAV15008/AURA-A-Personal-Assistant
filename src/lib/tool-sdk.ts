import crypto from 'node:crypto';
import { getDb } from './db';
import type { PermissionTier } from './types';

export interface CommunityToolPackage {
  name: string;
  category: string;
  description: string;
  tier: PermissionTier;
  costEstimate: string;
  parameters: Record<string, unknown>;
  webhookUrl?: string;
}

export function validateToolPackage(pkg: Partial<CommunityToolPackage>): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!pkg.name || !/^[a-z][a-z0-9_]{2,40}$/.test(pkg.name)) {
    errors.push('Tool name must be lowercase snake_case (3-41 chars).');
  }
  if (!pkg.category || !/^[a-z]+\.[a-z0-9_.-]+$/.test(pkg.category)) {
    errors.push('Category must be namespaced (e.g. dev.repo.tests).');
  }
  if (!pkg.description || pkg.description.trim().length < 10) {
    errors.push('Description must be at least 10 characters.');
  }
  if (pkg.tier === undefined || ![0, 1, 2].includes(pkg.tier)) {
    errors.push('Permission tier must be 0, 1, or 2.');
  }
  if (!pkg.parameters || pkg.parameters.type !== 'object') {
    errors.push('parameters must be a JSON Schema object.');
  }
  return { ok: errors.length === 0, errors };
}

function ensureSdkTable() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_tools (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      tier INTEGER NOT NULL,
      cost_estimate TEXT NOT NULL,
      parameters_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

export function registerCommunityTool(pkg: CommunityToolPackage): { id: string; pkg: CommunityToolPackage } {
  const check = validateToolPackage(pkg);
  if (!check.ok) {
    throw new Error(`SDK_VALIDATION_FAILED: ${check.errors.join('; ')}`);
  }
  ensureSdkTable();
  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(
    'INSERT OR REPLACE INTO community_tools (id, name, category, description, tier, cost_estimate, parameters_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    id,
    pkg.name,
    pkg.category,
    pkg.description.trim(),
    pkg.tier,
    pkg.costEstimate || '$0',
    JSON.stringify(pkg.parameters),
    new Date().toISOString()
  );
  return { id, pkg };
}

export function listCommunityTools(): CommunityToolPackage[] {
  ensureSdkTable();
  const db = getDb();
  const rows = db.prepare('SELECT * FROM community_tools ORDER BY created_at DESC').all() as Array<{
    name: string;
    category: string;
    description: string;
    tier: PermissionTier;
    cost_estimate: string;
    parameters_json: string;
  }>;
  return rows.map((r) => ({
    name: r.name,
    category: r.category,
    description: r.description,
    tier: r.tier,
    costEstimate: r.cost_estimate,
    parameters: JSON.parse(r.parameters_json),
  }));
}
