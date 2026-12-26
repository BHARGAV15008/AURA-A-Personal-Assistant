import { access, cp, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const standalone = path.join(root, '.next/standalone');
const serverEntry = path.join(standalone, 'server.js');

try {
  await access(serverEntry);
} catch {
  console.error(
    '[desktop] .next/standalone/server.js not found. Run `npm run build` first (next.config.ts uses output: "standalone").'
  );
  process.exit(1);
}

const staticDir = path.join(root, '.next/static');
try {
  await stat(staticDir);
  await cp(staticDir, path.join(standalone, '.next/static'), { recursive: true });
} catch {
  console.warn('[desktop] .next/static missing; skipping static asset copy.');
}

// Server-side assets: MediaPipe WASM/models and icons.
await cp(path.join(root, 'public'), path.join(standalone, 'public'), { recursive: true });

// Standalone output may copy .env* files and the local SQLite database from the
// build root. Never ship local provider keys or user data inside the desktop
// bundle; the packaged app reads its env from the host process and stores its
// database in Electron's userData directory.
for (const entry of await readdir(standalone)) {
  if (entry === '.env' || entry.startsWith('.env.')) {
    await rm(path.join(standalone, entry), { force: true });
  }
}
await rm(path.join(standalone, 'data'), { recursive: true, force: true });

console.log('[desktop] prepared .next/standalone (server.js + static + public) for Electron packaging');
