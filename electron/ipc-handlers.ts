import { BrowserWindow, ipcMain, shell, dialog, app } from 'electron';

let mainWindow: BrowserWindow | null = null;

export function registerIpcHandlers(window: BrowserWindow): void {
  mainWindow = window;

  // Window controls
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('window:maximize', () => {
    if (mainWindow?.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow?.maximize();
    }
  });

  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });

  ipcMain.handle('window:is-maximized', () => {
    return mainWindow?.isMaximized() || false;
  });

  // Open external URLs in default browser
  ipcMain.handle('shell:open-external', async (_, url: string) => {
    try {
      await shell.openExternal(url);
      return { success: true };
    } catch (err) {
      return { success: false, error: String(err) };
    }
  });

  // Show item in folder
  ipcMain.handle('shell:show-item-in-folder', async (_, path: string) => {
    shell.showItemInFolder(path);
  });

  // Open file dialog
  ipcMain.handle('dialog:open-file', async (_, options: Electron.OpenDialogOptions) => {
    const result = await dialog.showOpenDialog(mainWindow!, options);
    return result;
  });

  // Save file dialog
  ipcMain.handle('dialog:save-file', async (_, options: Electron.SaveDialogOptions) => {
    const result = await dialog.showSaveDialog(mainWindow!, options);
    return result;
  });

  // Message box
  ipcMain.handle('dialog:message-box', async (_, options: Electron.MessageBoxOptions) => {
    const result = await dialog.showMessageBox(mainWindow!, options);
    return result;
  });

  // App info
  ipcMain.handle('app:get-version', () => {
    return app.getVersion();
  });

  ipcMain.handle('app:get-path', (_, name: 'home' | 'appData' | 'userData' | 'temp' | 'exe' | 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos') => {
    return app.getPath(name);
  });

  // Quit app
  ipcMain.handle('app:quit', () => {
    app.quit();
  });

  // Relaunch app
  ipcMain.handle('app:relaunch', () => {
    app.relaunch();
    app.exit(0);
  });

  // Check for updates (placeholder for auto-updater)
  ipcMain.handle('updater:check', async () => {
    // In production: integrate electron-updater
    return { updateAvailable: false, version: app.getVersion() };
  });

  // Native theme
  ipcMain.handle('system:get-theme', () => {
    return {
      shouldUseDarkColors: true, // We force dark mode
      themeSource: 'system',
    };
  });

  // Power monitor
  ipcMain.handle('power:get-status', () => {
    return {
      onBattery: false, // Would need native module
      batteryLevel: 1.0,
    };
  });

  console.log('[IPC] Handlers registered');
}

// Helper to send events to renderer
export function sendToRenderer(channel: string, ...args: unknown[]): void {
  mainWindow?.webContents.send(channel, ...args);
}