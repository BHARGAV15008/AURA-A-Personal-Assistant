'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Loader2, RefreshCw, Sparkles, Volume2 } from 'lucide-react';
import type { AuraLanguage, PersonaTone } from '@/lib/types';
import { speakViaTts, stopAllSpeech } from '@/lib/client-tts';

/**
 * Vision mode (ported from OpenUltron): the webcam fills the panel and each
 * question sends exactly one JPEG frame — never a video, never saved to disk.
 * The answer comes back from the local Ollama vision model or the configured
 * free NVIDIA / OpenRouter vision provider.
 */
export default function VisionModePanel({
  active,
  onClose,
  language = 'en',
  tone = 'friendly',
}: {
  active: boolean;
  onClose: () => void;
  language?: AuraLanguage;
  tone?: PersonaTone;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraState, setCameraState] = useState<'off' | 'starting' | 'on' | 'error'>('off');
  const [cameraError, setCameraError] = useState('');
  const [question, setQuestion] = useState('What do you see?');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState('');
  const [provider, setProvider] = useState('');
  const [error, setError] = useState('');

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraState('off');
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError('');
    setError('');
    setCameraState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraState('on');
    } catch (err) {
      setCameraState('error');
      setCameraError(
        `Camera unavailable: ${err instanceof Error ? err.message : 'permission denied or no camera found'}`
      );
    }
  }, []);

  useEffect(() => {
    if (active) void startCamera();
    else stopCamera();
    return () => stopCamera();
  }, [active, startCamera, stopCamera]);

  useEffect(() => () => stopAllSpeech(), []);

  const speak = (text: string) => {
    if (typeof window === 'undefined') return;
    speakViaTts(text.slice(0, 1200), { language, tone });
  };

  const captureFrame = (): string | null => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    const w = Math.min(960, v.videoWidth);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = Math.round((v.videoHeight * w) / v.videoWidth);
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    // Unmirrored so text in the frame reads correctly.
    ctx.drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  };

  const look = async () => {
    if (asking) return;
    const image = captureFrame();
    if (!image) {
      setError('Camera is not ready yet.');
      return;
    }
    setAsking(true);
    setError('');
    setAnswer('');
    setProvider('');
    try {
      const res = await fetch('/api/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image, question: question.trim() || 'What do you see?', mode: 'camera' }),
      });
      const json = (await res.json()) as { ok?: boolean; text?: string; provider?: string; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || 'Vision model did not answer.');
      } else {
        setAnswer(json.text || '');
        setProvider(json.provider || '');
        if (json.text) speak(json.text);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vision request failed.');
    } finally {
      setAsking(false);
    }
  };

  if (!active) return null;

  return (
    <div className="glass-elevated rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Camera className="h-4 w-4 text-rose-400" />
          <div>
            <h3 className="text-sm font-semibold text-white">Vision Mode</h3>
            <p className="text-[11px] text-slate-400">
              Show me anything and ask. One frame is sent per question and never saved.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {cameraState === 'on' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-rose-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
              camera live
            </span>
          )}
          {(cameraState === 'error' || cameraState === 'off') && (
            <button
              onClick={() => void startCamera()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:border-indigo-500/50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry camera
            </button>
          )}
          <button
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:border-rose-500/40 hover:text-rose-200"
          >
            <CameraOff className="h-3.5 w-3.5" />
            Exit vision mode
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="relative overflow-hidden rounded-2xl border border-rose-500/25 bg-black/70 aspect-video">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="h-full w-full scale-x-[-1] object-cover"
          />
          {/* viewfinder corners */}
          <div className="pointer-events-none absolute inset-3">
            <span className="absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-rose-400/70" />
            <span className="absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-rose-400/70" />
            <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-rose-400/70" />
            <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-rose-400/70" />
            {cameraState === 'starting' && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-300">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Starting camera...
              </div>
            )}
            {cameraState === 'error' && (
              <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-xs text-rose-200">
                {cameraError}
              </div>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex gap-2">
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void look();
              }}
              placeholder="What is this? How many calories? Read the label..."
              className="min-w-0 flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <button
              onClick={() => void look()}
              disabled={asking || cameraState !== 'on'}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Look
            </button>
          </div>

          <div className="min-h-32 flex-1 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium uppercase text-slate-400">What I see</p>
              <div className="flex items-center gap-2">
                {provider && <span className="text-[10px] text-slate-500">{provider}</span>}
                {answer && (
                  <button
                    onClick={() => speak(answer)}
                    title="Speak answer"
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-indigo-300"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            {error ? (
              <p className="mt-2 text-xs text-rose-300">{error}</p>
            ) : answer ? (
              <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">{answer}</p>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                Point the camera at something and press Look. Nothing is recorded or stored.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
