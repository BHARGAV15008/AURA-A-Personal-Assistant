import { app, BrowserWindow, ipcMain, screen, desktopCapturer, Tray, Menu, nativeImage, globalShortcut, dialog, session } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { startWakeWord, stopWakeWord, onWakeWord, WakeWordStatus } from './wake-word';
import { startAudioCapture, stopAudioCapture, AudioCaptureStatus } from './audio-capture';
import { captureScreen, getScreenSources, ScreenCaptureStatus } from './screen-capture';
import { registerIpcHandlers } from './ipc-handlers';
import { createTray } from './tray';

// Prevent multiple instances
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

// Unpackaged dev runs connect to the Next dev server (or AURA_URL). Packaged
// builds spawn the bundled Next standalone server on a free loopback port.
let appServerUrl = process.env.AURA_URL || 'http://localhost:3000';
let serverProcess: ChildProcess | null = null;

const ALLOWED_PERMISSIONS = new Set([
  'media',
  'display-capture',
  'clipboard-read',
  'clipboard-sanitized-write',
  'fullscreen',
  'notifications',
]);

function isAllowedOrigin(origin: string): boolean {
  try {
    return new URL(origin).origin === new URL(appServerUrl).origin;
  } catch {
    return false;
  }
}

function setupPermissionHandlers(): void {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(isAllowedOrigin(webContents.getURL()) && ALLOWED_PERMISSIONS.has(permission));
  });
  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    return isAllowedOrigin(requestingOrigin) && ALLOWED_PERMISSIONS.has(permission);
  });
}

function resolveIconPath(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'icon.png') : path.join(__dirname, 'icon.png');
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function stopBundledServer(): void {
  if (serverProcess && serverProcess.exitCode === null && !serverProcess.killed) {
    const proc = serverProcess;
    proc.kill('SIGTERM');
    setTimeout(() => {
      if (proc.exitCode === null) proc.kill('SIGKILL');
    }, 2000).unref();
  }
  serverProcess = null;
}

