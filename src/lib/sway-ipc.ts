import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

/**
 * Minimal persistent Sway/i3 IPC client.
 *
 * Uses a single Unix-socket connection and length-prefixed frames:
 *   "i3-ipc" + uint32LE payload length + uint32LE message type + JSON payload
 *
 * Persistent IPC avoids spawning `swaymsg` for every pointer frame, which makes
 * real-time cursor movement smooth (the API route can send 30+ updates/sec).
 */

export const SWAY_IPC = {
  RUN_COMMAND: 0,
  GET_WORKSPACES: 1,
  GET_OUTPUTS: 3,
  GET_TREE: 4,
  GET_VERSION: 7,
  GET_INPUTS: 100,
  GET_SEATS: 101,
} as const;

const MAGIC = Buffer.from('i3-ipc', 'ascii');
const HEADER_LEN = 14;

export function getSwaySocketPath(): string | null {
  const candidates: string[] = [];
  if (process.env.SWAYSOCK) candidates.push(process.env.SWAYSOCK);
  if (process.env.I3SOCK) candidates.push(process.env.I3SOCK);

  // Auto-discover the user's sway IPC socket when the server env lacked SWAYSOCK.
  try {
    const runtimeDir = `/run/user/${typeof process.getuid === 'function' ? process.getuid() : os.userInfo().uid}`;
    const entries = fs.readdirSync(runtimeDir);
    const found = entries
      .filter((name) => /^sway-ipc\.\d+\.\d+\.sock$/.test(name) || /^i3\/ipc-socket/.test(name))
      .map((name) => path.join(runtimeDir, name));
    candidates.push(...found);
  } catch {
    // no runtime dir or permission denied
  }

  for (const candidate of candidates) {
    try {
      if (candidate && fs.statSync(candidate).isSocket()) return candidate;
    } catch {
      // keep looking
    }
  }
  return null;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface SwayReply {
  type: number;
  payload: unknown;
}

export class SwayIpcClient {
  private socketPath: string;
  private socket: net.Socket | null = null;
  private connecting: Promise<void> | null = null;
  private buffer = Buffer.alloc(0);
  private queue: PendingRequest[] = [];

  constructor(socketPath: string) {
    this.socketPath = socketPath;
  }

  private async ensureConnected(): Promise<void> {
    if (this.socket && !this.socket.destroyed) return;
    if (this.connecting) return this.connecting;
    this.connecting = new Promise<void>((resolve, reject) => {
      const socket = net.createConnection(this.socketPath);
      let settled = false;
      const onConnect = () => {
        if (settled) return;
        settled = true;
        socket.setNoDelay(true);
        this.socket = socket;
        socket.on('data', (chunk) => this.onData(chunk));
        socket.on('error', (err) => this.onError(err));
        socket.on('close', () => this.onClose());
        resolve();
      };
      const onError = (err: Error) => {
        if (settled) return;
        settled = true;
        reject(err);
      };
      socket.once('connect', onConnect);
      socket.once('error', onError);
    }).finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private onData(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= HEADER_LEN) {
      if (!this.buffer.subarray(0, 6).equals(MAGIC)) {
        // Corrupt stream: drop connection and let callers retry.
        this.socket?.destroy();
        return;
      }
      const payloadLen = this.buffer.readUInt32LE(6);
      const type = this.buffer.readUInt32LE(10);
      if (payloadLen > 16 * 1024 * 1024) {
        this.socket?.destroy();
        return;
      }
      if (this.buffer.length < HEADER_LEN + payloadLen) return;
      const payloadText = this.buffer.subarray(HEADER_LEN, HEADER_LEN + payloadLen).toString('utf8');
      this.buffer = this.buffer.subarray(HEADER_LEN + payloadLen);
      let payload: unknown = payloadText;
      try {
        payload = JSON.parse(payloadText);
      } catch {
        // keep raw
      }
      this.resolveNext({ type, payload });
    }
  }

  private resolveNext(reply: SwayReply): void {
    const next = this.queue.shift();
    if (!next) return;
    clearTimeout(next.timer);
    next.resolve(reply.payload);
  }

  private rejectAll(err: Error): void {
    const queue = this.queue;
    this.queue = [];
    for (const item of queue) {
      clearTimeout(item.timer);
      item.reject(err);
    }
  }

  private onError(err: Error): void {
    this.rejectAll(err);
    this.socket = null;
  }

  private onClose(): void {
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.rejectAll(new Error('Sway IPC connection closed.'));
  }

  private writeFrame(type: number, payload: string): void {
    const socket = this.socket;
    if (!socket || socket.destroyed) throw new Error('Sway IPC socket is not connected.');
    const payloadBuf = Buffer.from(payload, 'utf8');
    const header = Buffer.alloc(HEADER_LEN);
    MAGIC.copy(header, 0);
    header.writeUInt32LE(payloadBuf.length, 6);
    header.writeUInt32LE(type, 10);
    socket.write(Buffer.concat([header, payloadBuf]));
  }

  async request(type: number, payload = '', timeoutMs = 1800): Promise<unknown> {
    await this.ensureConnected();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.queue.findIndex((q) => q.timer === timer);
        if (idx >= 0) this.queue.splice(idx, 1);
        reject(new Error('Sway IPC request timed out.'));
      }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      this.queue.push({ resolve, reject, timer });
      try {
        this.writeFrame(type, payload);
      } catch (err) {
        clearTimeout(timer);
        const idx = this.queue.findIndex((q) => q.timer === timer);
        if (idx >= 0) this.queue.splice(idx, 1);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  close(): void {
    this.socket?.destroy();
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.rejectAll(new Error('Sway IPC client closed.'));
  }
}

let client: SwayIpcClient | null = null;
let clientPath = '';

export function getSwayIpcClient(): SwayIpcClient | null {
  const socketPath = getSwaySocketPath();
  if (!socketPath) return null;
  if (!client || clientPath !== socketPath) {
    client?.close();
    client = new SwayIpcClient(socketPath);
    clientPath = socketPath;
  }
  return client;
}

export function resetSwayIpcClient(): void {
  client?.close();
  client = null;
  clientPath = '';
}

export async function swayRequest(type: number, payload = '', timeoutMs = 1800): Promise<unknown> {
  const c = getSwayIpcClient();
  if (!c) throw new Error('No Sway IPC socket found.');
  return c.request(type, payload, timeoutMs);
}

export interface SwayCommandResult {
  ok: boolean;
  message: string;
  raw?: unknown;
}

export async function swayRunCommand(command: string): Promise<SwayCommandResult> {
  try {
    const reply = await swayRequest(SWAY_IPC.RUN_COMMAND, command);
    if (Array.isArray(reply)) {
      for (const item of reply) {
        const r = item as { success?: boolean; error?: string; parse_error?: boolean };
        if (r && r.success === false) {
          return {
            ok: false,
            message: r.error || (r.parse_error ? 'Sway rejected the command syntax.' : 'Sway command failed.'),
            raw: reply,
          };
        }
      }
      return { ok: true, message: 'ok', raw: reply };
    }
    return { ok: true, message: 'ok', raw: reply };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Sway IPC error.' };
  }
}

export async function swayGetOutputs(): Promise<
  Array<{ name: string; active?: boolean; primary?: boolean; rect: { x: number; y: number; width: number; height: number } }>
> {
  try {
    const reply = await swayRequest(SWAY_IPC.GET_OUTPUTS);
    if (!Array.isArray(reply)) return [];
    return reply
      .map((item) => item as { name?: string; active?: boolean; primary?: boolean; rect?: { x: number; y: number; width: number; height: number } })
      .filter((item) => item && item.rect && item.rect.width > 0 && item.rect.height > 0)
      .map((item) => ({
        name: String(item.name || 'unknown'),
        active: item.active,
        primary: item.primary,
        rect: {
          x: Math.round(Number(item.rect?.x) || 0),
          y: Math.round(Number(item.rect?.y) || 0),
          width: Math.round(Number(item.rect?.width) || 0),
          height: Math.round(Number(item.rect?.height) || 0),
        },
      }));
  } catch {
    return [];
  }
}

export async function swayGetSeatNames(): Promise<string[]> {
  try {
    const reply = await swayRequest(SWAY_IPC.GET_SEATS);
    if (!Array.isArray(reply)) return [];
    return reply
      .map((item) => item as { name?: string; focus?: number })
      .filter((item) => item && typeof item.name === 'string')
      .sort((a, b) => (Number(b.focus) || 0) - (Number(a.focus) || 0))
      .map((item) => String(item.name));
  } catch {
    return [];
  }
}
