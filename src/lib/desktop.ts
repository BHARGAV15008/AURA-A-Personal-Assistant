import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSwaySocketPath } from './sway-ipc';

/**
 * Linux desktop bridge for AURA's OpenUltron-style features (Pilot mode,
 * instant commands, screen look, media / brightness / clipboard control).
 *
 * Every action is allow-listed and executed with execFile/spawn (never a
 * shell string). Missing binaries degrade gracefully: the capability report
 * tells the UI and the voice layer exactly what this machine can do.
 */

export interface DesktopCommandResult {
  ok: boolean;
  message: string;
  data?: Record<string, unknown>;
}

export interface DesktopCapabilities {
  platform: NodeJS.Platform;
  sessionType: 'wayland' | 'x11' | 'headless';
  desktop: string;
  tools: Record<string, boolean>;
  features: {
    media: boolean;
    brightness: boolean;
    clipboard: boolean;
    screenshot: boolean;
    typing: boolean;
    keys: boolean;
    openUrl: boolean;
    launchApp: boolean;
    lock: boolean;
    windows: boolean;
    ocr: boolean;
    visionCloud: boolean;
    visionLocal: boolean;
    pilotDesktop: boolean;
    mouseClick: boolean;
    mouseMove: boolean;
    mouseDrag: boolean;
    mouseScroll: boolean;
    mouseClickReason: string;
    pointerBackendHint: 'sway-ipc' | 'swaymsg' | 'xdotool' | 'none';
  };
  notes: string[];
}

export interface SpawnResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

// ---------------------------------------------------------------------------
// Process helpers
// ---------------------------------------------------------------------------

const binCache = new Map<string, string | null>();

export function findBin(name: string): string | null {
  if (binCache.has(name)) return binCache.get(name) ?? null;
  let found: string | null = null;
  if (name.includes('/')) {
    try {
      if (fs.statSync(name).isFile()) found = name;
    } catch {
      found = null;
    }
  } else {
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      if (!dir) continue;
      const candidate = path.join(dir, name);
      try {
        if (fs.statSync(candidate).isFile()) {
          found = candidate;
          break;
        }
      } catch {
        // keep searching
      }
    }
  }
  binCache.set(name, found);
  return found;
}

export function clearBinCache(): void {
  binCache.clear();
  appCache = null;
}

function runBin(bin: string, args: string[], timeoutMs = 5000): Promise<SpawnResult> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve({ ok: false, stdout: stdout.trim(), stderr: 'Timed out.' });
    }, timeoutMs);

    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString();
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, stdout: stdout.trim(), stderr: err.message });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: code === 0, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

function runBinWithStdin(bin: string, args: string[], input: string, timeoutMs = 3000): Promise<SpawnResult> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const child = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve({ ok: false, stdout: stdout.trim(), stderr: 'Timed out.' });
    }, timeoutMs);
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString();
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, stdout: stdout.trim(), stderr: err.message });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: code === 0, stdout: stdout.trim(), stderr: stderr.trim() });
    });
    try {
      child.stdin.end(input);
    } catch {
      // ignore broken pipe; close handler reports the failure
    }
  });
}

function spawnDetached(bin: string, args: string[]): boolean {
  try {
    const child = spawn(bin, args, { detached: true, stdio: 'ignore' });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n)));
}

// ---------------------------------------------------------------------------
// Capabilities
// ---------------------------------------------------------------------------

const BIN_KEYS: Record<string, string> = {
  wtype: 'wtype',
  wpctl: 'wpctl',
  pactl: 'pactl',
  amixer: 'amixer',
  playerctl: 'playerctl',
  brightnessctl: 'brightnessctl',
  wlCopy: 'wl-copy',
  wlPaste: 'wl-paste',
  grim: 'grim',
  import: 'import',
  xdgOpen: 'xdg-open',
  gtkLaunch: 'gtk-launch',
  loginctl: 'loginctl',
  swaymsg: 'swaymsg',
  ffmpeg: 'ffmpeg',
  tesseract: 'tesseract',
  notifySend: 'notify-send',
  xdotool: 'xdotool',
};

let capabilitiesCache: { at: number; value: DesktopCapabilities } | null = null;

