import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  getSwaySocketPath,
  swayGetOutputs,
  swayGetSeatNames,
  swayRunCommand,
} from './sway-ipc';

/**
 * Real OS pointer bridge for hand gestures.
 *
 * Preferred backend: Sway >= 1.12's native `seat <seat> cursor set|move|press|release`
 * command over the persistent IPC socket (no extra daemons). Falls back to
 * `swaymsg`, then `xdotool` on X11. On unsupported hosts the capability report
 * is explicit and gesture actions degrade to the on-screen preview only.
 */

export type PointerButton = 'left' | 'right' | 'middle' | 'wheel_up' | 'wheel_down' | 'wheel_left' | 'wheel_right';
export type PointerBackend = 'sway-ipc' | 'swaymsg' | 'xdotool' | 'none';

export interface PointerOutput {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  primary: boolean;
}

export interface PointerBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PointerCapabilities {
  available: boolean;
  backend: PointerBackend;
  cursorCommands: boolean;
  seat: string;
  outputs: PointerOutput[];
  desktopBounds: PointerBounds | null;
  supports: {
    move: boolean;
    click: boolean;
    drag: boolean;
    scroll: boolean;
    horizontalScroll: boolean;
  };
  notes: string[];
}

export interface PointerResult {
  ok: boolean;
  message: string;
  data?: Record<string, unknown>;
}

const binCache = new Map<string, string | null>();

function findBin(name: string): string | null {
  if (binCache.has(name)) return binCache.get(name) ?? null;
  let found: string | null = null;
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
  binCache.set(name, found);
  return found;
}

function runBin(bin: string, args: string[], timeoutMs = 2500): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      const out = String(stdout ?? '').trim();
      const errText = String(stderr ?? '').trim();
      if (err) {
        const code = (err as NodeJS.ErrnoException & { code?: number | string }).code;
        resolve({ ok: false, stdout: out, stderr: errText || (typeof code === 'string' ? code : err.message) });
        return;
      }
      resolve({ ok: true, stdout: out, stderr: errText });
    });
  });
}

function clampInt(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0.5;
  return Math.min(1, Math.max(0, n));
}

function swayQuote(token: string): string {
  return /^[A-Za-z0-9_.:-]+$/.test(token) ? token : `"${token.replace(/"/g, '\\"')}"`;
}

const SWAY_BUTTON_TOKENS: Record<PointerButton, string> = {
  left: 'button1',
  middle: 'button2',
  right: 'button3',
  wheel_up: 'button4',
  wheel_down: 'button5',
  wheel_left: 'button6',
  wheel_right: 'button7',
};

const XDOTOOL_BUTTONS: Record<PointerButton, number> = {
  left: 1,
  middle: 2,
  right: 3,
  wheel_up: 4,
  wheel_down: 5,
  wheel_left: 6,
  wheel_right: 7,
};

