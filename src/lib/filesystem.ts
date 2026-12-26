import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { promisify } from 'node:util';

const readdir = promisify(fs.readdir);
const stat = promisify(fs.stat);
const readFile = promisify(fs.readFile);
const mkdir = promisify(fs.mkdir);
const rm = promisify(fs.rm);
const access = promisify(fs.access);

/**
 * Safety configuration for local file system access.
 * Single-user, local-first: only the user's own directories are accessible.
 */
const ALLOWED_ROOTS: string[] = [];
function buildAllowedRoots(): string[] {
  const roots = new Set<string>();
  const home = os.homedir();
  const cwd = process.cwd();
  roots.add(home);
  roots.add(cwd);
  // Common writable user locations
  for (const r of ['/tmp', '/var/tmp', '/mnt', '/media']) {
    try { fs.accessSync(r); roots.add(r); } catch { /* ignore */ }
  }
  return [...roots];
}
const ALLOWED = buildAllowedRoots();

function getDynamicAllowed(): string[] {
  const roots = new Set<string>(ALLOWED);
  // Always include the current working directory (Next.js may set a different cwd at load time)
  try { roots.add(path.normalize(process.cwd())); } catch { /* ignore */ }
  return [...roots];
}

/**
 * Check if an absolute path is under an allowed root and not under a blocked prefix.
 */
function isPathAllowed(absPath: string): boolean {
  const normalized = path.normalize(absPath);
  const underAllowed = getDynamicAllowed().some((root) => {
    const r = path.normalize(root);
    return normalized === r || normalized.startsWith(r + path.sep);
  });
  if (!underAllowed) return false;
  const underBlocked = BLOCKED_PREFIXES.some((bp) => {
    const b = path.normalize(bp);
    return normalized === b || normalized.startsWith(b + path.sep);
  });
  return !underBlocked;
}

const BLOCKED_PREFIXES: string[] = [
  '/etc', '/root', '/proc', '/sys', '/boot', '/var', '/usr', '/bin', '/sbin',
  '/lib', '/lib64', '/dev',
];

const MAX_DEPTH = 5;
const MAX_ENTRIES = 500;

export interface FsEntry {
  name: string;
  relPath: string;
  absPath: string;
  type: 'file' | 'directory' | 'symlink';
  size: number;
  modified: string;
  created: string;
  readable: boolean;
  writable: boolean;
  executable: boolean;
  extension: string | null;
  depth: number;
  children?: FsEntry[];
  childCount: number;
  scanned: boolean;
}

export interface FsScanResult {
  ok: boolean;
  root: string;
  absPath: string;
  depth: number;
  entries: FsEntry[];
  truncated: boolean;
  scannedAt: string;
  message?: string;
  error?: string;
}

export interface FsReadResult {
  ok: boolean;
  absPath: string;
  content: string;
  size: number;
  mime: string | null;
  message?: string;
  error?: string;
}

export interface FsActionResult {
  ok: boolean;
  absPath: string;
  message: string;
  data?: Record<string, unknown>;
  error?: string;
}

function resolveSafe(relOrAbs: string): string {
  const p = path.isAbsolute(relOrAbs) ? relOrAbs : path.resolve(process.cwd(), relOrAbs);
  return path.normalize(p);
}

function statEntry(absPath: string, relPath: string, depth: number): FsEntry | null {
  try {
    const st = fs.statSync(absPath, { throwIfNoEntry: false });
    if (!st) return null;
    const isSymlink = st.isSymbolicLink();
    const type = st.isDirectory() ? 'directory' : st.isFile() ? 'file' : 'symlink';
    const ext = type === 'file' ? path.extname(absPath).toLowerCase() || null : null;
    return {
      name: path.basename(absPath),
      relPath,
      absPath,
      type,
      size: st.size,
      modified: st.mtime.toISOString(),
      created: st.birthtime?.toISOString() || st.mtime.toISOString(),
      readable: Boolean(st.mode & 0o444),
      writable: Boolean(st.mode & 0o222),
      executable: Boolean(st.mode & 0o111),
      extension: ext,
      depth,
      childCount: 0,
      scanned: false,
    };
  } catch {
    return null;
  }
}