export function getDesktopCapabilities(force = false): DesktopCapabilities {
  if (!force && capabilitiesCache && Date.now() - capabilitiesCache.at < 5000) {
    return capabilitiesCache.value;
  }

  const tools: Record<string, boolean> = {};
  for (const [key, bin] of Object.entries(BIN_KEYS)) {
    tools[key] = Boolean(findBin(bin));
  }

  const sessionType: DesktopCapabilities['sessionType'] = process.env.WAYLAND_DISPLAY
    ? 'wayland'
    : process.env.DISPLAY
      ? 'x11'
      : 'headless';

  const visionCloud = Boolean(process.env.NVIDIA_API_KEY || process.env.OPENROUTER_API_KEY);
  const visionLocal = Boolean(process.env.OLLAMA_HOST || findBin('ollama'));
  const screenshot = sessionType === 'wayland' ? tools.grim || tools.import : tools.import || tools.grim;
  const media = tools.wpctl || tools.pactl || tools.amixer || tools.playerctl;

  const pointerBackendHint: DesktopCapabilities['features']['pointerBackendHint'] = getSwaySocketPath()
    ? 'sway-ipc'
    : tools.swaymsg
      ? 'swaymsg'
      : tools.xdotool && process.env.DISPLAY
        ? 'xdotool'
        : 'none';
  const pointerAvailable = pointerBackendHint !== 'none';

  const notes: string[] = [];
  if (sessionType === 'headless') notes.push('No graphical session detected (WAYLAND_DISPLAY / DISPLAY unset).');
  if (!tools.wtype) notes.push('wtype is not installed, so keyboard typing and shortcuts are unavailable.');
  if (pointerAvailable) {
    notes.push(
      `Real OS pointer is available via ${pointerBackendHint === 'sway-ipc' ? 'Sway IPC cursor commands' : pointerBackendHint}.`
    );
  } else {
    notes.push(
      'No OS pointer backend found (needs sway >= 1.12 cursor commands, an i3/sway IPC socket, or xdotool on X11).'
    );
  }
  if (!visionCloud && !visionLocal) notes.push('No vision provider configured; screen look falls back to OCR or a saved screenshot.');

  const features: DesktopCapabilities['features'] = {
    media: Boolean(media),
    brightness: tools.brightnessctl,
    clipboard: tools.wlCopy && tools.wlPaste,
    screenshot: Boolean(screenshot),
    typing: tools.wtype,
    keys: tools.wtype,
    openUrl: tools.xdgOpen,
    launchApp: Boolean(tools.gtkLaunch || tools.xdgOpen),
    lock: tools.loginctl,
    windows: tools.swaymsg,
    ocr: tools.tesseract,
    visionCloud,
    visionLocal,
    pilotDesktop: Boolean(tools.wtype && (screenshot || tools.swaymsg)),
    mouseClick: pointerAvailable,
    mouseMove: pointerAvailable,
    mouseDrag: pointerAvailable,
    mouseScroll: pointerAvailable,
    mouseClickReason: pointerAvailable
      ? `OS pointer via ${pointerBackendHint}.`
      : 'No OS pointer backend (sway cursor commands / xdotool) on this machine.',
    pointerBackendHint,
  };

  const value: DesktopCapabilities = {
    platform: process.platform,
    sessionType,
    desktop: process.env.XDG_CURRENT_DESKTOP || 'unknown',
    tools,
    features,
    notes,
  };
  capabilitiesCache = { at: Date.now(), value };
  return value;
}

export function describeCapabilities(caps: DesktopCapabilities = getDesktopCapabilities()): string {
  const f = caps.features;
  const yes = (v: boolean) => (v ? 'yes' : 'no');
  return [
    `Desktop bridge (${caps.platform}/${caps.sessionType}/${caps.desktop}):`,
    `media=${yes(f.media)} brightness=${yes(f.brightness)} clipboard=${yes(f.clipboard)} screenshot=${yes(f.screenshot)}`,
    `typing=${yes(f.typing)} keys=${yes(f.keys)} windows=${yes(f.windows)} openUrl=${yes(f.openUrl)} launchApp=${yes(f.launchApp)} lock=${yes(f.lock)}`,
    `screen vision: cloud=${yes(f.visionCloud)} local=${yes(f.visionLocal)} ocr=${yes(f.ocr)} | pilotDesktop=${yes(f.pilotDesktop)} mouse=${yes(f.mouseClick)} (${f.pointerBackendHint})`,
  ].join(' ');
}

// ---------------------------------------------------------------------------
// Media / volume (WirePlumber -> PulseAudio -> ALSA -> playerctl)
// ---------------------------------------------------------------------------

function parseWpVolume(output: string): { level: number; muted: boolean } | null {
  const m = output.match(/Volume:\s*([0-9.]+)/i);
  if (!m) return null;
  return { level: clamp(Number(m[1]) * 100, 0, 100), muted: /\[MUTED\]/i.test(output) };
}

async function readVolume(): Promise<{ level: number; muted: boolean } | null> {
  const wpctl = findBin('wpctl');
  if (wpctl) {
    const res = await runBin(wpctl, ['get-volume', '@DEFAULT_AUDIO_SINK@'], 2500);
    if (res.ok) {
      const parsed = parseWpVolume(res.stdout);
      if (parsed) return parsed;
    }
  }
  const amixer = findBin('amixer');
  if (amixer) {
    const res = await runBin(amixer, ['-M', 'get', 'Master'], 2500);
    if (res.ok) {
      const m = res.stdout.match(/\[(\d{1,3})%\]/);
      if (m) return { level: clamp(Number(m[1]), 0, 100), muted: /\[off\]/i.test(res.stdout) };
    }
  }
  return null;
}