function unionOutputs(outputs: PointerOutput[]): PointerBounds | null {
  const usable = outputs.filter((o) => o.width > 0 && o.height > 0);
  if (!usable.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const o of usable) {
    minX = Math.min(minX, o.x);
    minY = Math.min(minY, o.y);
    maxX = Math.max(maxX, o.x + o.width);
    maxY = Math.max(maxY, o.y + o.height);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}

let capsCache: { at: number; value: PointerCapabilities } | null = null;
let capsInFlight: Promise<PointerCapabilities> | null = null;

async function probeCapabilities(): Promise<PointerCapabilities> {
  const notes: string[] = [];
  const swaySocket = getSwaySocketPath();
  const swaymsgBin = findBin('swaymsg');
  const xdotoolBin = findBin('xdotool');

  const baseSupports = { move: false, click: false, drag: false, scroll: false, horizontalScroll: false };

  if (swaySocket || swaymsgBin) {
    const backend: PointerBackend = swaySocket ? 'sway-ipc' : 'swaymsg';
    let seat = 'seat0';
    let outputs: PointerOutput[] = [];
    let cursorCommands = false;

    if (backend === 'sway-ipc') {
      const seats = await swayGetSeatNames();
      if (seats.length) seat = seats[0];
      const rawOutputs = await swayGetOutputs();
      outputs = rawOutputs
        .filter((o) => o.active !== false)
        .map((o) => ({
          name: o.name,
          x: o.rect.x,
          y: o.rect.y,
          width: o.rect.width,
          height: o.rect.height,
          primary: Boolean(o.primary),
        }));
      const probe = await swayRunCommand(`seat ${swayQuote(seat)} cursor move 0 0`);
      cursorCommands = probe.ok;
      if (!probe.ok) {
        notes.push(
          'This compositor does not accept the Sway 1.12+ cursor command; update sway or install xdotool/ydotool for pointer control.'
        );
      }
    } else if (swaymsgBin) {
      const seatsRes = await runBin(swaymsgBin, ['-t', 'get_seats', '-r']);
      if (seatsRes.ok) {
        try {
          const seats = JSON.parse(seatsRes.stdout) as Array<{ name?: string }>;
          const first = seats.find((s) => typeof s.name === 'string');
          if (first?.name) seat = first.name;
        } catch {
          // keep seat0
        }
      }
      const outRes = await runBin(swaymsgBin, ['-t', 'get_outputs', '-r']);
      if (outRes.ok) {
        try {
          const raw = JSON.parse(outRes.stdout) as Array<{
            name?: string;
            active?: boolean;
            primary?: boolean;
            rect?: { x: number; y: number; width: number; height: number };
          }>;
          outputs = raw
            .filter((o) => o.active !== false && o.rect && o.rect.width > 0 && o.rect.height > 0)
            .map((o) => ({
              name: String(o.name || 'output'),
              x: Math.round(o.rect!.x),
              y: Math.round(o.rect!.y),
              width: Math.round(o.rect!.width),
              height: Math.round(o.rect!.height),
              primary: Boolean(o.primary),
            }));
        } catch {
          // ignore
        }
      }
      const probe = await runBin(swaymsgBin, ['seat', seat, 'cursor', 'move', '0', '0']);
      cursorCommands = probe.ok && !probe.stdout.includes('"success": false');
      if (!cursorCommands) {
        notes.push(
          'This compositor does not accept the Sway 1.12+ cursor command; update sway or install xdotool/ydotool for pointer control.'
        );
      }
    }

    const bounds = unionOutputs(outputs);
    const available = cursorCommands;
    if (available) {
      notes.push(
        backend === 'sway-ipc'
          ? `Real OS pointer via persistent Sway IPC (seat ${seat}).`
          : `Real OS pointer via swaymsg (seat ${seat}).`
      );
    }
    return {
      available,
      backend: available ? backend : xdotoolBin && process.env.DISPLAY ? 'xdotool' : 'none',
      cursorCommands,
      seat,
      outputs,
      desktopBounds: bounds,
      supports: available
        ? { move: true, click: true, drag: true, scroll: true, horizontalScroll: true }
        : baseSupports,
      notes: available ? notes : [...notes, ...(await xdotoolCapabilitiesNote(xdotoolBin))],
    };
  }

  if (xdotoolBin && process.env.DISPLAY) {
    let width = 1920;
    let height = 1080;
    const geo = await runBin(xdotoolBin, ['getdisplaygeometry']);
    if (geo.ok) {
      const parts = geo.stdout.trim().split(/\s+/).map((n) => Number(n));
      if (parts.length >= 2 && parts[0] > 0 && parts[1] > 0) {
        width = Math.round(parts[0]);
        height = Math.round(parts[1]);
      }
    }
    const outputs: PointerOutput[] = [{ name: 'display', x: 0, y: 0, width, height, primary: true }];
    notes.push('Real OS pointer via xdotool (X11).');
    return {
      available: true,
      backend: 'xdotool',
      cursorCommands: true,
      seat: '',
      outputs,
      desktopBounds: unionOutputs(outputs),
      supports: { move: true, click: true, drag: true, scroll: true, horizontalScroll: true },
      notes,
    };
  }

  notes.push(
    swaySocket
      ? 'Sway IPC socket found, but cursor commands are unavailable on this compositor version.'
      : 'No pointer backend found. Sway 1.12+ (swaymsg seat <seat> cursor set x y) or xdotool on X11 is required.'
  );
  return {
    available: false,
    backend: 'none',
    cursorCommands: false,
    seat: 'seat0',
    outputs: [],
    desktopBounds: null,
    supports: baseSupports,
    notes,
  };
}

async function xdotoolCapabilitiesNote(xdotoolBin: string | null): Promise<string[]> {
  const notes: string[] = [];
  if (!process.env.DISPLAY) notes.push('No DISPLAY for X11 xdotool fallback.');
  if (!xdotoolBin) notes.push('xdotool is not installed.');
  if (xdotoolBin && process.env.DISPLAY) notes.push('Falling back to xdotool (X11).');
  return notes;
}

export async function getPointerCapabilities(force = false): Promise<PointerCapabilities> {
  if (!force && capsCache && Date.now() - capsCache.at < 8000) {
    return capsCache.value;
  }
  if (!force && capsInFlight) return capsInFlight;
  capsInFlight = probeCapabilities()
    .then((value) => {
      capsCache = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      capsInFlight = null;
    });
  return capsInFlight;
}

// ---------------------------------------------------------------------------
// Command execution
// ---------------------------------------------------------------------------

async function sendCommand(cmd: string): Promise<{ ok: boolean; message: string }> {
  const res = await swayRunCommand(cmd);
  return { ok: res.ok, message: res.ok ? 'ok' : res.message };
}

async function swaymsg(args: string[]): Promise<{ ok: boolean; message: string }> {
  const bin = findBin('swaymsg');
  if (!bin) return { ok: false, message: 'swaymsg is not available.' };
  const res = await runBin(bin, args);
  if (!res.ok) {
    let msg = res.stderr || 'swaymsg failed.';
    try {
      const parsed = JSON.parse(res.stdout) as Array<{ error?: string; parse_error?: boolean }>;
      const first = parsed.find((p) => p.error || p.parse_error);
      if (first) msg = first.error || 'Sway rejected the cursor command.';
    } catch {
      // ignore
    }
    return { ok: false, message: msg };
  }
  if (res.stdout.includes('"success": false')) {
    try {
      const parsed = JSON.parse(res.stdout) as Array<{ error?: string; parse_error?: boolean }>;
      const first = parsed.find((p) => p.error || p.parse_error);
      return { ok: false, message: first?.error || 'Sway rejected the pointer command.' };
    } catch {
      return { ok: false, message: 'Sway rejected the pointer command.' };
    }
  }
  return { ok: true, message: 'ok' };
}

interface PressedState {
  button: PointerButton;
  timer: NodeJS.Timeout;
}

let pressedState: PressedState | null = null;
const AUTO_RELEASE_MS = 15000;

async function backendPress(caps: PointerCapabilities, button: PointerButton): Promise<{ ok: boolean; message: string }> {
  if (caps.backend === 'sway-ipc' || caps.backend === 'swaymsg') {
    const token = SWAY_BUTTON_TOKENS[button];
    if (caps.backend === 'sway-ipc') {
      return sendCommand(`seat ${swayQuote(caps.seat)} cursor press ${token}`);
    }
    return swaymsg(['seat', caps.seat, 'cursor', 'press', token]);
  }
  if (caps.backend === 'xdotool') {
    const bin = findBin('xdotool');
    if (!bin) return { ok: false, message: 'xdotool is not installed.' };
    const res = await runBin(bin, ['mousedown', String(XDOTOOL_BUTTONS[button])]);
    return { ok: res.ok, message: res.ok ? 'ok' : res.stderr || 'xdotool mousedown failed.' };
  }
  return { ok: false, message: 'No OS pointer backend is available.' };
}

async function backendRelease(caps: PointerCapabilities, button: PointerButton): Promise<{ ok: boolean; message: string }> {
  if (caps.backend === 'sway-ipc' || caps.backend === 'swaymsg') {
    const token = SWAY_BUTTON_TOKENS[button];
    if (caps.backend === 'sway-ipc') {
      return sendCommand(`seat ${swayQuote(caps.seat)} cursor release ${token}`);
    }
    return swaymsg(['seat', caps.seat, 'cursor', 'release', token]);
  }
  if (caps.backend === 'xdotool') {
    const bin = findBin('xdotool');
    if (!bin) return { ok: false, message: 'xdotool is not installed.' };
    const res = await runBin(bin, ['mouseup', String(XDOTOOL_BUTTONS[button])]);
    return { ok: res.ok, message: res.ok ? 'ok' : res.stderr || 'xdotool mouseup failed.' };
  }
  return { ok: false, message: 'No OS pointer backend is available.' };
}

function clearPressedState(): void {
  if (pressedState) {
    clearTimeout(pressedState.timer);
    pressedState = null;
  }
}

export async function pointerMoveNormalized(nx: number, ny: number): Promise<PointerResult> {
  const caps = await getPointerCapabilities();
  if (!caps.available || !caps.desktopBounds) {
    return { ok: false, message: caps.notes[0] || 'No OS pointer backend is available.' };
  }
  const bounds = caps.desktopBounds;
  const x = clampInt(bounds.x + clamp01(nx) * Math.max(1, bounds.width - 1), bounds.x, bounds.x + bounds.width - 1);
  const y = clampInt(bounds.y + clamp01(ny) * Math.max(1, bounds.height - 1), bounds.y, bounds.y + bounds.height - 1);

  if (caps.backend === 'sway-ipc') {
    const res = await sendCommand(`seat ${swayQuote(caps.seat)} cursor set ${x} ${y}`);
    return { ok: res.ok, message: res.ok ? `Pointer moved to ${x},${y}.` : res.message, data: { x, y } };
  }
  if (caps.backend === 'swaymsg') {
    const res = await swaymsg(['seat', caps.seat, 'cursor', 'set', String(x), String(y)]);
    return { ok: res.ok, message: res.ok ? `Pointer moved to ${x},${y}.` : res.message, data: { x, y } };
  }
  if (caps.backend === 'xdotool') {
    const bin = findBin('xdotool');
    if (!bin) return { ok: false, message: 'xdotool is not installed.' };
    const res = await runBin(bin, ['mousemove', String(x), String(y)]);
    return { ok: res.ok, message: res.ok ? `Pointer moved to ${x},${y}.` : res.stderr || 'xdotool failed.', data: { x, y } };
  }
  return { ok: false, message: 'No OS pointer backend is available.' };
}

export async function pointerMoveRelative(dx: number, dy: number): Promise<PointerResult> {
  const caps = await getPointerCapabilities();
  if (!caps.available) return { ok: false, message: caps.notes[0] || 'No OS pointer backend is available.' };
  const rx = clampInt(Number.isFinite(dx) ? dx : 0, -4000, 4000);
  const ry = clampInt(Number.isFinite(dy) ? dy : 0, -4000, 4000);
  if (caps.backend === 'sway-ipc') {
    const res = await sendCommand(`seat ${swayQuote(caps.seat)} cursor move ${rx} ${ry}`);
    return { ok: res.ok, message: res.ok ? `Pointer moved by ${rx},${ry}.` : res.message, data: { dx: rx, dy: ry } };
  }
  if (caps.backend === 'swaymsg') {
    const res = await swaymsg(['seat', caps.seat, 'cursor', 'move', String(rx), String(ry)]);
    return { ok: res.ok, message: res.ok ? `Pointer moved by ${rx},${ry}.` : res.message, data: { dx: rx, dy: ry } };
  }
  if (caps.backend === 'xdotool') {
    const bin = findBin('xdotool');
    if (!bin) return { ok: false, message: 'xdotool is not installed.' };
    const res = await runBin(bin, ['mousemove_relative', '--', String(rx), String(ry)]);
    return { ok: res.ok, message: res.ok ? `Pointer moved by ${rx},${ry}.` : res.stderr || 'xdotool failed.' };
  }
  return { ok: false, message: 'No OS pointer backend is available.' };
}

export async function pointerPress(button: PointerButton = 'left'): Promise<PointerResult> {
  const caps = await getPointerCapabilities();
  if (!caps.available) return { ok: false, message: caps.notes[0] || 'No OS pointer backend is available.' };
  if (pressedState) {
    if (pressedState.button === button) {
      return { ok: true, message: `Button ${button} already held.`, data: { button, alreadyPressed: true } };
    }
    const prev = pressedState.button;
    clearPressedState();
    await backendRelease(caps, prev);
  }
  const res = await backendPress(caps, button);
  if (!res.ok) return { ok: false, message: res.message };
  const timer = setTimeout(() => {
    void pointerRelease(button);
  }, AUTO_RELEASE_MS);
  if (typeof timer.unref === 'function') timer.unref();
  pressedState = { button, timer };
  return { ok: true, message: `Button ${button} pressed.`, data: { button } };
}

export async function pointerRelease(button?: PointerButton): Promise<PointerResult> {
  if (!pressedState) {
    return { ok: true, message: 'No pointer button is held.', data: { released: false } };
  }
  if (button && pressedState.button !== button) {
    return { ok: true, message: `Button ${button} is not held.`, data: { released: false } };
  }
  const held = pressedState.button;
  clearPressedState();
  const caps = await getPointerCapabilities();
  if (!caps.available) return { ok: false, message: 'No OS pointer backend is available.' };
  const res = await backendRelease(caps, held);
  return {
    ok: res.ok,
    message: res.ok ? `Button ${held} released.` : res.message,
    data: { released: res.ok, button: held },
  };
}

export async function pointerReleaseAll(): Promise<PointerResult> {
  if (!pressedState) return { ok: true, message: 'No pointer button is held.', data: { released: false } };
  return pointerRelease();
}

export async function pointerClick(button: PointerButton = 'left', clicks = 1): Promise<PointerResult> {
  const caps = await getPointerCapabilities();
  if (!caps.available) return { ok: false, message: caps.notes[0] || 'No OS pointer backend is available.' };
  const count = clampInt(clicks, 1, 3);
  if (pressedState) await pointerReleaseAll();

  for (let i = 0; i < count; i++) {
    if (caps.backend === 'sway-ipc' || caps.backend === 'swaymsg') {
      const token = SWAY_BUTTON_TOKENS[button];
      const pressRes =
        caps.backend === 'sway-ipc'
          ? await sendCommand(`seat ${swayQuote(caps.seat)} cursor press ${token}`)
          : await swaymsg(['seat', caps.seat, 'cursor', 'press', token]);
      if (!pressRes.ok) return { ok: false, message: pressRes.message };
      const releaseRes =
        caps.backend === 'sway-ipc'
          ? await sendCommand(`seat ${swayQuote(caps.seat)} cursor release ${token}`)
          : await swaymsg(['seat', caps.seat, 'cursor', 'release', token]);
      if (!releaseRes.ok) {
        // Best-effort release to avoid leaving a button stuck.
        if (caps.backend === 'sway-ipc') {
          await sendCommand(`seat ${swayQuote(caps.seat)} cursor release ${token}`);
        } else {
          await swaymsg(['seat', caps.seat, 'cursor', 'release', token]);
        }
        return { ok: false, message: releaseRes.message };
      }
    } else if (caps.backend === 'xdotool') {
      const bin = findBin('xdotool');
      if (!bin) return { ok: false, message: 'xdotool is not installed.' };
      const res = await runBin(bin, ['click', String(XDOTOOL_BUTTONS[button])]);
      if (!res.ok) return { ok: false, message: res.stderr || 'xdotool click failed.' };
    } else {
      return { ok: false, message: 'No OS pointer backend is available.' };
    }
  }
  return { ok: true, message: `Clicked ${button}${count > 1 ? ` ×${count}` : ''}.`, data: { button, clicks: count } };
}

export async function pointerScroll(direction: 'up' | 'down' | 'left' | 'right', steps = 1): Promise<PointerResult> {
  const caps = await getPointerCapabilities();
  if (!caps.available) return { ok: false, message: caps.notes[0] || 'No OS pointer backend is available.' };
  if ((direction === 'left' || direction === 'right') && !caps.supports.horizontalScroll) {
    return { ok: false, message: 'Horizontal scrolling is not supported by this pointer backend.' };
  }
  const button: PointerButton =
    direction === 'up' ? 'wheel_up' : direction === 'down' ? 'wheel_down' : direction === 'left' ? 'wheel_left' : 'wheel_right';
  const count = clampInt(steps, 1, 12);
  for (let i = 0; i < count; i++) {
    if (caps.backend === 'xdotool') {
      const bin = findBin('xdotool');
      if (!bin) return { ok: false, message: 'xdotool is not installed.' };
      const res = await runBin(bin, ['click', String(XDOTOOL_BUTTONS[button])]);
      if (!res.ok) return { ok: false, message: res.stderr || 'xdotool scroll failed.' };
    } else {
      const token = SWAY_BUTTON_TOKENS[button];
      const pressRes =
        caps.backend === 'sway-ipc'
          ? await sendCommand(`seat ${swayQuote(caps.seat)} cursor press ${token}`)
          : await swaymsg(['seat', caps.seat, 'cursor', 'press', token]);
      if (!pressRes.ok) return { ok: false, message: pressRes.message };
      const releaseRes =
        caps.backend === 'sway-ipc'
          ? await sendCommand(`seat ${swayQuote(caps.seat)} cursor release ${token}`)
          : await swaymsg(['seat', caps.seat, 'cursor', 'release', token]);
      if (!releaseRes.ok) return { ok: false, message: releaseRes.message };
    }
  }
  return { ok: true, message: `Scrolled ${direction} ×${count}.`, data: { direction, steps: count } };
}
