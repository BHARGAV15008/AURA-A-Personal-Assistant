import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createFolder,
  deleteItem,
  describePathSafety,
  listRoots,
  readFileSafe,
  scanDirectory,
} from '../src/lib/filesystem';

let root = '';

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-fs-test-'));
  fs.mkdirSync(path.join(root, 'sub', 'nested'), { recursive: true });
  fs.writeFileSync(path.join(root, 'zeta.txt'), 'zeta content', 'utf8');
  fs.writeFileSync(path.join(root, 'alpha.md'), '# Alpha\n\nHello', 'utf8');
  fs.writeFileSync(path.join(root, 'sub', 'data.json'), '{"ok":true}', 'utf8');
  fs.writeFileSync(path.join(root, 'sub', 'nested', 'deep.txt'), 'deep', 'utf8');
  fs.writeFileSync(path.join(root, 'image.bin'), Buffer.from([0x00, 0x01, 0x02, 0x03, 0xff]));
});

afterAll(() => {
  try {
    fs.rmSync(root, { recursive: true, force: true });
  } catch {
    // ignore
  }
});

describe('Filesystem safety layer', () => {
  it('scans directories with deterministic ordering, depth limits and child counts', async () => {
    const scan = await scanDirectory(root, { depth: 2 });
    expect(scan.ok).toBe(true);
    expect(scan.truncated).toBe(false);
    expect(scan.entries[0].relPath).toBe('.');
    expect(scan.entries[0].type).toBe('directory');

    const top = scan.entries.filter((e) => e.depth === 1);
    // Directories first, then files alphabetically.
    expect(top.map((e) => e.name)).toEqual(['sub', 'alpha.md', 'image.bin', 'zeta.txt']);
    const sub = top.find((e) => e.name === 'sub');
    expect(sub?.type).toBe('directory');
    expect(sub?.scanned).toBe(true);
    // depth=2 includes direct children of sub but not nested children.
    expect(scan.entries.some((e) => e.relPath === './sub/data.json')).toBe(true);
    expect(scan.entries.some((e) => e.relPath === './sub/nested/deep.txt')).toBe(false);

    const shallow = await scanDirectory(root, { depth: 1 });
    expect(shallow.depth).toBe(1);
    expect(shallow.entries.some((e) => e.relPath.startsWith('./sub/'))).toBe(false);

    // Depth is clamped to the supported range.
    const clamped = await scanDirectory(root, { depth: 0 });
    expect(clamped.depth).toBe(1);
  });

  it('reads text and binary files safely with size and path checks', async () => {
    const md = await readFileSafe(path.join(root, 'alpha.md'));
    expect(md.ok).toBe(true);
    expect(md.content).toBe('# Alpha\n\nHello');
    expect(md.mime).toBe('text/markdown');

    const json = await readFileSafe(path.join(root, 'sub', 'data.json'));
    expect(json.ok).toBe(true);
    expect(json.content).toBe('{"ok":true}');
    expect(json.mime).toBe('application/json');

    const bin = await readFileSafe(path.join(root, 'image.bin'));
    expect(bin.ok).toBe(true);
    expect(bin.content).toBe('[Binary file: 5 bytes]');
    expect(bin.mime).toBeNull();

    const missing = await readFileSafe(path.join(root, 'does-not-exist.txt'));
    expect(missing.ok).toBe(false);
    expect(missing.error).toBe('File not found.');

    const dirAsFile = await readFileSafe(path.join(root, 'sub'));
    expect(dirAsFile.ok).toBe(false);
    expect(dirAsFile.error).toBe('Not a file.');

    // Over the 2 MB cap is rejected.
    const big = path.join(root, 'big.txt');
    fs.writeFileSync(big, Buffer.alloc(2 * 1024 * 1024 + 16, 'a'));
    const tooBig = await readFileSafe(big);
    expect(tooBig.ok).toBe(false);
    expect(tooBig.error).toContain('Max 2 MB');
    fs.rmSync(big, { force: true });
  });

  it('blocks paths outside allowed roots and system directories', async () => {
    expect(describePathSafety('/etc/passwd').allowed).toBe(false);
    expect(describePathSafety('/usr/bin/env').allowed).toBe(false);
    expect(describePathSafety('/tmp/aura-ok.txt').allowed).toBe(true);
    expect(describePathSafety(path.join(root, 'nested', 'file.txt')).allowed).toBe(true);

    // Traversal attempts normalize to blocked locations.
    const traversal = path.join(root, '..', '..', '..', 'etc', 'passwd');
    expect(describePathSafety(traversal).allowed).toBe(false);

    const deniedScan = await scanDirectory('/etc');
    expect(deniedScan.ok).toBe(false);
    expect(deniedScan.error).toContain('Access denied');

    const deniedRead = await readFileSafe('/etc/passwd');
    expect(deniedRead.ok).toBe(false);
    expect(deniedRead.error).toBe('Access denied.');

    const deniedFolder = await createFolder('/etc/aura-should-not-exist');
    expect(deniedFolder.ok).toBe(false);
    expect(deniedFolder.error).toBe('Access denied.');

    const deniedDelete = await deleteItem('/etc/hosts', true);
    expect(deniedDelete.ok).toBe(false);
    expect(deniedDelete.error).toBe('Access denied.');

    // Missing and non-directory scans return explicit errors.
    const notFound = await scanDirectory(path.join(root, 'nope'));
    expect(notFound.ok).toBe(false);
    expect(notFound.error).toContain('Path not found');
    const fileScan = await scanDirectory(path.join(root, 'zeta.txt'));
    expect(fileScan.ok).toBe(false);
    expect(fileScan.error).toContain('not a directory');
  });

  it('creates folders, requires confirmation before deletion, and lists roots', async () => {
    const created = await createFolder(path.join(root, 'new-folder', 'child'));
    expect(created.ok).toBe(true);
    expect(fs.statSync(path.join(root, 'new-folder', 'child')).isDirectory()).toBe(true);

    const noConfirm = await deleteItem(path.join(root, 'new-folder'), false);
    expect(noConfirm.ok).toBe(false);
    expect(noConfirm.error).toBe('confirmation_required');
    expect(fs.existsSync(path.join(root, 'new-folder'))).toBe(true);

    const confirmed = await deleteItem(path.join(root, 'new-folder'), true);
    expect(confirmed.ok).toBe(true);
    expect(fs.existsSync(path.join(root, 'new-folder'))).toBe(false);

    const roots = await listRoots();
    expect(roots.ok).toBe(true);
    expect(roots.cwd).toBe(process.cwd());
    expect(roots.home).toBe(os.homedir());
    expect(roots.roots).toContain(os.homedir());
  });
});
