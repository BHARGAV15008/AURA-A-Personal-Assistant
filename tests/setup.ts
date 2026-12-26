import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

if (!process.env.AURA_DB_PATH) {
  const dbPath = path.join(os.tmpdir(), `aura-vitest-${process.pid}.db`);
  process.env.AURA_DB_PATH = dbPath;
  process.on('exit', () => {
    try { fs.rmSync(dbPath, { force: true }); } catch {}
    try { fs.rmSync(`${dbPath}-wal`, { force: true }); } catch {}
    try { fs.rmSync(`${dbPath}-shm`, { force: true }); } catch {}
  });
}
