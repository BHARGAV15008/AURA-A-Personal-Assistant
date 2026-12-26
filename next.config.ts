import type { NextConfig } from 'next';

// Root-level files that are never needed by the runtime server. Without this,
// Next's standalone tracer copies the whole project root (docs, PDFs, tests,
// electron sources, local data) into .next/standalone and into the desktop app.
const STANDALONE_EXCLUDES = [
  './*.pdf',
  './*.docx',
  './*.png',
  './*.md',
  './*.zip',
  './*.log',
  './tsconfig.json',
  './tsconfig.tsbuildinfo',
  './package-lock.json',
  './next.config.ts',
  './forge.config.ts',
  './postcss.config.mjs',
  './vite.config.ts',
  './vitest.config.ts',
  './Dockerfile',
  './docker-compose.yml',
  './.dockerignore',
  './.gitignore',
  './apps/**/*',
  './electron/**/*',
  './scripts/**/*',
  './tests/**/*',
  './src/**/*',
  './services/**/*',
  './benchmark-results/**/*',
  './data/**/*',
  './db/**/*',
  './dist-electron/**/*',
  './public/**/*',
];

const nextConfig: NextConfig = {
  // Produces .next/standalone/server.js, which the Electron shell spawns in
  // packaged builds (the app is API-heavy, so a static export is not viable).
  output: 'standalone',
  outputFileTracingExcludes: {
    '/*': STANDALONE_EXCLUDES,
    'middleware': STANDALONE_EXCLUDES,
    'next-server': STANDALONE_EXCLUDES,
  },
  serverExternalPackages: ['node:sqlite'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          // The assistant needs same-origin camera/microphone for gesture, voice
          // and face features; everything else is denied.
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
