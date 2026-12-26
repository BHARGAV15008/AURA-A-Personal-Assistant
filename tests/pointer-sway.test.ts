import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  getSwaySocketPath,
  resetSwayIpcClient,
  swayGetOutputs,
  swayGetSeatNames,
  swayRequest,
  swayRunCommand,
  SWAY_IPC,
} from '../src/lib/sway-ipc';
import {
  getPointerCapabilities,
  pointerClick,
  pointerMoveNormalized,
  pointerMoveRelative,
  pointerPress,
  pointerRelease,
  pointerReleaseAll,
  pointerScroll,
} from '../src/lib/pointer';

const MAGIC = Buffer.from('i3-ipc', 'ascii');

function frame(payload: unknown, type: number): Buffer {
  const payloadBuf = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.alloc(14);
  MAGIC.copy(header, 0);
  header.writeUInt32LE(payloadBuf.length, 6);
  header.writeUInt32LE(type, 10);
  return Buffer.concat([header, payloadBuf]);
}

let socketDir = '';
let socketPath = '';
let server: net.Server;
let commands: string[] = [];
const originalSwaySock = process.env.SWAYSOCK;
const originalI3Sock = process.env.I3SOCK;

beforeAll(async () => {
  socketDir = fs.mkdtempSync(path.join('/tmp', 'aura-sway-'));
  socketPath = path.join(socketDir, 'ipc.sock');
  commands = [];

  server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 14) {
        if (!buffer.subarray(0, 6).equals(MAGIC)) {
          socket.destroy();
          return;
        }
        const len = buffer.readUInt32LE(6);
        const type = buffer.readUInt32LE(10);
        if (buffer.length < 14 + len) return;
        const payload = buffer.subarray(14, 14 + len).toString('utf8');
        buffer = buffer.subarray(14 + len);

        if (type === SWAY_IPC.GET_SEATS) {
          socket.write(
            frame(
              [
                { name: 'seat1', focus: 0 },
                { name: 'seat0', focus: 1 },
              ],
              type
            )
          );
        } else if (type === SWAY_IPC.GET_OUTPUTS) {
          socket.write(
            frame(
              [
                { name: 'eDP-1', active: true, primary: true, rect: { x: 0, y: 0, width: 1920, height: 1080 } },
                {
                  name: 'HDMI-A-1',
                  active: false,
                  primary: false,
                  rect: { x: 1920.4, y: 0.2, width: 1920, height: 1080 },
                },
              ],
              type
            )
          );
        } else if (type === SWAY_IPC.RUN_COMMAND) {
          commands.push(payload);
          if (payload.includes('NoSuchSeat')) {
            socket.write(frame([{ success: false, error: 'No such seat' }], type));
          } else if (payload.includes('BAD_SYNTAX')) {
            socket.write(frame([{ success: false, parse_error: true }], type));
          } else {
            socket.write(frame([{ success: true }], type));
          }
        } else if (type === SWAY_IPC.GET_VERSION) {
          socket.write(frame({ major: 1, minor: 12, patch: 0 }, type));
        }
        // Any other type (e.g. 999) intentionally receives no reply to test timeouts.
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(socketPath, resolve));
  process.env.SWAYSOCK = socketPath;
  delete process.env.I3SOCK;
});

afterEach(async () => {
  await pointerReleaseAll();
  resetSwayIpcClient();
  commands = [];
});

