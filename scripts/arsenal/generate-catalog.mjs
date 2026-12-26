#!/usr/bin/env node
/**
 * Regenerates src/lib/arsenal-data.ts from the Python arsenal packs
 * (scripts/arsenal/bridge.py list). Run after editing the packs:
 *
 *   node scripts/arsenal/generate-catalog.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const python = process.env.AURA_PYTHON_BIN || 'python3';
const raw = execFileSync(python, [path.join(here, 'bridge.py'), 'list'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 8 * 1024 * 1024,
});
const parsed = JSON.parse(raw);
if (!parsed.ok || !Array.isArray(parsed.tools)) {
  throw new Error('Arsenal bridge did not return a tool list.');
}
const tools = parsed.tools.map((t) => ({
  name: String(t.name),
  description: String(t.description),
  category: t.category === 'aiml' ? 'aiml' : 'cyber',
  group: String(t.group || ''),
  parameters: t.parameters || { type: 'object', properties: {} },
}));
const out = path.join(root, 'src', 'lib', 'arsenal-data.ts');
const header = `/**
 * AUTO-GENERATED — do not edit by hand.
 * Source: scripts/arsenal/cyber_arsenal_pack.py (${tools.filter((t) => t.category === 'cyber').length} tools)
 *       + scripts/arsenal/aiml_arsenal_pack.py (${tools.filter((t) => t.category === 'aiml').length} tools)
 * Regenerate: node scripts/arsenal/generate-catalog.mjs
 */

export interface ArsenalToolMeta {
  name: string;
  description: string;
  category: 'cyber' | 'aiml';
  group: string;
  parameters: Record<string, unknown>;
}

export const ARSENAL_TOOLS: ArsenalToolMeta[] = ${JSON.stringify(tools, null, 2)};

export const ARSENAL_TOOL_COUNT = ARSENAL_TOOLS.length;
`;
fs.writeFileSync(out, `${header}\n`, 'utf8');
console.log(`Wrote ${out} (${tools.length} tools)`);