async function readPlayer(): Promise<{ status: string; track: string } | null> {
  const playerctl = findBin('playerctl');
  if (!playerctl) return null;
  const st = await runBin(playerctl, ['status'], 2500);
  if (!st.ok || !st.stdout) return null;
  const meta = await runBin(playerctl, ['metadata', '--format', '{{artist}} — {{title}}'], 2500);
  const track = meta.ok ? meta.stdout : '';
  return { status: st.stdout, track };
}

function mediaFailure(): DesktopCommandResult {
  return {
    ok: false,
    message: 'No audio/media backend found (install wpctl, pactl, amixer or playerctl).',
  };
}

export async function mediaControl(
  action: string,
  level?: number | string
): Promise<DesktopCommandResult> {
  const act = action.trim().toLowerCase();
  const wpctl = findBin('wpctl');
  const pactl = findBin('pactl');
  const amixer = findBin('amixer');
  const playerctl = findBin('playerctl');

  const changeVolume = async (kind: 'up' | 'down' | 'set', value?: number): Promise<boolean> => {
    if (kind === 'set') {
      const pct = clamp(value ?? 50, 0, 100);
      if (wpctl) return (await runBin(wpctl, ['set-volume', '@DEFAULT_AUDIO_SINK@', String(pct / 100)])).ok;
      if (pactl) return (await runBin(pactl, ['set-sink-volume', '@DEFAULT_SINK@', `${pct}%`])).ok;
      if (amixer) return (await runBin(amixer, ['-q', 'sset', 'Master', `${pct}%`])).ok;
      return false;
    }
    const step = '5%+';
    const down = '5%-';
    if (wpctl) return (await runBin(wpctl, ['set-volume', '@DEFAULT_AUDIO_SINK@', kind === 'up' ? step : down])).ok;
    if (pactl) {
      const delta = kind === 'up' ? '+5%' : '-5%';
      return (await runBin(pactl, ['set-sink-volume', '@DEFAULT_SINK@', delta])).ok;
    }
    if (amixer) {
      const delta = kind === 'up' ? '5%+' : '5%-';
      return (await runBin(amixer, ['-q', 'sset', 'Master', delta])).ok;
    }
    return false;
  };

  const toggleMute = async (): Promise<boolean> => {
    if (wpctl) return (await runBin(wpctl, ['set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle'])).ok;
    if (pactl) return (await runBin(pactl, ['set-sink-mute', '@DEFAULT_SINK@', 'toggle'])).ok;
    if (amixer) return (await runBin(amixer, ['-q', 'sset', 'Master', 'toggle'])).ok;
    return false;
  };

  if (act === 'status') {
    const vol = await readVolume();
    const player = await readPlayer();
    if (!vol && !player) return mediaFailure();
    const parts: string[] = [];
    if (vol) parts.push(`Volume ${vol.level}%${vol.muted ? ' (muted)' : ''}`);
    if (player) parts.push(`${player.status}${player.track ? `: ${player.track}` : ''}`);
    return {
      ok: true,
      message: parts.join(' · ') + '.',
      data: { volume: vol, player },
    };
  }

  if (act === 'volume_up' || act === 'volume_down' || act === 'set_volume') {
    const ok = await changeVolume(
      act === 'volume_up' ? 'up' : act === 'volume_down' ? 'down' : 'set',
      level === undefined ? undefined : Number(level)
    );
    if (!ok) return mediaFailure();
    const vol = await readVolume();
    return {
      ok: true,
      message: vol ? `Volume is at ${vol.level}%${vol.muted ? ' (muted)' : ''}.` : 'Volume updated.',
      data: { volume: vol },
    };
  }

  if (act === 'unmute') {
    const vol = await readVolume();
    if (vol?.muted) {
      const ok = await toggleMute();
      if (!ok) return mediaFailure();
    }
    const next = await readVolume();
    return {
      ok: true,
      message: `Unmuted. Volume is at ${next?.level ?? 0}%.`,
      data: { volume: next, muted: false },
    };
  }

  if (act === 'mute') {
    const ok = await toggleMute();
    if (!ok) return mediaFailure();
    const vol = await readVolume();
    const muted = vol?.muted ?? false;
    return {
      ok: true,
      message: muted ? 'Muted.' : `Unmuted. Volume is at ${vol?.level ?? 0}%.`,
      data: { volume: vol, muted },
    };
  }

  const playerAction: Record<string, string> = {
    play_pause: 'play-pause',
    next: 'next',
    previous: 'previous',
    stop: 'stop',
    play: 'play',
    pause: 'pause',
  };
  if (act in playerAction) {
    if (!playerctl) return mediaFailure();
    const res = await runBin(playerctl, [playerAction[act]], 3000);
    if (!res.ok) {
      return {
        ok: true,
        message: 'No active media player responded.',
        data: { stderr: res.stderr },
      };
    }
    const player = await readPlayer();
    return {
      ok: true,
      message: player
        ? `Media ${player.status.toLowerCase()}${player.track ? `: ${player.track}` : ''}.`
        : 'Media command sent.',
      data: { player },
    };
  }

  return { ok: false, message: `Unknown media action: ${action}` };
}

