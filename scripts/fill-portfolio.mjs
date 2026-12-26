#!/usr/bin/env node
/**
 * Replace personal + link placeholders across the portfolio kit.
 *
 * Usage:
 *   node scripts/fill-portfolio.mjs \
 *     --name "Ada Lovelace" \
 *     --email "ada@example.com" \
 *     --phone "+91 90000 00000" \
 *     --location "Pune, India" \
 *     --github "https://github.com/ada" \
 *     --linkedin "https://linkedin.com/in/ada" \
 *     --portfolio "https://ada.dev" \
 *     --demo "https://youtu.be/xxxx" \
 *     --repo "https://github.com/ada/aura"
 *
 * Only flags you pass are replaced; omitted flags are left as placeholders.
 * Edits portfolio/**\/*.md and portfolio/index.html (does not touch images).
 * A backup is written to portfolio/.fill-backup-<timestamp>/ first.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORTFOLIO = path.join(ROOT, 'portfolio');

const MAP = {
  name: ['[Your Name]'],
  email: ['[email]'],
  phone: ['[phone]'],
  location: ['[City, Country]'],
  github: ['[GitHub URL]'],
  linkedin: ['[LinkedIn URL]'],
  portfolio: ['[Portfolio URL]'],
  demo: ['[Demo Video URL]'],
  repo: ['[Repo URL]'],
};

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const val = argv[i + 1];
    if (val === undefined || val.startsWith('--')) {
      console.error(`Missing value for --${key}`);
      process.exit(1);
    }
    out[key] = val;
    i++;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const replacements = [];
for (const [key, tokens] of Object.entries(MAP)) {
  if (!args[key]) continue;
  for (const token of tokens) replacements.push([token, args[key]]);
}
if (replacements.length === 0) {
  console.error('No known flags provided. Supported: ' + Object.keys(MAP).map((k) => '--' + k).join(' '));
  process.exit(1);
}

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (/\.(md|html)$/i.test(entry.name)) files.push(full);
  }
  return files;
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupDir = path.join(PORTFOLIO, `.fill-backup-${stamp}`);
fs.mkdirSync(backupDir, { recursive: true });

const files = walk(PORTFOLIO);
let changedFiles = 0;
let totalReplacements = 0;
for (const file of files) {
  // The README documents the placeholder table itself; don't rewrite it.
  if (path.resolve(file) === path.join(PORTFOLIO, 'README.md')) continue;
  const original = fs.readFileSync(file, 'utf8');
  let next = original;
  let count = 0;
  for (const [token, value] of replacements) {
    const parts = next.split(token);
    if (parts.length > 1) {
      count += parts.length - 1;
      next = parts.join(value);
    }
    // Markdown often wraps placeholders in backticks: `[Your Name]`
    // (replacing the token inside backticks works automatically).
  }
  if (count > 0) {
    const rel = path.relative(ROOT, file);
    const backup = path.join(backupDir, rel);
    fs.mkdirSync(path.dirname(backup), { recursive: true });
    fs.writeFileSync(backup, original, 'utf8');
    fs.writeFileSync(file, next, 'utf8');
    changedFiles++;
    totalReplacements += count;
    console.log(`updated ${rel} (${count})`);
  }
}

console.log(`\nReplaced ${totalReplacements} placeholder(s) in ${changedFiles} file(s).`);
console.log(`Backup of originals: ${path.relative(ROOT, backupDir)}`);

// Report remaining placeholders that usually need manual attention.
const leftovers = new Map();
for (const file of walk(PORTFOLIO)) {
  if (path.resolve(file) === path.join(PORTFOLIO, 'README.md')) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/\[(?:Your Name|email|phone|City, Country|GitHub URL|LinkedIn URL|Portfolio URL|Demo Video URL|Repo URL)\]/g)) {
    leftovers.set(m[0], (leftovers.get(m[0]) || 0) + 1);
  }
}
if (leftovers.size) {
  console.log('\nRemaining identity placeholders: ' + [...leftovers.entries()].map(([k, v]) => `${k}×${v}`).join(', '));
  console.log('Run again with the missing flags. (Images are not modified; regenerate mockups after filling if you want your name baked in.)');
} else {
  console.log('No identity placeholders left. Still review price/date/client placeholders like [$500], [Start Month Year], [Company], [Role].');
}