async function scanDirectoryRecursive(
  absPath: string,
  relPath: string,
  depth: number,
  maxDepth: number,
  entries: FsEntry[],
  truncatedRef: { value: boolean },
): Promise<void> {
  if (depth > maxDepth || entries.length >= MAX_ENTRIES) {
    if (entries.length >= MAX_ENTRIES) truncatedRef.value = true;
    return;
  }
  let dirEntries: fs.Dirent[];
  try {
    dirEntries = await readdir(absPath, { withFileTypes: true });
  } catch {
    return;
  }
  // Sort: directories first, then files, alphabetical
  dirEntries.sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1;
    if (!a.isDirectory() && b.isDirectory()) return 1;
    return a.name.localeCompare(b.name);
  });
  for (const entry of dirEntries) {
    if (entries.length >= MAX_ENTRIES) { truncatedRef.value = true; return; }
    const abs = path.join(absPath, entry.name);
    if (!isPathAllowed(abs)) continue;
    const rel = relPath ? `${relPath}/${entry.name}` : entry.name;
    const s = statEntry(abs, rel, depth);
    if (!s) continue;
    if (s.type === 'directory' && depth < maxDepth) {
      s.scanned = false;
      s.children = [];
      await scanDirectoryRecursive(abs, rel, depth + 1, maxDepth, entries, truncatedRef);
      // collect children count from what was added
      const added = entries.filter((e) => e.relPath.startsWith(rel + '/') && e.depth === depth + 1);
      s.childCount = added.length;
      s.scanned = true;
    }
    entries.push(s);
  }
}

export async function scanDirectory(
  target: string,
  opts: { depth?: number; root?: string } = {},
): Promise<FsScanResult> {
  const maxDepth = Math.min(Math.max(opts.depth ?? 2, 1), MAX_DEPTH);
  const root = opts.root || process.cwd();
  const absPath = resolveSafe(target);
  if (!isPathAllowed(absPath)) {
    return {
      ok: false,
      root,
      absPath,
      depth: maxDepth,
      entries: [],
      truncated: false,
      scannedAt: new Date().toISOString(),
      error: `Access denied: "${target}" is outside allowed directories (home, workspace, /tmp).`,
    };
  }
  let st: fs.Stats;
  try {
    st = await stat(absPath);
  } catch (err) {
    return {
      ok: false,
      root,
      absPath,
      depth: maxDepth,
      entries: [],
      truncated: false,
      scannedAt: new Date().toISOString(),
      error: `Path not found: "${target}"`,
    };
  }
  if (!st.isDirectory()) {
    return {
      ok: false,
      root,
      absPath,
      depth: maxDepth,
      entries: [],
      truncated: false,
      scannedAt: new Date().toISOString(),
      error: `"${target}" is not a directory.`,
    };
  }
  const entries: FsEntry[] = [];
  const truncatedRef = { value: false };
  const self = statEntry(absPath, '.', 0);
  if (self) entries.push(self);
  await scanDirectoryRecursive(absPath, '.', 1, maxDepth, entries, truncatedRef);
  return {
    ok: true,
    root,
    absPath,
    depth: maxDepth,
    entries,
    truncated: truncatedRef.value,
    scannedAt: new Date().toISOString(),
  };
}