// ---------------------------------------------------------------------------
// Brightness
// ---------------------------------------------------------------------------

async function readBrightness(bin: string): Promise<number | null> {
  const cur = await runBin(bin, ['get'], 2500);
  const max = await runBin(bin, ['max'], 2500);
  if (!cur.ok || !max.ok) return null;
  const c = Number(cur.stdout);
  const m = Number(max.stdout);
  if (!Number.isFinite(c) || !Number.isFinite(m) || m <= 0) return null;
  return clamp((c / m) * 100, 0, 100);
}

export async function brightnessControl(
  action: string,
  level?: number | string
): Promise<DesktopCommandResult> {
  const bin = findBin('brightnessctl');
  if (!bin) return { ok: false, message: 'brightnessctl is not installed.' };
  const act = action.trim().toLowerCase();

  if (act === 'status') {
    const pct = await readBrightness(bin);
    return pct === null
      ? { ok: false, message: 'Unable to read display brightness.' }
      : { ok: true, message: `Brightness is at ${pct}%.`, data: { level: pct } };
  }

  let arg = '';
  if (act === 'set' || act === 'set_brightness') arg = `${clamp(Number(level ?? 50), 1, 100)}%`;
  else if (act === 'up' || act === 'brightness_up') arg = '10%+';
  else if (act === 'down' || act === 'brightness_down') arg = '10%-';
  else return { ok: false, message: `Unknown brightness action: ${action}` };

  const res = await runBin(bin, ['set', arg], 3000);
  if (!res.ok) {
    return { ok: false, message: `Could not change brightness: ${res.stderr || 'no backlight device'}` };
  }
  const pct = await readBrightness(bin);
  return {
    ok: true,
    message: pct === null ? 'Brightness updated.' : `Brightness is at ${pct}%.`,
    data: { level: pct },
  };
}

// ---------------------------------------------------------------------------
// Clipboard
// ---------------------------------------------------------------------------

export async function clipboardRead(): Promise<DesktopCommandResult> {
  const bin = findBin('wl-paste');
  if (!bin) return { ok: false, message: 'wl-paste is not installed (Wayland clipboard needed).' };
  const res = await runBin(bin, ['--no-newline'], 2500);
  if (!res.ok) {
    return { ok: false, message: `Clipboard is empty or unavailable (${res.stderr || 'no selection'}).` };
  }
  return {
    ok: true,
    message: res.stdout ? `Clipboard: ${res.stdout.slice(0, 1200)}` : 'Clipboard is empty.',
    data: { text: res.stdout.slice(0, 20000) },
  };
}

export async function clipboardWrite(text: string): Promise<DesktopCommandResult> {
  const bin = findBin('wl-copy');
  if (!bin) return { ok: false, message: 'wl-copy is not installed (Wayland clipboard needed).' };
  if (typeof text !== 'string' || !text.length) return { ok: false, message: 'Nothing to copy.' };
  const res = await runBinWithStdin(bin, [], text.slice(0, 20000), 2500);
  return res.ok
    ? { ok: true, message: `Copied ${Math.min(text.length, 20000)} characters to the clipboard.` }
    : { ok: false, message: `Could not write clipboard: ${res.stderr || 'failed'}` };
}

// ---------------------------------------------------------------------------
// Screenshot
// ---------------------------------------------------------------------------

export function screenshotDir(): string {
  return path.join(process.cwd(), 'data', 'screenshots');
}

export async function takeScreenshot(prefix = 'screen'): Promise<DesktopCommandResult & { path?: string }> {
  const dir = screenshotDir();
  fs.mkdirSync(dir, { recursive: true });
  const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'screen';
  const file = path.join(dir, `${safePrefix}-${new Date().toISOString().replace(/[:.]/g, '-')}.png`);
  const sessionType = process.env.WAYLAND_DISPLAY
    ? 'wayland'
    : process.env.DISPLAY
      ? 'x11'
      : 'headless';
  if (sessionType === 'headless') {
    return { ok: false, message: 'No graphical session available for a screenshot.' };
  }

  const grim = findBin('grim');
  const magickImport = findBin('import');

  let res: SpawnResult | null = null;
  if (sessionType === 'wayland' && grim) {
    res = await runBin(grim, [file], 8000);
  }
  if ((!res || !res.ok) && magickImport) {
    res = await runBin(magickImport, ['-window', 'root', file], 8000);
  }
  if (!res) {
    return { ok: false, message: 'No screenshot tool found (install grim or ImageMagick import).' };
  }
  if (!res.ok) {
    return { ok: false, message: `Screenshot failed: ${res.stderr || 'capture error'}` };
  }
  let bytes = 0;
  try {
    bytes = fs.statSync(file).size;
  } catch {
    // ignore
  }
  return {
    ok: true,
    message: `Screenshot saved to ${file} (${Math.round(bytes / 1024)} KB).`,
    path: file,
    data: { path: file, bytes },
  };
}

