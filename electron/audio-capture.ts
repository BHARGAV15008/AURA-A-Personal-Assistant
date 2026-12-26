import { spawn, ChildProcess } from 'node:child_process';
import { Readable } from 'node:stream';

export interface AudioCaptureConfig {
  sampleRate: number;
  channels: number;
  deviceId: string;
}

export interface AudioCaptureStatus {
  active: boolean;
  sampleRate: number;
  channels: number;
  bufferSize: number;
}

let audioProcess: ChildProcess | null = null;
const audioStream: Readable | null = null;
let config: AudioCaptureConfig | null = null;
const dataCallbacks: Array<(buffer: Buffer) => void> = [];
let statusCallback: ((status: AudioCaptureStatus) => void) | null = null;

/**
 * Start audio capture from microphone
 */
export async function startAudioCapture(cfg: AudioCaptureConfig): Promise<void> {
  config = cfg;

  // Kill existing process
  if (audioProcess) {
    stopAudioCapture();
  }

  // Platform-specific audio capture commands
  let command: string;
  let args: string[];

  if (process.platform === 'darwin') {
    // macOS: sox from coreaudio
    command = 'sox';
    args = [
      '-t', 'coreaudio',
      config.deviceId === 'default' ? 'default' : config.deviceId,
      '-r', String(config.sampleRate),
      '-c', String(config.channels),
      '-b', '16',
      '-e', 'signed-integer',
      '-t', 'raw',
      '-',
    ];
  } else if (process.platform === 'linux') {
    // Linux: arecord
    command = 'arecord';
    args = [
      '-D', config.deviceId === 'default' ? 'default' : config.deviceId,
      '-r', String(config.sampleRate),
      '-c', String(config.channels),
      '-f', 'S16_LE',
      '-t', 'raw',
    ];
  } else if (process.platform === 'win32') {
    // Windows: use node-record-lpcm16 approach via PowerShell
    // This is a simplified version - production should use a proper audio library
    command = 'powershell';
    args = [
      '-Command',
      `& { $waveIn = New-Object NAudio.Wave.WaveInEvent; $waveIn.WaveFormat = New-Object NAudio.Wave.WaveFormat(${config.sampleRate}, 16, ${config.channels}); $waveIn.DataAvailable += { $global:audioBuffer = $_.Buffer; $global:bytesRecorded = $_.BytesRecorded }; $waveIn.StartRecording(); while($true) { Start-Sleep -Milliseconds 100; if($global:bytesRecorded -gt 0) { [Console]::OpenStandardOutput().Write($global:audioBuffer, 0, $global:bytesRecorded); $global:bytesRecorded = 0 } } }`,
    ];
  } else {
    throw new Error(`Unsupported platform: ${process.platform}`);
  }

  audioProcess = spawn(command, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  audioProcess.stdout?.on('data', (chunk: Buffer) => {
    // Distribute to all callbacks
    for (const cb of dataCallbacks) {
      cb(chunk);
    }
  });

  audioProcess.stderr?.on('data', (data) => {
    console.error(`[AudioCapture] stderr: ${data}`);
  });

  audioProcess.on('error', (err) => {
    console.error('[AudioCapture] Process error:', err);
    if (config) {
      notifyStatus({ active: false, sampleRate: config.sampleRate, channels: config.channels, bufferSize: 0 });
    }
  });

  audioProcess.on('exit', (code) => {
    console.log(`[AudioCapture] Process exited with code ${code}`);
    const currentConfig = config;
    if (currentConfig) {
      // Auto-restart on unexpected exit
      setTimeout(() => startAudioCapture(currentConfig), 1000);
    }
  });

  const currentConfig = config;
  if (currentConfig) {
    notifyStatus({
      active: true,
      sampleRate: currentConfig.sampleRate,
      channels: currentConfig.channels,
      bufferSize: 4096,
    });
  }

  console.log('[AudioCapture] Started');
}

/**
 * Stop audio capture
 */
export function stopAudioCapture(): void {
  if (audioProcess) {
    audioProcess.kill('SIGTERM');
    audioProcess = null;
  }
  config = null;
  notifyStatus({ active: false, sampleRate: 0, channels: 0, bufferSize: 0 });
  console.log('[AudioCapture] Stopped');
}

/**
 * Register callback for audio data
 */
export function onAudioData(callback: (buffer: Buffer) => void): () => void {
  dataCallbacks.push(callback);
  return () => {
    const idx = dataCallbacks.indexOf(callback);
    if (idx >= 0) dataCallbacks.splice(idx, 1);
  };
}

/**
 * Register callback for status changes
 */
export function onStatusChange(callback: (status: AudioCaptureStatus) => void): () => void {
  statusCallback = callback;
  return () => {
    statusCallback = null;
  };
}

function notifyStatus(status: AudioCaptureStatus): void {
  if (statusCallback) {
    statusCallback(status);
  }
}

/**
 * Get current status
 */
export function getStatus(): AudioCaptureStatus {
  return {
    active: audioProcess !== null,
    sampleRate: config?.sampleRate || 0,
    channels: config?.channels || 0,
    bufferSize: 4096,
  };
}

/**
 * Convert audio buffer to base64 for sending to ASR
 */
export function bufferToBase64(buffer: Buffer): string {
  return buffer.toString('base64');
}

/**
 * Create WAV header for raw PCM data
 */
export function createWavHeader(pcmData: Buffer, sampleRate: number, channels: number): Buffer {
  const dataSize = pcmData.length;
  const header = Buffer.alloc(44);
  
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * channels * 2, 28); // byte rate
  header.writeUInt16LE(channels * 2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmData]);
}