export async function readFileSafe(target: string): Promise<FsReadResult> {
  const absPath = resolveSafe(target);
  if (!isPathAllowed(absPath)) {
    return { ok: false, absPath, content: '', size: 0, mime: null, error: 'Access denied.' };
  }
  let st: fs.Stats;
  try {
    st = await stat(absPath);
  } catch {
    return { ok: false, absPath, content: '', size: 0, mime: null, error: 'File not found.' };
  }
  if (!st.isFile()) {
    return { ok: false, absPath, content: '', size: 0, mime: null, error: 'Not a file.' };
  }
  const maxBytes = 2 * 1024 * 1024; // 2 MB read cap
  if (st.size > maxBytes) {
    return { ok: false, absPath, content: '', size: st.size, mime: null, error: `File too large (${Math.round(st.size / 1024 / 1024)} MB). Max 2 MB.` };
  }
  let content = '';
  try {
    const buf = await readFile(absPath);
    const isText = /^\.(txt|md|ts|tsx|js|jsx|json|html|css|py|sh|yaml|yml|toml|ini|cfg|log|gitignore)$/i.test(path.extname(absPath));
    content = isText ? buf.toString('utf8') : `[Binary file: ${st.size} bytes]`;
  } catch (err) {
    return { ok: false, absPath, content: '', size: st.size, mime: null, error: 'Read failed.' };
  }
  const mime = (() => {
    const ext = path.extname(absPath).toLowerCase();
    const map: Record<string, string> = {
      '.txt': 'text/plain', '.md': 'text/markdown', '.ts': 'text/typescript',
      '.tsx': 'text/typescript', '.js': 'text/javascript', '.jsx': 'text/javascript',
      '.json': 'application/json', '.html': 'text/html', '.css': 'text/css',
      '.py': 'text/x-python', '.sh': 'application/x-sh',
    };
    return map[ext] || null;
  })();
  return { ok: true, absPath, content, size: st.size, mime };
}

export async function createFolder(target: string): Promise<FsActionResult> {
  const absPath = resolveSafe(target);
  if (!isPathAllowed(absPath)) {
    return { ok: false, absPath, message: 'Access denied.', error: 'Access denied.' };
  }
  try {
    await mkdir(absPath, { recursive: true });
    return { ok: true, absPath, message: `Created folder "${path.basename(absPath)}".` };
  } catch (err) {
    return { ok: false, absPath, message: 'Failed to create folder.', error: err instanceof Error ? err.message : 'unknown' };
  }
}

export async function deleteItem(target: string, confirm: boolean): Promise<FsActionResult> {
  const absPath = resolveSafe(target);
  if (!isPathAllowed(absPath)) {
    return { ok: false, absPath, message: 'Access denied.', error: 'Access denied.' };
  }
  if (!confirm) {
    return { ok: false, absPath, message: 'Confirmation required.', error: 'confirmation_required' };
  }
  try {
    await rm(absPath, { recursive: true, force: true });
    return { ok: true, absPath, message: `Deleted "${path.basename(absPath)}".` };
  } catch (err) {
    return { ok: false, absPath, message: 'Failed to delete.', error: err instanceof Error ? err.message : 'unknown' };
  }
}

export async function listRoots(): Promise<{ ok: boolean; roots: string[]; cwd: string; home: string; error?: string }> {
  try {
    return { ok: true, roots: ALLOWED, cwd: process.cwd(), home: os.homedir() };
  } catch (err) {
    return { ok: false, roots: [], cwd: process.cwd(), home: os.homedir(), error: 'Failed to list roots.' };
  }
}

export function describePathSafety(absPath: string): { allowed: boolean; reason?: string } {
  const normalized = path.normalize(absPath);
  const underAllowed = ALLOWED.some((r) => {
    const root = path.normalize(r);
    return normalized === root || normalized.startsWith(root + path.sep);
  });
  if (!underAllowed) return { allowed: false, reason: 'Outside allowed directories.' };
  const underBlocked = BLOCKED_PREFIXES.some((bp) => {
    const b = path.normalize(bp);
    return normalized === b || normalized.startsWith(b + path.sep);
  });
  if (underBlocked) return { allowed: false, reason: 'System directory blocked.' };
  return { allowed: true };
}
