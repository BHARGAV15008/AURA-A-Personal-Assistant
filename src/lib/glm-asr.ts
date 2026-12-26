import { EventEmitter } from 'node:events';

export interface GlmAsrConfig {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  sampleRate?: number;
  language?: 'en' | 'hi' | 'auto';
}

export interface AsrResult {
  transcript: string;
  isFinal: boolean;
  language?: string;
  confidence?: number;
}

export class GlmAsrClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private config: GlmAsrConfig;
  private isConnected = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000;
  private sessionId: string | null = null;
  private audioBuffer: Float32Array[] = [];
  private isStreaming = false;

  constructor(config: GlmAsrConfig) {
    super();
    this.config = {
      baseUrl: 'wss://api.z.ai/v1/asr/stream',
      model: 'glm-asr',
      sampleRate: 16000,
      language: 'auto',
      ...config,
    };
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const url = `${this.config.baseUrl}?model=${this.config.model}&language=${this.config.language}&sample_rate=${this.config.sampleRate}`;
      
      // Node.js WebSocket doesn't support headers in constructor
      // Auth will be sent as first message after connection
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        console.log('[GLM-ASR] Connected');
        // Send auth after connection
        this.ws!.send(JSON.stringify({
          type: 'auth',
          api_key: this.config.apiKey,
        }));
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.emit('connected');
        resolve();
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleMessage(data);
        } catch (err) {
          console.error('[GLM-ASR] Parse error:', err);
        }
      };

      this.ws.onerror = (err) => {
        console.error('[GLM-ASR] WebSocket error:', err);
        this.emit('error', err);
      };

      this.ws.onclose = (event) => {
        console.log('[GLM-ASR] Disconnected:', event.code, event.reason);
        this.isConnected = false;
        this.emit('disconnected', event);
        this.attemptReconnect();
      };
    });
  }

  private handleMessage(data: any): void {
    if (data.type === 'session_created') {
      this.sessionId = data.session_id;
      this.emit('session_created', data);
    } else if (data.type === 'transcript') {
      const result: AsrResult = {
        transcript: data.text,
        isFinal: data.is_final,
        language: data.language,
        confidence: data.confidence,
      };
      this.emit('transcript', result);
    } else if (data.type === 'error') {
      this.emit('error', new Error(data.message));
    }
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('[GLM-ASR] Max reconnect attempts reached');
      this.emit('max_reconnect_reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
    console.log(`[GLM-ASR] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
    
    setTimeout(() => {
      this.connect().catch(err => console.error('[GLM-ASR] Reconnect failed:', err));
    }, delay);
  }

  sendAudio(audioData: Float32Array | Buffer): void {
    if (!this.isConnected || !this.ws) {
      console.warn('[GLM-ASR] Not connected, buffering audio');
      this.bufferAudio(audioData);
      return;
    }

    // Convert to base64
    const buffer = audioData instanceof Buffer ? audioData : Buffer.from(audioData.buffer, audioData.byteOffset, audioData.byteLength);
    const base64 = buffer.toString('base64');

    this.ws.send(JSON.stringify({
      type: 'audio_chunk',
      data: base64,
      sample_rate: this.config.sampleRate,
    }));
  }

  private bufferAudio(audioData: Float32Array | Buffer): void {
    const buffer = audioData instanceof Buffer ? audioData : Buffer.from(audioData.buffer, audioData.byteOffset, audioData.byteLength);
    this.audioBuffer.push(new Float32Array(buffer.buffer, buffer.byteOffset, buffer.length / 4));
  }

  flushBuffer(): void {
    for (const chunk of this.audioBuffer) {
      this.sendAudio(chunk);
    }
    this.audioBuffer = [];
  }

  sendEndOfStream(): void {
    if (this.ws && this.isConnected) {
      this.ws.send(JSON.stringify({ type: 'end_of_stream' }));
    }
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close(1000, 'Client disconnect');
      this.ws = null;
    }
    this.isConnected = false;
  }

  getConnectionState(): 'connected' | 'disconnected' | 'connecting' {
    if (!this.ws) return 'disconnected';
    switch (this.ws.readyState) {
      case WebSocket.OPEN: return 'connected';
      case WebSocket.CONNECTING: return 'connecting';
      default: return 'disconnected';
    }
  }
}

// Browser-compatible version (for Electron renderer)
export class BrowserGlmAsrClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private config: GlmAsrConfig;
  private mediaRecorder: MediaRecorder | null = null;
  private audioContext: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private stream: MediaStream | null = null;

  constructor(config: GlmAsrConfig) {
    super();
    this.config = {
      baseUrl: 'wss://api.z.ai/v1/asr/stream',
      model: 'glm-asr',
      sampleRate: 16000,
      language: 'auto',
      ...config,
    };
  }

  async start(): Promise<void> {
    // Get microphone access
    this.stream = await navigator.mediaDevices.getUserMedia({ 
      audio: { 
        sampleRate: this.config.sampleRate,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      } 
    });

    // Create audio context for processing
    this.audioContext = new AudioContext({ sampleRate: this.config.sampleRate });
    const source = this.audioContext.createMediaStreamSource(this.stream);
    
    // Create processor for real-time audio capture
    this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (event) => {
      const inputData = event.inputBuffer.getChannelData(0);
      // Convert to 16-bit PCM and send
      this.sendAudioData(inputData);
    };
    
    source.connect(this.processor);
    this.processor.connect(this.audioContext.destination);

    // Connect WebSocket
    await this.connectWebSocket();
  }

  private async connectWebSocket(): Promise<void> {
    return new Promise((resolve, reject) => {
      const url = `${this.config.baseUrl}?model=${this.config.model}&language=${this.config.language}&sample_rate=${this.config.sampleRate}`;
      
      this.ws = new WebSocket(url);
      this.ws.binaryType = 'arraybuffer';

      this.ws.onopen = () => {
        // Send auth
        this.ws!.send(JSON.stringify({
          type: 'auth',
          api_key: this.config.apiKey,
        }));
        resolve();
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleMessage(data);
        } catch (err) {
          console.error('[GLM-ASR] Parse error:', err);
        }
      };

      this.ws.onerror = (err) => {
        this.emit('error', err);
        reject(err);
      };

      this.ws.onclose = () => {
        this.emit('disconnected');
      };
    });
  }

  private handleMessage(data: any): void {
    if (data.type === 'transcript') {
      this.emit('transcript', {
        transcript: data.text,
        isFinal: data.is_final,
        language: data.language,
        confidence: data.confidence,
      });
    } else if (data.type === 'error') {
      this.emit('error', new Error(data.message));
    }
  }

  private sendAudioData(float32Array: Float32Array): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    // Convert float32 [-1, 1] to 16-bit PCM base64
    const pcm16 = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Array[i]));
      pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    const base64 = btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(pcm16.buffer))));

    this.ws.send(JSON.stringify({
      type: 'audio_chunk',
      data: base64,
      sample_rate: 16000,
    }));
  }

  stop(): void {
    if (this.processor) {
      this.processor.disconnect();
      this.processor = null;
    }
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}