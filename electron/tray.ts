import { Tray, Menu, nativeImage, BrowserWindow, app, WebContents } from 'electron';
import * as path from 'node:path';
import * as fs from 'node:fs';

let tray: Tray | null = null;
let mainWindow: BrowserWindow | null = null;

export function createTray(window: BrowserWindow): Tray {
  mainWindow = window;

  // Create tray icon from SVG
  const icon = createTrayIcon();

  tray = new Tray(icon);
  tray.setToolTip('AURA Assistant');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show AURA',
      click: () => {
        mainWindow?.show();
        mainWindow?.focus();
      },
    },
    {
      label: 'Voice: Toggle Listening',
      click: () => {
        mainWindow?.webContents.send('voice:toggle-listening');
      },
    },
    { type: 'separator' },
    {
      label: 'Settings',
      click: () => {
        mainWindow?.show();
        mainWindow?.webContents.send('navigate', '/settings');
      },
    },
    {
      label: 'Memory',
      click: () => {
        mainWindow?.show();
        mainWindow?.webContents.send('navigate', '/memory');
      },
    },
    {
      label: 'Security Workbench',
      click: () => {
        mainWindow?.show();
        mainWindow?.webContents.send('navigate', '/security');
      },
    },
    { type: 'separator' },
    {
      label: 'Check for Updates',
      click: () => {
        // In production: check for updates
        mainWindow?.webContents.send('updater:check');
      },
    },
    { type: 'separator' },
    {
      label: 'Quit AURA',
      click: () => {
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);

  // Double-click to show/hide
  tray.on('double-click', () => {
    if (mainWindow?.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow?.show();
      mainWindow?.focus();
    }
  });

  // Update tray icon based on voice state
  // Using a type assertion since this is a custom event from the renderer
  (mainWindow?.webContents as any)?.on('voice:state-change', (_event: any, state: string) => {
    const validState = state as 'idle' | 'listening' | 'thinking' | 'speaking';
    updateTrayIcon(validState);
  });

  return tray;
}

function createTrayIcon(): Electron.NativeImage {
  // Packaged builds ship icon.png as an extra resource; dev runs use dist-electron/icon.png.
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(__dirname, 'icon.png');
  if (fs.existsSync(iconPath)) {
    const image = nativeImage.createFromPath(iconPath);
    if (!image.isEmpty()) return image.resize({ width: 16, height: 16 });
  }
  return nativeImage.createEmpty();
}

function updateTrayIcon(state: 'idle' | 'listening' | 'thinking' | 'speaking'): void {
  if (!tray) return;

  // In production, swap between different icon files
  // idle: gray, listening: blue pulse, thinking: yellow, speaking: green
  const colors: Record<string, string> = {
    idle: '#64748b',
    listening: '#3b82f6',
    thinking: '#f59e0b',
    speaking: '#22c55e',
  };

  // For now, just update tooltip
  tray.setToolTip(`AURA Assistant - ${state}`);
}

export function getTray(): Tray | null {
  return tray;
}

export function destroyTray(): void {
  if (tray) {
    tray.destroy();
    tray = null;
  }
}