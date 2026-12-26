import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

let binDir = '';
let logFile = '';
const originalPath = process.env.PATH;
const originalDisplay = process.env.DISPLAY;

function writeFakeBin(name: string, script: string): void {
  const file = path.join(binDir, name);
  fs.writeFileSync(file, script, { mode: 0o755 });
}

function readLog(): string[] {
  if (!fs.existsSync(logFile)) return [];
  return fs
    .readFileSync(logFile, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

async function loadPointerWithNoSwaySocket() {
  vi.resetModules();
  vi.doMock('../src/lib/sway-ipc', () => ({
    getSwaySocketPath: () => null,
    getSwayIpcClient: () => null,
    resetSwayIpcClient: () => {},
    swayGetOutputs: async () => [],
    swayGetSeatNames: async () => [],
    swayRunCommand: async () => ({ ok: false, message: 'No Sway IPC socket found.' }),
    swayRequest: async () => {
      throw new Error('No Sway IPC socket found.');
    },
    SWAY_IPC: {
      RUN_COMMAND: 0,
      GET_WORKSPACES: 1,
      GET_OUTPUTS: 3,
      GET_TREE: 4,
      GET_VERSION: 7,
      GET_INPUTS: 100,
      GET_SEATS: 101,
    },
    SwayIpcClient: class {},
  }));
  return import('../src/lib/pointer');
}

describe('Pointer backend fallbacks', () => {
  afterEach(() => {
    vi.doUnmock('../src/lib/sway-ipc');
    vi.resetModules();
    process.env.PATH = originalPath;
    if (originalDisplay === undefined) delete process.env.DISPLAY;
    else process.env.DISPLAY = originalDisplay;
  });

  afterAll(() => {
    if (binDir) {
      try {
        fs.rmSync(binDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  });

  function setupBinDir(): void {
    binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-pointer-bin-'));
    logFile = path.join(binDir, 'calls.log');
    process.env.PATH = binDir;
    process.env.FAKE_BIN_LOG = logFile;
  }

  it('reports explicit unavailability when no backend binary or socket exists', async () => {
    // Empty PATH => no swaymsg, no xdotool. No socket via the mocked sway-ipc module.
    binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-pointer-bin-'));
    process.env.PATH = binDir;
    delete process.env.DISPLAY;

    const pointer = await loadPointerWithNoSwaySocket();
    const caps = await pointer.getPointerCapabilities(true);
    expect(caps.available).toBe(false);
    expect(caps.backend).toBe('none');
    expect(caps.cursorCommands).toBe(false);
    expect(caps.desktopBounds).toBeNull();
    expect(caps.notes.length).toBeGreaterThan(0);

    const move = await pointer.pointerMoveNormalized(0.5, 0.5);
    expect(move.ok).toBe(false);
    const click = await pointer.pointerClick('left', 1);
    expect(click.ok).toBe(false);
    const scroll = await pointer.pointerScroll('up', 1);
    expect(scroll.ok).toBe(false);
    const press = await pointer.pointerPress('left');
    expect(press.ok).toBe(false);
  });

  it('falls back to swaymsg when the Sway IPC socket is unavailable', async () => {
    setupBinDir();
    delete process.env.DISPLAY;
    writeFakeBin(
      'swaymsg',
      `#!/bin/sh
echo "$@" >> "$FAKE_BIN_LOG"
case "$*" in
  *get_seats*) echo '[{"name":"seat9","focus":1}]' ;;
  *get_outputs*) echo '[{"name":"DP-1","active":true,"primary":true,"rect":{"x":0,"y":0,"width":1000,"height":500}}]' ;;
  *) echo '[{"success":true}]' ;;
esac
`
    );

    const pointer = await loadPointerWithNoSwaySocket();
    const caps = await pointer.getPointerCapabilities(true);
    expect(caps.available).toBe(true);
    expect(caps.backend).toBe('swaymsg');
    expect(caps.seat).toBe('seat9');
    expect(caps.outputs).toEqual([{ name: 'DP-1', x: 0, y: 0, width: 1000, height: 500, primary: true }]);
    expect(caps.desktopBounds).toEqual({ x: 0, y: 0, width: 1000, height: 500 });
    expect(caps.supports.move).toBe(true);

    const move = await pointer.pointerMoveNormalized(0.25, 0.5);
    expect(move.ok).toBe(true);
    expect(move.data).toEqual({ x: 250, y: 250 });
    const click = await pointer.pointerClick('right', 1);
    expect(click.ok).toBe(true);

    const calls = readLog();
    expect(calls).toContain('seat seat9 cursor set 250 250');
    expect(calls).toContain('seat seat9 cursor press button3');
    expect(calls).toContain('seat seat9 cursor release button3');
  });

  it('falls back to xdotool on X11 and maps geometry, clicks and scroll buttons', async () => {
    setupBinDir();
    process.env.DISPLAY = ':99';
    writeFakeBin(
      'xdotool',
      `#!/bin/sh
echo "$@" >> "$FAKE_BIN_LOG"
case "$*" in
  getdisplaygeometry) echo "3840 2160" ;;
  *) exit 0 ;;
esac
`
    );

    const pointer = await loadPointerWithNoSwaySocket();
    const caps = await pointer.getPointerCapabilities(true);
    expect(caps.available).toBe(true);
    expect(caps.backend).toBe('xdotool');
    expect(caps.desktopBounds).toEqual({ x: 0, y: 0, width: 3840, height: 2160 });
    expect(caps.notes.some((n) => n.includes('xdotool'))).toBe(true);

    const move = await pointer.pointerMoveNormalized(1, 1);
    expect(move.ok).toBe(true);
    expect(move.data).toEqual({ x: 3839, y: 2159 });
    const rel = await pointer.pointerMoveRelative(-25, 15);
    expect(rel.ok).toBe(true);

    const click = await pointer.pointerClick('left', 2);
    expect(click.ok).toBe(true);
    const press = await pointer.pointerPress('left');
    expect(press.ok).toBe(true);
    const release = await pointer.pointerReleaseAll();
    expect(release.ok).toBe(true);
    const scroll = await pointer.pointerScroll('down', 2);
    expect(scroll.ok).toBe(true);
    const hscroll = await pointer.pointerScroll('left', 1);
    expect(hscroll.ok).toBe(true);

    const calls = readLog();
    expect(calls).toContain('mousemove 3839 2159');
    expect(calls).toContain('mousemove_relative -- -25 15');
    expect(calls.filter((c) => c === 'click 1').length).toBe(2);
    expect(calls).toContain('mousedown 1');
    expect(calls).toContain('mouseup 1');
    expect(calls.filter((c) => c === 'click 5').length).toBe(2);
    expect(calls).toContain('click 6');
  });
});
