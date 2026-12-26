import { desktopCapturer, nativeImage, BrowserWindow } from 'electron';

export interface ScreenSource {
  id: string;
  name: string;
  thumbnail: string; // base64 PNG
  display_id: string;
  appIcon: string | null;
}

export interface ScreenCaptureResult {
  dataUrl: string; // base64 PNG
  width: number;
  height: number;
}

export interface ScreenCaptureStatus {
  available: boolean;
  sourcesCount: number;
}

/**
 * Get available screen/window sources for capture
 */
export async function getScreenSources(): Promise<ScreenSource[]> {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: true,
    });

    return sources.map(source => ({
      id: source.id,
      name: source.name,
      thumbnail: source.thumbnail.toDataURL(),
      display_id: source.display_id,
      appIcon: source.appIcon ? source.appIcon.toDataURL() : null,
    }));
  } catch (err) {
    console.error('[ScreenCapture] Failed to get sources:', err);
    return [];
  }
}

/**
 * Capture a specific screen/window source
 */
export async function captureScreen(sourceId: string): Promise<ScreenCaptureResult> {
  try {
    // Create a hidden BrowserWindow to capture the source
    // This is a workaround - in production, use desktopCapturer with a stream
    
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 1920, height: 1080 },
    });

    const source = sources.find(s => s.id === sourceId);
    if (!source) {
      throw new Error(`Source not found: ${sourceId}`);
    }

    // Get the thumbnail at full resolution
    const thumbnail = source.thumbnail.resize({ width: 1920, height: 1080 });
    
    return {
      dataUrl: thumbnail.toDataURL(),
      width: thumbnail.getSize().width,
      height: thumbnail.getSize().height,
    };
  } catch (err) {
    console.error('[ScreenCapture] Capture failed:', err);
    throw err;
  }
}

/**
 * Capture the active window (for "what am I looking at?")
 */
export async function captureActiveWindow(): Promise<ScreenCaptureResult> {
  const sources = await getScreenSources();
  
  // Prefer window sources over screen sources
  const windowSource = sources.find(s => s.id.startsWith('window:'));
  const targetSource = windowSource || sources[0];
  
  if (!targetSource) {
    throw new Error('No screen/window sources available');
  }

  return captureScreen(targetSource.id);
}

/**
 * Get status of screen capture capability
 */
export function getStatus(): ScreenCaptureStatus {
  return {
    available: true,
    sourcesCount: 0, // Will be updated on first getSources call
  };
}

/**
 * Convert data URL to base64 (without data: prefix)
 */
export function dataUrlToBase64(dataUrl: string): string {
  return dataUrl.replace(/^data:image\/[a-z]+;base64,/, '');
}

/**
 * Create a capture stream for continuous capture (for video)
 * This uses the newer desktopCapturer API with navigator.mediaDevices
 */
export async function createCaptureStream(sourceId: string): Promise<MediaStream | null> {
  try {
    // This requires the renderer process to call getDisplayMedia
    // We'll signal the renderer to do it
    return null; // Handled in renderer
  } catch (err) {
    console.error('[ScreenCapture] Stream creation failed:', err);
    return null;
  }
}