// ---------------------------------------------------------------------------
// Open URL / launch app
// ---------------------------------------------------------------------------

export function normalizeUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname || !url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export async function openUrl(rawUrl: string): Promise<DesktopCommandResult> {
  const url = normalizeUrl(rawUrl);
  if (!url) return { ok: false, message: `That isn't a web address I can open: ${rawUrl}` };
  const bin = findBin('xdg-open');
  if (!bin) return { ok: false, message: 'xdg-open is not installed.' };
  const host = new URL(url).hostname;
  const launched = spawnDetached(bin, [url]);
  return launched
    ? { ok: true, message: `Opened ${host} in your browser.`, data: { url } }
    : { ok: false, message: `Could not open ${host}.` };
}

interface DesktopEntry {
  id: string;
  name: string;
  exec: string;
  keywords: string;
}

let appCache: { at: number; entries: DesktopEntry[] } | null = null;

function desktopDirs(): string[] {
  return [
    path.join(os.homedir(), '.local/share/applications'),
    '/usr/local/share/applications',
    '/usr/share/applications',
    '/var/lib/flatpak/exports/share/applications',
    path.join(os.homedir(), '.local/share/flatpak/exports/share/applications'),
  ];
}

function loadDesktopEntries(): DesktopEntry[] {
  if (appCache && Date.now() - appCache.at < 300_000) return appCache.entries;
  const entries: DesktopEntry[] = [];
  for (const dir of desktopDirs()) {
    let files: string[] = [];
    try {
      files = fs.readdirSync(dir).filter((f) => f.endsWith('.desktop'));
    } catch {
      continue;
    }
    for (const file of files) {
      try {
        const content = fs.readFileSync(path.join(dir, file), 'utf8');
        if (!/^Type=Application/m.test(content)) continue;
        if (/^NoDisplay=true/m.test(content)) continue;
        const section = content.split(/^\[Desktop Entry\]/m)[1]?.split(/^\[/m)[0] ?? '';
        const name = section.match(/^Name=(.+)$/m)?.[1]?.trim();
        const exec = section.match(/^Exec=(.+)$/m)?.[1]?.trim() || '';
        const generic = section.match(/^GenericName=(.+)$/m)?.[1]?.trim() || '';
        const keywords = section.match(/^Keywords=(.+)$/m)?.[1]?.trim() || '';
        if (!name || !exec) continue;
        entries.push({
          id: file.replace(/\.desktop$/, ''),
          name,
          exec,
          keywords: `${name} ${generic} ${keywords}`.toLowerCase(),
        });
      } catch {
        // skip unreadable entry
      }
    }
  }
  appCache = { at: Date.now(), entries };
  return entries;
}

export function listDesktopApps(limit = 60): Array<{ id: string; name: string }> {
  return loadDesktopEntries()
    .slice(0, limit)
    .map((e) => ({ id: e.id, name: e.name }));
}

const APP_ALIASES: Record<string, string[]> = {
  calculator: ['galculator', 'qalculate', 'gnome-calculator', 'kcalc', 'calculator'],
  browser: ['brave', 'firefox', 'chromium', 'chrome'],
  terminal: ['foot', 'alacritty', 'kitty', 'konsole', 'gnome-terminal'],
  files: ['thunar', 'nautilus', 'dolphin', 'pcmanfm'],
  settings: ['settings', 'control center'],
  editor: ['code', 'opencode', 'gedit', 'kate'],
  music: ['spotify', 'rhythmbox', 'audacious'],
};

function matchDesktopEntry(name: string): DesktopEntry | null {
  const entries = loadDesktopEntries();
  const key = name.trim().toLowerCase();
  if (!key) return null;
  const aliasKeys = APP_ALIASES[key] ?? [key];
  for (const k of aliasKeys) {
    const exact = entries.find((e) => e.name.toLowerCase() === k || e.id.toLowerCase() === k);
    if (exact) return exact;
    const prefix = entries.find(
      (e) => e.name.toLowerCase().startsWith(k) || e.id.toLowerCase().startsWith(k)
    );
    if (prefix) return prefix;
    const keyword = entries.find((e) => e.keywords.split(/[;,]/).some((w) => w.trim() === k));
    if (keyword) return keyword;
  }
  const contains = entries.find((e) => e.keywords.includes(key));
  return contains ?? null;
}

function cleanAppQuery(rawName: string): string {
  return rawName
    .trim()
    .replace(/^(?:the|my)\s+/i, '')
    .replace(/\s+(?:browser|app|application|program)$/i, '')
    .trim();
}

export function hasDesktopApp(rawName: string): boolean {
  const cleaned = cleanAppQuery(rawName);
  if (!cleaned) return false;
  // Only trust real installed entries or curated aliases; a two-character
  // fragment would match almost any keyword list.
  if (cleaned.length < 3) return false;
  if (APP_ALIASES[cleaned.toLowerCase()]) return true;
  return Boolean(matchDesktopEntry(cleaned));
}

export async function launchApp(rawName: string): Promise<DesktopCommandResult> {
  const cleaned = cleanAppQuery(rawName);
  if (!cleaned) return { ok: false, message: 'No app name given.' };

  const entry = matchDesktopEntry(cleaned);
  if (!entry) return { ok: false, message: `I couldn't find an app called ${rawName.trim()} on this PC.` };

  const gtkLaunch = findBin('gtk-launch');
  if (gtkLaunch) {
    const res = await runBin(gtkLaunch, [entry.id], 4000);
    if (res.ok) {
      return { ok: true, message: `Opened ${entry.name}.`, data: { id: entry.id, name: entry.name } };
    }
  }

  // Fallback: parse Exec= (strip freedesktop field codes) and spawn detached.
  const tokens = entry.exec
    .replace(/%[fFuUdDnNickvm]/g, '')
    .match(/"[^"]*"|'[^']*'|\S+/g);
  if (!tokens || tokens.length === 0) {
    return { ok: false, message: `Could not launch ${entry.name}: invalid desktop entry.` };
  }
  const bin = findBin(tokens[0].replace(/^["']|["']$/g, ''));
  if (!bin) return { ok: false, message: `Could not find ${tokens[0]} to launch ${entry.name}.` };
  const args = tokens.slice(1).map((t) => t.replace(/^["']|["']$/g, ''));
  const launched = spawnDetached(bin, args);
  return launched
    ? { ok: true, message: `Opened ${entry.name}.`, data: { id: entry.id, name: entry.name } }
    : { ok: false, message: `Could not launch ${entry.name}.` };
}

// ---------------------------------------------------------------------------
// Keyboard / window / lock (Pilot mode building blocks)
// ---------------------------------------------------------------------------

const KEY_NAMES: Record<string, string> = {
  enter: 'Return',
  return: 'Return',
  esc: 'Escape',
  escape: 'Escape',
  tab: 'Tab',
  space: 'space',
  backspace: 'BackSpace',
  delete: 'Delete',
  del: 'Delete',
  insert: 'Insert',
  ins: 'Insert',
  home: 'Home',
  end: 'End',
  pageup: 'Prior',
  pgup: 'Prior',
  pagedown: 'Next',
  pgdn: 'Next',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  plus: 'plus',
  minus: 'minus',
  comma: 'comma',
  period: 'period',
  slash: 'slash',
  print: 'Print',
};

const MOD_NAMES: Record<string, string> = {
  ctrl: 'ctrl',
  control: 'ctrl',
  alt: 'alt',
  shift: 'shift',
  super: 'logo',
  meta: 'logo',
  logo: 'logo',
  win: 'logo',
};

/** Parse "ctrl+shift+t" into wtype modifier + keysym tokens. Null if malformed. */
export function parseKeyCombo(combo: string): { mods: string[]; keys: string[] } | null {
  const rawParts = combo.trim().toLowerCase().split('+');
  if (rawParts.length === 0 || rawParts.some((p) => !p.trim())) return null;
  const parts = rawParts.map((p) => p.trim());
  if (parts.length === 0) return null;
  const mods: string[] = [];
  const keys: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const isLast = i === parts.length - 1;
    if (MOD_NAMES[part] && !isLast) {
      mods.push(MOD_NAMES[part]);
      continue;
    }
    let key: string | undefined;
    if (KEY_NAMES[part]) key = KEY_NAMES[part];
    else if (/^f([1-9]|1[0-2])$/.test(part)) key = `F${part.slice(1)}`;
    else if (/^[a-z0-9]$/.test(part)) key = part;
    else if (/^[a-z0-9_]+$/.test(part)) key = part;
    if (!key) return null;
    keys.push(key);
  }
  if (keys.length === 0) return null;
  return { mods, keys };
}

export async function desktopKeys(combo: string): Promise<DesktopCommandResult> {
  const wtype = findBin('wtype');
  if (!wtype) return { ok: false, message: 'wtype is not installed, so keyboard shortcuts are unavailable.' };
  const parsed = parseKeyCombo(combo);
  if (!parsed) return { ok: false, message: `Unrecognised key combo: ${combo}` };
  const args: string[] = [];
  for (const mod of parsed.mods) args.push('-M', mod);
  for (const key of parsed.keys) args.push('-k', key);
  const res = await runBin(wtype, args, 4000);
  return res.ok
    ? { ok: true, message: `Pressed ${combo.trim()}.`, data: { combo: combo.trim() } }
    : { ok: false, message: `Key press failed: ${res.stderr || 'wtype error'}` };
}

export async function desktopType(text: string): Promise<DesktopCommandResult> {
  const wtype = findBin('wtype');
  if (!wtype) return { ok: false, message: 'wtype is not installed, so keyboard typing is unavailable.' };
  const clean = String(text ?? '').replace(/\0/g, '');
  if (!clean) return { ok: false, message: 'Nothing to type.' };
  if (clean.length > 4000) return { ok: false, message: 'Text too long to type (max 4000 characters).' };
  const res = await runBin(wtype, ['--', clean], 8000);
  return res.ok
    ? { ok: true, message: `Typed ${clean.length} character${clean.length === 1 ? '' : 's'}.` }
    : { ok: false, message: `Typing failed: ${res.stderr || 'wtype error'}` };
}

export interface WindowInfo {
  id: number;
  name: string;
  appId: string;
  focused: boolean;
}

interface SwayNode {
  id?: number;
  type?: string;
  name?: string | null;
  app_id?: string | null;
  focused?: boolean;
  nodes?: SwayNode[];
  floating_nodes?: SwayNode[];
}

function collectWindows(node: SwayNode, out: WindowInfo[]): void {
  if (!node) return;
  if (
    node.type === 'con' &&
    typeof node.id === 'number' &&
    (node.app_id || (node.name && node.name !== '__i3bar' && node.name !== 'swaybar'))
  ) {
    out.push({
      id: node.id,
      name: String(node.name || node.app_id || 'window'),
      appId: String(node.app_id || ''),
      focused: Boolean(node.focused),
    });
  }
  for (const child of [...(node.nodes ?? []), ...(node.floating_nodes ?? [])]) {
    collectWindows(child, out);
  }
}

export async function listWindows(): Promise<{ ok: boolean; message: string; windows?: WindowInfo[] }> {
  const swaymsg = findBin('swaymsg');
  if (!swaymsg) return { ok: false, message: 'Window listing needs swaymsg (sway/i3).' };
  const res = await runBin(swaymsg, ['-t', 'get_tree', '-r'], 4000);
  if (!res.ok) return { ok: false, message: `Could not list windows: ${res.stderr || 'swaymsg error'}` };
  try {
    const tree = JSON.parse(res.stdout) as SwayNode;
    const windows: WindowInfo[] = [];
    collectWindows(tree, windows);
    const lines = windows.length
      ? windows
          .slice(0, 20)
          .map((w) => `${w.focused ? '* ' : ''}${w.name}${w.appId ? ` (${w.appId})` : ''}`)
          .join('; ')
      : 'no windows';
    return {
      ok: true,
      message: `${windows.length} open window${windows.length === 1 ? '' : 's'}: ${lines}`,
      windows,
    };
  } catch {
    return { ok: false, message: 'Could not parse the window list.' };
  }
}

export interface AppWindowGroup {
  appId: string;
  appName: string;
  windows: WindowInfo[];
  focused: boolean;
}

export async function listWindowsByApp(): Promise<{ ok: boolean; message: string; apps?: AppWindowGroup[] }> {
  const swaymsg = findBin('swaymsg');
  if (!swaymsg) return { ok: false, message: 'Window listing needs swaymsg (sway/i3).' };
  const res = await runBin(swaymsg, ['-t', 'get_tree', '-r'], 4000);
  if (!res.ok) return { ok: false, message: `Could not list windows: ${res.stderr || 'swaymsg error'}` };
  try {
    const tree = JSON.parse(res.stdout) as SwayNode;
    const windows: WindowInfo[] = [];
    collectWindows(tree, windows);
    const byApp = new Map<string, AppWindowGroup>();
    for (const w of windows) {
      const app = w.appId || 'unknown';
      let g = byApp.get(app);
      if (!g) {
        g = { appId: app, appName: w.name || app, windows: [], focused: false };
        byApp.set(app, g);
      }
      g.windows.push(w);
      if (w.focused) g.focused = true;
    }
    const apps = Array.from(byApp.values()).sort((a, b) => {
      if (b.focused !== a.focused) return b.focused ? 1 : -1;
      return b.windows.length - a.windows.length;
    });
    return {
      ok: true,
      message: `${apps.length} application${apps.length === 1 ? '' : 's'} with ${windows.length} window${windows.length === 1 ? '' : 's'}`,
      apps,
    };
  } catch {
    return { ok: false, message: 'Could not parse the window list.' };
  }
}

export async function focusWindow(query: string): Promise<DesktopCommandResult> {
  const swaymsg = findBin('swaymsg');
  if (!swaymsg) return { ok: false, message: 'Window focus needs swaymsg (sway/i3).' };
  const q = query.trim().toLowerCase();
  if (!q) return { ok: false, message: 'Which window should I focus?' };
  const listed = await listWindows();
  if (!listed.ok || !listed.windows) return { ok: false, message: listed.message };
  const hit =
    listed.windows.find((w) => w.name.toLowerCase() === q || w.appId.toLowerCase() === q) ??
    listed.windows.find((w) => w.name.toLowerCase().includes(q) || w.appId.toLowerCase().includes(q));
  if (!hit) return { ok: false, message: `No open window matches "${query}".` };
  const res = await runBin(swaymsg, [`[con_id=${hit.id}]`, 'focus'], 3000);
  return res.ok
    ? { ok: true, message: `Focused ${hit.name}.` }
    : { ok: false, message: `Could not focus ${hit.name}: ${res.stderr || 'swaymsg error'}` };
}

export async function lockScreen(): Promise<DesktopCommandResult> {
  const bin = findBin('loginctl');
  if (!bin) return { ok: false, message: 'loginctl is not available to lock the session.' };
  const res = await runBin(bin, ['lock-session'], 3000);
  return res.ok
    ? { ok: true, message: 'Locked the screen.' }
    : { ok: false, message: `Could not lock the screen: ${res.stderr || 'lock-session failed'}` };
}

// ---------------------------------------------------------------------------
// Quick system health (instant "system check" without the AI loop)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Gesture-driven window / zoom commands (allow-listed)
// ---------------------------------------------------------------------------

async function swayWindowCommand(command: string): Promise<DesktopCommandResult> {
  const swaymsg = findBin('swaymsg');
  if (!swaymsg) return { ok: false, message: 'Window control needs swaymsg (sway/i3).' };
  const res = await runBin(swaymsg, [command], 3000);
  if (!res.ok) {
    return { ok: false, message: `Window command failed: ${res.stderr || 'swaymsg error'}` };
  }
  if (res.stdout.includes('"success": false')) {
    return { ok: false, message: `Sway rejected "${command}".` };
  }
  return { ok: true, message: `Sway: ${command}.` };
}

export async function windowAction(
  action: 'minimize' | 'minimize_all' | 'close' | 'next' | 'prev' | 'lengthwise_next' | 'lengthwise_prev'
): Promise<DesktopCommandResult> {
  const swaymsg = findBin('swaymsg');
  if (!swaymsg) return { ok: false, message: 'Window control needs swaymsg (sway/i3).' };

  if (action === 'minimize') {
    return swayWindowCommand('move scratchpad');
  }
  if (action === 'close') {
    return swayWindowCommand('kill');
  }
  if (action === 'minimize_all') {
    const listed = await listWindows();
    if (!listed.ok || !listed.windows) return { ok: false, message: listed.message };
    let moved = 0;
    for (const w of listed.windows.slice(0, 40)) {
      const res = await runBin(swaymsg, [`[con_id=${w.id}]`, 'move', 'scratchpad'], 2200);
      if (res.ok && !res.stdout.includes('"success": false')) moved++;
    }
    return {
      ok: moved > 0,
      message: moved > 0 ? `Minimized ${moved} window${moved === 1 ? '' : 's'} to scratchpad.` : 'No windows could be minimized.',
      data: { moved },
    };
  }

  // Cycle focus through the window list (next / prev tab or app switch).
  const listed = await listWindows();
  if (!listed.ok || !listed.windows || listed.windows.length === 0) {
    return { ok: false, message: listed.message || 'No windows to focus.' };
  }
  const windows = listed.windows;
  const focusedIndex = Math.max(0, windows.findIndex((w) => w.focused));
  const delta = action === 'prev' || action === 'lengthwise_prev' ? -1 : 1;
  const target = windows[(focusedIndex + delta + windows.length) % windows.length];
  const res = await runBin(swaymsg, [`[con_id=${target.id}]`, 'focus'], 2500);
  return res.ok
    ? { ok: true, message: `Focused ${target.name}.`, data: { id: target.id, name: target.name } }
    : { ok: false, message: `Could not focus ${target.name}: ${res.stderr || 'swaymsg error'}` };
}

export async function desktopZoom(direction: 'in' | 'out' | 'reset'): Promise<DesktopCommandResult> {
  const combo = direction === 'in' ? 'ctrl+plus' : direction === 'out' ? 'ctrl+minus' : 'ctrl+0';
  const res = await desktopKeys(combo);
  if (!res.ok) return res;
  return { ...res, message: `Zoom ${direction} sent (${combo}).`, data: { direction, combo } };
}

export function quickSystemStatus(): {
  hostname: string;
  platform: string;
  cpuCount: number;
  loadAvg: number[];
  memUsedPct: number;
  memFreeGb: number;
  uptimeMin: number;
  diskFreeGb: number | null;
  diskUsedPct: number | null;
} {
  const total = os.totalmem();
  const free = os.freemem();
  let diskFreeGb: number | null = null;
  let diskUsedPct: number | null = null;
  try {
    const st = fs.statfsSync('/');
    const totalBytes = Number(st.blocks) * Number(st.bsize);
    const freeBytes = Number(st.bavail) * Number(st.bsize);
    diskFreeGb = Math.round((freeBytes / 2 ** 30) * 10) / 10;
    diskUsedPct = totalBytes > 0 ? Math.round(((totalBytes - freeBytes) / totalBytes) * 100) : null;
  } catch {
    // statfs not supported
  }
  return {
    hostname: os.hostname(),
    platform: `${os.platform()} ${os.release()}`,
    cpuCount: os.cpus().length,
    loadAvg: os.loadavg().map((n) => Math.round(n * 100) / 100),
    memUsedPct: Math.round(((total - free) / total) * 100),
    memFreeGb: Math.round((free / 2 ** 30) * 10) / 10,
    uptimeMin: Math.round(os.uptime() / 60),
    diskFreeGb,
    diskUsedPct,
  };
}