afterAll(async () => {
  resetSwayIpcClient();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (originalSwaySock === undefined) delete process.env.SWAYSOCK;
  else process.env.SWAYSOCK = originalSwaySock;
  if (originalI3Sock === undefined) delete process.env.I3SOCK;
  else process.env.I3SOCK = originalI3Sock;
  try {
    fs.rmSync(socketDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
});

describe('Sway IPC client', () => {
  it('discovers the socket from SWAYSOCK and speaks the length-prefixed protocol', async () => {
    expect(getSwaySocketPath()).toBe(socketPath);
    const version = await swayRequest(SWAY_IPC.GET_VERSION);
    expect(version).toEqual({ major: 1, minor: 12, patch: 0 });

    const outputs = await swayGetOutputs();
    expect(outputs).toEqual([
      { name: 'eDP-1', active: true, primary: true, rect: { x: 0, y: 0, width: 1920, height: 1080 } },
      { name: 'HDMI-A-1', active: false, primary: false, rect: { x: 1920, y: 0, width: 1920, height: 1080 } },
    ]);

    const seats = await swayGetSeatNames();
    expect(seats).toEqual(['seat0', 'seat1']);
  });

  it('maps successful and failing commands and times out unanswered requests', async () => {
    const ok = await swayRunCommand('seat seat0 cursor move 1 1');
    expect(ok.ok).toBe(true);
    expect(ok.message).toBe('ok');

    const failed = await swayRunCommand('seat NoSuchSeat cursor press button1');
    expect(failed.ok).toBe(false);
    expect(failed.message).toBe('No such seat');

    const parseError = await swayRunCommand('BAD_SYNTAX');
    expect(parseError.ok).toBe(false);
    expect(parseError.message).toContain('syntax');

    await expect(swayRequest(999, '', 80)).rejects.toThrow(/timed out/i);

    // The connection remains usable after a timed-out request.
    expect((await swayRunCommand('seat seat0 cursor move 2 2')).ok).toBe(true);
  });
});

describe('Pointer backend on Sway IPC', () => {
  it('detects Sway 1.12 cursor commands, active outputs and desktop bounds', async () => {
    const caps = await getPointerCapabilities(true);
    expect(caps.available).toBe(true);
    expect(caps.backend).toBe('sway-ipc');
    expect(caps.seat).toBe('seat0');
    expect(caps.cursorCommands).toBe(true);
    expect(caps.outputs).toEqual([
      { name: 'eDP-1', x: 0, y: 0, width: 1920, height: 1080, primary: true },
    ]);
    expect(caps.desktopBounds).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
    expect(caps.supports).toEqual({
      move: true,
      click: true,
      drag: true,
      scroll: true,
      horizontalScroll: true,
    });
    expect(caps.notes.some((n) => n.includes('persistent Sway IPC'))).toBe(true);
  });

  it('moves, clicks, drags, scrolls and releases through the cursor commands', async () => {
    const caps = await getPointerCapabilities(true);
    expect(caps.available).toBe(true);
    commands = [];

    const move = await pointerMoveNormalized(0.5, 0.5);
    expect(move.ok).toBe(true);
    expect(move.data).toEqual({ x: 960, y: 540 });
    expect(commands).toEqual(['seat seat0 cursor set 960 540']);

    commands = [];
    const clamped = await pointerMoveNormalized(-5, 2);
    expect(clamped.data).toEqual({ x: 0, y: 1079 });
    const rel = await pointerMoveRelative(10, -5);
    expect(rel.ok).toBe(true);
    expect(commands).toEqual(['seat seat0 cursor set 0 1079', 'seat seat0 cursor move 10 -5']);

    commands = [];
    const click = await pointerClick('right', 2);
    expect(click.ok).toBe(true);
    expect(click.data).toEqual({ button: 'right', clicks: 2 });
    expect(commands).toEqual([
      'seat seat0 cursor press button3',
      'seat seat0 cursor release button3',
      'seat seat0 cursor press button3',
      'seat seat0 cursor release button3',
    ]);

    commands = [];
    const scroll = await pointerScroll('down', 2);
    expect(scroll.ok).toBe(true);
    expect(scroll.data).toEqual({ direction: 'down', steps: 2 });
    expect(commands).toEqual([
      'seat seat0 cursor press button5',
      'seat seat0 cursor release button5',
      'seat seat0 cursor press button5',
      'seat seat0 cursor release button5',
    ]);

    commands = [];
    const press = await pointerPress('left');
    expect(press.ok).toBe(true);
    expect(press.data).toEqual({ button: 'left' });
    expect(commands).toEqual(['seat seat0 cursor press button1']);

    // Pressing the same button again is idempotent.
    const repeat = await pointerPress('left');
    expect(repeat.data).toEqual({ button: 'left', alreadyPressed: true });
    expect(commands.length).toBe(1);

    // Pressing another button releases the previous hold first.
    const other = await pointerPress('right');
    expect(other.ok).toBe(true);
    expect(commands).toEqual([
      'seat seat0 cursor press button1',
      'seat seat0 cursor release button1',
      'seat seat0 cursor press button3',
    ]);

    // Releasing a different button is a no-op; release-all releases right.
    const wrongRelease = await pointerRelease('left');
    expect(wrongRelease.data).toEqual({ released: false });
    const released = await pointerReleaseAll();
    expect(released.ok).toBe(true);
    expect(released.data).toEqual({ released: true, button: 'right' });
    expect(commands[commands.length - 1]).toBe('seat seat0 cursor release button3');

    // Nothing held anymore.
    const noop = await pointerRelease();
    expect(noop.ok).toBe(true);
    expect(noop.data).toEqual({ released: false });
  });

});