async function waitForServer(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: string | null = null;
  while (Date.now() < deadline) {
    if (serverProcess && serverProcess.exitCode !== null) {
      throw new Error(`Bundled AURA server exited early with code ${serverProcess.exitCode}.`);
    }
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (res.status < 500) return;
      lastError = `HTTP ${res.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(
    `AURA server did not become ready at ${url} within ${Math.round(timeoutMs / 1000)} s${lastError ? ` (${lastError})` : ''}.`
  );
}

async function startBundledServer(): Promise<string> {
  const serverDir = path.join(process.resourcesPath, 'standalone');
  const entry = path.join(serverDir, 'server.js');
  if (!fs.existsSync(entry)) {
    throw new Error('Bundled AURA server is missing from app resources. Rebuild with `npm run electron:build`.');
  }
  const port = await getFreePort();
  const url = `http://127.0.0.1:${port}`;
  const nodeBin = process.env.AURA_NODE_BIN || 'node';
  const userData = app.getPath('userData');
  fs.mkdirSync(path.join(userData, 'data', 'workspace'), { recursive: true });

  // The Next standalone server needs Node.js >= 22.5 (node:sqlite). We spawn
  // the host Node runtime rather than Electron's older embedded Node.
  const spawnState: { error: Error | null } = { error: null };
  serverProcess = spawn(nodeBin, [entry], {
    cwd: userData,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      HOSTNAME: '127.0.0.1',
      AURA_DB_PATH: process.env.AURA_DB_PATH || path.join(userData, 'data', 'aura.db'),
      // Python-backed Cyber/AI-ML arsenal packs ship next to the standalone
      // server as an extra resource; scans stay scoped to the user workspace.
      AURA_ARSENAL_BRIDGE:
        process.env.AURA_ARSENAL_BRIDGE || path.join(process.resourcesPath, 'arsenal', 'bridge.py'),
      AURA_WORKSPACE_ROOT: process.env.AURA_WORKSPACE_ROOT || path.join(userData, 'data', 'workspace'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProcess.once('error', (err) => {
    spawnState.error = err;
  });
  serverProcess.stdout?.on('data', (chunk) => console.log('[aura-server]', String(chunk).trimEnd()));
  serverProcess.stderr?.on('data', (chunk) => console.error('[aura-server]', String(chunk).trimEnd()));
  serverProcess.once('exit', (code) => {
    if (code && code !== 0) console.error(`[aura-server] exited with code ${code}`);
  });

  try {
    await waitForServer(url, 45_000);
    if (spawnState.error) throw spawnState.error;
    return url;
  } catch (err) {
    stopBundledServer();
    const base = err instanceof Error ? err.message : String(err);
    const hint = spawnState.error
      ? ` Could not launch "${nodeBin}" (${spawnState.error.message}). Install Node.js >= 22.5 or set AURA_NODE_BIN.`
      : '';
    throw new Error(`${base}${hint}`);
  }
}

async function resolveAppServerUrl(): Promise<string> {
  if (process.env.AURA_URL) return process.env.AURA_URL;
  if (!app.isPackaged) return 'http://localhost:3000';
  return startBundledServer();
}

function createWindow(): void {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const iconPath = resolveIconPath();

  mainWindow = new BrowserWindow({
    width: Math.min(1200, width),
    height: Math.min(900, height),
    minWidth: 800,
    minHeight: 600,
    show: false,
    frame: false, // Frameless for custom titlebar
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0f172a',
      symbolColor: '#ffffff',
      height: 40,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
    ...(fs.existsSync(iconPath) ? { icon: iconPath } : {}),
  });

  // Load the AURA web app (dev server, AURA_URL override, or bundled standalone server).
  mainWindow.loadURL(appServerUrl);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    // Focus for global shortcuts
    mainWindow?.focus();
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting && process.platform === 'darwin') {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // DevTools only for unpackaged runs
  if (!app.isPackaged) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }
}

function setupGlobalShortcuts(): void {
  // Ctrl+Shift+A (Windows/Linux) or Cmd+Shift+A (macOS) to toggle listening
  const accelerator = process.platform === 'darwin' ? 'Cmd+Shift+A' : 'Ctrl+Shift+A';
  
  globalShortcut.register(accelerator, () => {
    mainWindow?.webContents.send('voice:toggle-listening');
  });

  // Escape to stop speaking
  globalShortcut.register('Escape', () => {
    mainWindow?.webContents.send('voice:stop-speaking');
  });
}

async function initializeWakeWord(): Promise<void> {
  try {
    const modelDir = path.join(__dirname, 'models');
    await startWakeWord({
      modelPath: path.join(modelDir, 'hey_jarvis.onnx'),
      melspectrogramPath: path.join(modelDir, 'melspectrogram.onnx'),
      vadPath: path.join(modelDir, 'silero_vad.onnx'),
      threshold: 0.5,
      sampleRate: 16000,
      frameSize: 512,
      frameStep: 160,
      nMels: 64,
    });

    onWakeWord((status: WakeWordStatus) => {
      mainWindow?.webContents.send('voice:wake-word', status);
    });

    console.log('[WakeWord] Initialized successfully');
  } catch (err) {
    console.error('[WakeWord] Failed to initialize:', err);
  }
}

async function initializeAudioCapture(): Promise<void> {
  try {
    await startAudioCapture({
      sampleRate: 16000,
      channels: 1,
      deviceId: 'default',
    });
    console.log('[AudioCapture] Initialized successfully');
  } catch (err) {
    console.error('[AudioCapture] Failed to initialize:', err);
  }
}

app.whenReady().then(async () => {
  // Security: prevent new window creation
  app.on('web-contents-created', (_, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });

  try {
    appServerUrl = await resolveAppServerUrl();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    dialog.showErrorBox('AURA could not start its local server', message);
    app.quit();
    return;
  }

  setupPermissionHandlers();
  createWindow();
  setupGlobalShortcuts();

  // Initialize tray (mainWindow is guaranteed to exist after createWindow)
  if (mainWindow) {
    tray = createTray(mainWindow);
  }

  // Initialize wake word and audio
  await initializeWakeWord();
  await initializeAudioCapture();

  // Register IPC handlers
  if (mainWindow) {
    registerIpcHandlers(mainWindow);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    isQuitting = true;
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  stopBundledServer();
  stopWakeWord();
  stopAudioCapture();
  globalShortcut.unregisterAll();
});

app.on('second-instance', () => {
  // Someone tried to run a second instance, focus our window
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    mainWindow.show();
  }
});

// IPC: Get screen sources for capture
ipcMain.handle('desktop:get-sources', async () => {
  return getScreenSources();
});

// IPC: Capture screen
ipcMain.handle('desktop:capture-screen', async (_, sourceId: string) => {
  return captureScreen(sourceId);
});

// IPC: Open external app
ipcMain.handle('desktop:open-app', async (_, appName: string) => {
  return openApp(appName);
});

// IPC: System info
ipcMain.handle('desktop:system-info', async () => {
  return {
    platform: process.platform,
    arch: process.arch,
    version: process.version,
    electronVersion: process.versions.electron,
    chromeVersion: process.versions.chrome,
    nodeVersion: process.versions.node,
  };
});

// App open handler (for deep links)
app.on('open-url', (event, url) => {
  event.preventDefault();
  mainWindow?.webContents.send('app:open-url', url);
});

function openApp(appName: string): { success: boolean; error?: string } {
  const apps: Record<string, string[]> = {
    'vs code': ['code', 'Visual Studio Code'],
    'vscode': ['code', 'Visual Studio Code'],
    'chrome': ['google-chrome', 'chrome', 'Chrome'],
    'firefox': ['firefox', 'Firefox'],
    'terminal': process.platform === 'darwin' ? ['Terminal'] : process.platform === 'win32' ? ['cmd.exe', 'wt.exe'] : ['gnome-terminal', 'konsole', 'xterm'],
    'finder': ['Finder'],
    'explorer': ['explorer.exe'],
    'settings': process.platform === 'darwin' ? ['System Preferences'] : process.platform === 'win32' ? ['control.exe'] : ['gnome-control-center'],
  };

  const matches = apps[appName.toLowerCase()];
  if (!matches) {
    return { success: false, error: `App "${appName}" not in whitelist` };
  }

  for (const cmd of matches) {
    try {
      const child = spawn(cmd, [], { detached: true, stdio: 'ignore' });
      child.unref();
      return { success: true };
    } catch {
      // Try next command
    }
  }

  return { success: false, error: `Failed to launch ${appName}` };
}