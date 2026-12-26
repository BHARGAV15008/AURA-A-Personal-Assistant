'use client';

import { useEffect, useRef, useState, useCallback } from 'react';

export interface GlmAsrResult {
  transcript: string;
  isFinal: boolean;
  language?: string;
  confidence?: number;
}

export interface UseGlmAsrOptions {
  language?: 'en' | 'hi' | 'auto';
  onTranscript?: (result: GlmAsrResult) => void;
  onError?: (error: Error) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

export interface UseGlmAsrReturn {
  isConnected: boolean;
  isListening: boolean;
  transcript: string;
  finalTranscript: string;
  startListening: () => Promise<void>;
  stopListening: () => void;
  connect: () => Promise<void>;
  disconnect: () => void;
}

export function useGlmAsr(options: UseGlmAsrOptions = {}): UseGlmAsrReturn {
  const { language = 'auto', onTranscript, onError, onConnect, onDisconnect } = options;
  
  const wsRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  
  const [isConnected, setIsConnected] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');

  const connect = useCallback(async () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;
    
    try {
      const response = await fetch('/api/voice/session');
      if (!response.ok) throw new Error('Failed to get voice session');
      
      const session = await response.json();
      if (!session.wsUrl) {
        throw new Error('GLM-ASR not configured');
      }
      
      const ws = new WebSocket(session.wsUrl);
      ws.binaryType = 'arraybuffer';
      
      ws.onopen = () => {
        // Send auth if needed
        setIsConnected(true);
        onConnect?.();
      };
      
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          
          if (data.type === 'transcript') {
            setTranscript(data.text);
            if (data.is_final) {
              setFinalTranscript(data.text);
            }
            options.onTranscript?.({
              transcript: data.text,
              isFinal: data.is_final,
              language: data.language,
              confidence: data.confidence,
            });
          } else if (data.type === 'error') {
            options.onError?.(new Error(data.message));
          }
        } catch (err) {
          console.error('[GLM-ASR] Parse error:', err);
        }
      };
      
      ws.onclose = () => {
        setIsConnected(false);
        setIsListening(false);
        onDisconnect?.();
      };
      
      ws.onerror = (err) => {
        onError?.(new Error('WebSocket error'));
      };
      
      wsRef.current = ws;
    } catch (err) {
      onError?.(err as Error);
      throw err;
    }
  }, [onTranscript, onError, onConnect, onDisconnect]);

  const disconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setIsConnected(false);
    setIsListening(false);
  }, []);

  const sendAudioData = useCallback((float32Array: Float32Array) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    // Convert float32 [-1, 1] to 16-bit PCM base64
    const pcm16 = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Array[i]));
      pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    const base64 = btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(pcm16.buffer))));

    ws.send(JSON.stringify({
      type: 'audio_chunk',
      data: base64,
      sample_rate: 16000,
    }));
  }, []);

  const startListening = useCallback(async () => {
    if (!isConnected) {
      await connect();
    }
    
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: { 
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        } 
      });
      
      // Create audio context for real-time processing
      const audioContext = new AudioContext({ sampleRate: 16000 });
      const source = audioContext.createMediaStreamSource(stream);
      
      // Create script processor for real-time audio capture
      const processor = audioContext.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = (event) => {
        const inputData = event.inputBuffer.getChannelData(0);
        sendAudioData(inputData);
      };
      
      source.connect(processor);
      processor.connect(audioContext.destination);
      
      audioContextRef.current = audioContext;
      processorRef.current = processor;
      streamRef.current = stream;
      
      setIsListening(true);
    } catch (err) {
      console.error('[GLM-ASR] Failed to start listening:', err);
      onError?.(err as Error);
    }
  }, [isConnected, connect, sendAudioData, onError]);

  const stopListening = useCallback(() => {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setIsListening(false);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return {
    isConnected,
    isListening,
    transcript,
    finalTranscript,
    startListening,
    stopListening,
    connect,
    disconnect,
  };
}

const audioContextRef = { current: null as AudioContext | null };
const processorRef = { current: null as ScriptProcessorNode | null };
const streamRef = { current: null as MediaStream | null };