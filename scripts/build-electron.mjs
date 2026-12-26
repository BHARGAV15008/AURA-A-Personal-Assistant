import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'dist-electron');

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

await build({
  entryPoints: {
    main: path.join(root, 'electron/main.ts'),
    preload: path.join(root, 'electron/preload.ts'),
  },
  outdir: outDir,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  // Electron is provided at runtime; onnxruntime-node is a native module
  // (kept in node_modules and unpacked from the asar archive).
  external: ['electron', 'onnxruntime-node'],
  sourcemap: false,
  logLevel: 'info',
});

// wake-word.ts loads the ONNX models relative to __dirname/models.
await cp(path.join(root, 'electron/models'), path.join(outDir, 'models'), { recursive: true });
// Window/tray icon for unpackaged dev runs.
await cp(path.join(root, 'public/icon.png'), path.join(outDir, 'icon.png'));

console.log('[electron] bundled main.js + preload.js into dist-electron/');
