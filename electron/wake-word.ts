import * as ort from 'onnxruntime-node';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawn, ChildProcess } from 'node:child_process';

export interface WakeWordConfig {
  modelPath: string;
  melspectrogramPath: string;
  vadPath: string;
  threshold: number;
  sampleRate: number;
  frameSize: number;
  frameStep: number;
  nMels: number;
}

export interface WakeWordStatus {
  detected: boolean;
  confidence: number;
  timestamp: number;
  phrase: string;
}

let wakeWordSession: ort.InferenceSession | null = null;
let melSession: ort.InferenceSession | null = null;
let vadSession: ort.InferenceSession | null = null;
let audioProcess: ChildProcess | null = null;
let isListening = false;
let wakeWordCallback: ((status: WakeWordStatus) => void) | null = null;
let config: WakeWordConfig | null = null;

let audioBuffer: Float32Array = new Float32Array(0);

async function loadModels(): Promise<void> {
  if (!config) throw new Error('Config not set');
  const modelDir = path.dirname(config.modelPath);

  const wakeWordPath = config.modelPath;
  if (!fs.existsSync(wakeWordPath)) throw new Error('Wake word model not found: ' + wakeWordPath);
  wakeWordSession = await ort.InferenceSession.create(wakeWordPath, { executionProviders: ['cpu'], graphOptimizationLevel: 'all' });
  console.log('[WakeWord] Wake word model loaded:', wakeWordSession.inputNames, wakeWordSession.outputNames);

  const melPath = config.melspectrogramPath || path.join(modelDir, 'melspectrogram.onnx');
  if (!fs.existsSync(melPath)) throw new Error('Mel spectrogram model not found: ' + melPath);
  melSession = await ort.InferenceSession.create(melPath, { executionProviders: ['cpu'], graphOptimizationLevel: 'all' });
  console.log('[WakeWord] Mel spectrogram model loaded:', melSession.inputNames, melSession.outputNames);

  const vadPath = config.vadPath || path.join(modelDir, 'silero_vad.onnx');
  if (!fs.existsSync(vadPath)) throw new Error('VAD model not found: ' + vadPath);
  vadSession = await ort.InferenceSession.create(vadPath, { executionProviders: ['cpu'], graphOptimizationLevel: 'all' });
  console.log('[WakeWord] VAD model loaded:', vadSession.inputNames, vadSession.outputNames);
}

export async function startWakeWord(cfg: WakeWordConfig): Promise<void> {
  config = { ...cfg, threshold: 0.5, sampleRate: 16000, frameSize: 512, frameStep: 160, nMels: 64 };
  try { await loadModels(); console.log('[WakeWord] All models loaded successfully'); }
  catch (err) { console.error('[WakeWord] Failed to load models:', err); throw err; }
  startAudioProcess();
  isListening = true;
  console.log('[WakeWord] Started - listening for "Jarvis"');
}

export function stopWakeWord(): void {
  isListening = false;
  if (audioProcess) { audioProcess.kill('SIGTERM'); audioProcess = null; }
  if (wakeWordSession) { wakeWordSession.release(); wakeWordSession = null; }
  if (melSession) { melSession.release(); melSession = null; }
  if (vadSession) { vadSession.release(); vadSession = null; }
  audioBuffer = new Float32Array(0);
  console.log('[WakeWord] Stopped');
}

export function onWakeWord(callback: (status: WakeWordStatus) => void): void {
  wakeWordCallback = callback;
}

function startAudioProcess(): void {
  if (!config) return;
  const { sampleRate } = config;
  let command = 'sox', args: string[] = [];
  if (process.platform === 'darwin') { command = 'sox'; args = ['-t', 'coreaudio', 'default', '-r', String(sampleRate), '-c', '1', '-b', '16', '-e', 'signed-integer', '-t', 'raw', '-']; }
  else if (process.platform === 'linux') { command = 'arecord'; args = ['-r', String(sampleRate), '-c', '1', '-f', 'S16_LE', '-t', 'raw']; }
  else if (process.platform === 'win32') { command = 'node-record-lpcm16'; args = ['-r', String(sampleRate), '-c', '1', '-b', '16', '-e', 'signed-integer']; }
  audioProcess = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  audioProcess.stdout?.on('data', (chunk: Buffer) => {
    const samples = new Float32Array(chunk.length / 2);
    for (let i = 0; i < samples.length; i++) samples[i] = chunk.readInt16LE(i * 2) / 32768;
    audioBuffer = concatFloat32(audioBuffer, samples); processAudioFrames();
  });
  audioProcess.stderr?.on('data', (data: Buffer) => console.error('[WakeWord] Audio stderr:', data.toString()));
  audioProcess.on('error', (err: Error) => console.error('[WakeWord] Audio process error:', err));
  audioProcess.on('exit', (code: number) => { console.log('[WakeWord] Audio process exited with code ' + code); if (isListening) setTimeout(startAudioProcess, 1000); });
}

async function processAudioFrames(): Promise<void> {
  if (!config || !melSession || !wakeWordSession || !vadSession || !isListening) return;
  const { frameSize, frameStep, threshold } = config;
  while (audioBuffer.length >= frameSize) {
    const frame = audioBuffer.subarray(0, frameSize); audioBuffer = audioBuffer.subarray(config.frameStep);
    try {
      const melInput = new ort.Tensor('float32', frame, [1, frame.length]);
      const melResults = await melSession!.run({ input: melInput });
      const melOutput = melResults.output as ort.Tensor; melInput.dispose();
      const vadInput = new ort.Tensor('float32', frame, [1, frame.length]);
      const vadResults = await vadSession!.run({ input: vadInput });
      const vadOutput = vadResults.output as ort.Tensor; const speechProb = Number(vadOutput.data[0]); vadInput.dispose(); vadOutput.dispose();
      if (speechProb > 0.5) {
        const melData = melOutput.data as Float32Array;
        const wakeResults = await wakeWordSession!.run({ input: new ort.Tensor('float32', melData, melOutput.dims) });
        const confidence = Number((wakeResults.output as ort.Tensor).data[0]); wakeResults.output!.dispose(); melOutput.dispose();
        if (confidence >= threshold) wakeWordCallback?.({ detected: true, confidence, timestamp: Date.now(), phrase: 'Jarvis' });
      } else { melOutput.dispose(); }
    } catch (err) { console.error('[WakeWord] Pipeline error:', err); }
  }
}

function concatFloat32(a: Float32Array, b: Float32Array): Float32Array { const r = new Float32Array(a.length + b.length); r.set(a, 0); r.set(b, a.length); return r; }