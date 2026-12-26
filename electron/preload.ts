import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';

// Type definitions for the exposed API
interface ElectronAPI {
  // Voice
  voice: {
    toggleListening: () => void;
    stopSpeaking: () => void;
    onWakeWord: (callback: (status: any) => void) => () => void;
    onListeningState: (callback: (state: string) => void) => () => void;
  };
  // Desktop capabilities
  desktop: {
    openApp: (appName: string) => Promise<{ success: boolean; error?: string }>;
    captureScreen: (sourceId: string) => Promise<{ dataUrl: string; width: number; height: number }>;
    getSources: () => Promise<Array<{ id: string; name: string; thumbnail: string }>>;
    getSystemInfo: () => Promise<any>;
  };
  // System
  system: {
    platform: string;
    versions: Record<string, string | undefined>;
  };
  // Window controls
  window: {
    minimize: () => void;
    maximize: () => void;
    close: () => void;
    isMaximized: () => Promise<boolean>;
  };
  // App lifecycle
  onOpenUrl: (callback: (url: string) => void) => () => void;
}

// Validate IPC channels (allowlist)
const ALLOWED_IPC_CHANNELS = [
  'voice:toggle-listening',
  'voice:stop-speaking',
  'voice:wake-word',
  'voice:listening-state',
  'desktop:open-app',
  'desktop:capture-screen',
  'desktop:get-sources',
  'desktop:system-info',
  'app:open-url',
];

// Helper to create safe IPC wrapper
function createIpcWrapper<T extends (...args: any[]) => any>(
  channel: string,
  handler: T
): T {
  if (!ALLOWED_IPC_CHANNELS.includes(channel)) {
    throw new Error(`IPC channel "${channel}" not allowed`);
  }
  return handler as T;
}

// Voice API
const voiceApi = {
  toggleListening: () => ipcRenderer.send('voice:toggle-listening'),
  stopSpeaking: () => ipcRenderer.send('voice:stop-speaking'),
  onWakeWord: (callback: (status: any) => void) => {
    const listener = (_event: IpcRendererEvent, status: any) => callback(status);
    ipcRenderer.on('voice:wake-word', listener);
    return () => ipcRenderer.off('voice:wake-word', listener);
  },
  onListeningState: (callback: (state: string) => void) => {
    const listener = (_event: IpcRendererEvent, state: string) => callback(state);
    ipcRenderer.on('voice:listening-state', listener);
    return () => ipcRenderer.off('voice:listening-state', listener);
  },
};

// Desktop API
const desktopApi = {
  openApp: (appName: string) => ipcRenderer.invoke('desktop:open-app', appName),
  captureScreen: (sourceId: string) => ipcRenderer.invoke('desktop:capture-screen', sourceId),
  getSources: () => ipcRenderer.invoke('desktop:get-sources'),
  getSystemInfo: () => ipcRenderer.invoke('desktop:system-info'),
};

// Window controls
const windowApi = {
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
};

// App lifecycle
const onOpenUrl = (callback: (url: string) => void) => {
  const listener = (_event: IpcRendererEvent, url: string) => callback(url);
  ipcRenderer.on('app:open-url', listener);
  return () => ipcRenderer.off('app:open-url', listener);
};

// Expose the API
const electronAPI: ElectronAPI = {
  voice: voiceApi,
  desktop: desktopApi,
  window: windowApi,
  system: {
    platform: process.platform,
    versions: process.versions,
  },
  onOpenUrl,
};

// Only expose in renderer process
if (typeof window !== 'undefined') {
  contextBridge.exposeInMainWorld('electronAPI', electronAPI);
}

// Type declaration for TypeScript
declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

export {};