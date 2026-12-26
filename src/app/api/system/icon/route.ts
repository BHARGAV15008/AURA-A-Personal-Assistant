import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { iconSlugCandidates, resolveAppSpec, type AppSpec } from '@/lib/app-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CACHE_DIR = path.join(process.cwd(), 'data', 'icon-cache');
const NEGATIVE_TTL_MS = 6 * 3_600_000;

const LOCAL_ROOTS = [
  '/usr/share/icons/hicolor/256x256/apps',
  '/usr/share/icons/hicolor/128x128/apps',
  '/usr/share/icons/hicolor/96x96/apps',
  '/usr/share/icons/hicolor/64x64/apps',
  '/usr/share/icons/hicolor/48x48/apps',
  '/usr/share/icons/hicolor/scalable/apps',
  '/usr/share/icons/Tela-circle-nord/scalable/apps',
  '/usr/share/pixmaps',
];
const EXTENSIONS = ['.png', '.svg', '.webp', '.jpg'];

let themeDirs: string[] | null = null;

function listAppDirs(): string[] {
  if (themeDirs) return themeDirs;
  const dirs = new Set<string>(LOCAL_ROOTS);
  try {
    const iconsRoot = '/usr/share/icons';
    for (const theme of fs.readdirSync(iconsRoot)) {
      const themePath = path.join(iconsRoot, theme);
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(themePath, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (entry.name === 'apps') dirs.add(path.join(themePath, entry.name));
        const appsDir = path.join(themePath, entry.name, 'apps');
        if (fs.existsSync(appsDir)) dirs.add(appsDir);
      }
      const appsDir = path.join(themePath, 'apps');
      if (fs.existsSync(appsDir)) dirs.add(appsDir);
    }
  } catch {
    // ignore unreadable theme roots
  }
  themeDirs = [...dirs];
  return themeDirs;
}

function findLocalIcon(spec: AppSpec): { file: string; mime: string } | null {
  const names = new Set<string>([spec.key]);
  for (const n of spec.localIcons ?? []) names.add(n);
  if (spec.key.startsWith('dyn:')) names.add(spec.key.slice(4));
  const dirs = listAppDirs();
  for (const name of names) {
    for (const dir of dirs) {
      for (const ext of EXTENSIONS) {
        const file = path.join(dir, `${name}${ext}`);
        try {
          if (fs.existsSync(file) && fs.statSync(file).isFile()) {
            const size = fs.statSync(file).size;
            if (size > 0 && size < 2_000_000) {
              return { file, mime: mimeFor(file) };
            }
          }
        } catch {
          // keep looking
        }
      }
    }
  }
  return null;
}

function fallbackSvg(spec: AppSpec): string {
  const label = spec.label.replace(/[^A-Za-z0-9 ]/g, ' ').trim();
  const parts = label.split(/\s+/).filter(Boolean);
  const initials =
    parts.length > 1
      ? `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase()
      : (label.slice(0, 2).toUpperCase() || '?');
  const size = initials.length > 1 ? 23 : 31;
  const safe = initials.replace(/[&<>"']/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><text x="32" y="33" text-anchor="middle" dominant-baseline="central" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-size="${size}" font-weight="800" fill="#e2e8f0">${safe}</text></svg>`;
}

function mimeFor(file: string): string {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  return 'application/octet-stream';
}

function cacheKey(appKey: string): string {
  return crypto.createHash('sha1').update(appKey).digest('hex');
}

function ensureCacheDir(): void {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  } catch {
    // cache is best effort
  }
}

function readCached(key: string): { body: Uint8Array | string; mime: string } | null {
  for (const ext of ['.png', '.svg', '.webp']) {
    const file = path.join(CACHE_DIR, `${key}${ext}`);
    try {
      if (fs.existsSync(file)) {
        const stat = fs.statSync(file);
        if (stat.size > 0) {
          const buf = fs.readFileSync(file);
          if (ext === '.svg') return { body: buf.toString('utf8'), mime: 'image/svg+xml' };
          return { body: new Uint8Array(buf), mime: mimeFor(file) };
        }
      }
    } catch {
      // ignore
    }
  }
  return null;
}

function isNegativeCached(key: string): boolean {
  const file = path.join(CACHE_DIR, `${key}.404`);
  try {
    if (!fs.existsSync(file)) return false;
    const age = Date.now() - fs.statSync(file).mtimeMs;
    return age < NEGATIVE_TTL_MS;
  } catch {
    return false;
  }
}

function writeNegative(key: string): void {
  ensureCacheDir();
  try {
    fs.writeFileSync(path.join(CACHE_DIR, `${key}.404`), new Date().toISOString());
  } catch {
    // ignore
  }
}

async function fetchSvg(url: string): Promise<{ body: string; mime: string } | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'AURA-SystemGraph/1.0 (+icon pack resolver)' },
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const text = await res.text();
    if (!text || text.length > 1_500_000) return null;
    if (ct.includes('svg') || text.trimStart().startsWith('<svg') || text.includes('<svg')) {
      return { body: text, mime: 'image/svg+xml' };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolve a software icon without ever trusting the caller with a path:
 *  1. local desktop icon themes (/usr/share/icons, /usr/share/pixmaps)
 *  2. cached download (data/icon-cache)
 *  3. Simple Icons CDN (brand SVG pack)
 *  4. Iconify API (logos / simple-icons / lucide packs)
 *  5. Iconify search API ("search online for the software icon") and download the top hit
 */
async function resolveIcon(
  spec: AppSpec,
  allowSearch = false
): Promise<{ body: Uint8Array | string; mime: string; source: string } | null> {
  const local = findLocalIcon(spec);
  if (local) {
    try {
      const buf = fs.readFileSync(local.file);
      return {
        body: local.mime === 'image/svg+xml' ? buf.toString('utf8') : new Uint8Array(buf),
        mime: local.mime,
        source: 'local-theme',
      };
    } catch {
      // fall through to online packs
    }
  }

  ensureCacheDir();
  const key = cacheKey(spec.key);
  const cached = readCached(key);
  if (cached) return { ...cached, source: 'cache' };
  if (isNegativeCached(key)) return null;

  const svgFetches: Array<{ url: string; source: string }> = [];
  for (const slug of iconSlugCandidates(spec)) {
    svgFetches.push({ url: `https://cdn.simpleicons.org/${encodeURIComponent(slug)}`, source: 'simpleicons-pack' });
  }
  if (spec.iconify) {
    const [prefix, name] = spec.iconify.split(':');
    if (prefix && name) {
      svgFetches.push({
        url: `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`,
        source: 'iconify-pack',
      });
    }
  }

  for (const candidate of svgFetches) {
    const svg = await fetchSvg(candidate.url);
    if (svg) {
      try {
        fs.writeFileSync(path.join(CACHE_DIR, `${key}.svg`), svg.body);
      } catch {
        // ignore cache writes
      }
      return { body: svg.body, mime: 'image/svg+xml', source: candidate.source };
    }
  }

  // Last resort: online icon search for known apps, or significant dynamic apps flagged with ?search=1.
  if (allowSearch || !spec.key.startsWith('dyn:')) {
    try {
      const res = await fetch(
        `https://api.iconify.design/search?query=${encodeURIComponent(spec.label)}&limit=8`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (res.ok) {
        const data = (await res.json()) as { icons?: string[] };
        for (const icon of (data.icons ?? []).slice(0, 4)) {
          const [prefix, name] = icon.split(':');
          if (!prefix || !name) continue;
          const svg = await fetchSvg(
            `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`
          );
          if (svg) {
            try {
              fs.writeFileSync(path.join(CACHE_DIR, `${key}.svg`), svg.body);
              fs.writeFileSync(path.join(CACHE_DIR, `${key}.source`), `${icon} (iconify-search)`);
            } catch {
              // ignore cache writes
            }
            return { body: svg.body, mime: 'image/svg+xml', source: `iconify-search:${icon}` };
          }
        }
      }
    } catch {
      // fall through to negative cache
    }
  }

  writeNegative(key);
  return null;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const appKey = (url.searchParams.get('app') || '').trim().slice(0, 96);
  if (!appKey) {
    return Response.json({ error: 'app query parameter is required.' }, { status: 400 });
  }
  const spec = resolveAppSpec(appKey);
  const resolved = await resolveIcon(spec, url.searchParams.get('search') === '1');
  if (!resolved) {
    return new Response(fallbackSvg(spec), {
      status: 200,
      headers: {
        'Content-Type': 'image/svg+xml',
        'Cache-Control': 'public, max-age=3600',
        'X-Icon-Source': 'generated-monogram',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  return new Response(resolved.body as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': resolved.mime,
      'Cache-Control': 'public, max-age=86400, immutable',
      'X-Icon-Source': resolved.source,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
