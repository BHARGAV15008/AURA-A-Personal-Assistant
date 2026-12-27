'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  KeyRound,
  Mic,
  MicOff,
  Radio,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AuraLanguage, AuraSettings, PersonaTone, VoiceProfile } from '@/lib/types';
import type { InternetVoice } from '@/lib/voice-catalog';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { authHeaders, storeServerAuthSession } from '@/lib/client-auth';
import { speakViaTts, stopAllSpeech } from '@/lib/client-tts';
import type { AuraOrbState } from '@/components/AuraOrb';
import AuraCore from '@/components/AuraCore';
import VisionModePanel from '@/components/VisionModePanel';
import Waveform from '@/components/Waveform';
import MarkdownMessage from '@/components/MarkdownMessage';

type VoicePhase = 'idle' | 'listen' | 'understand' | 'think' | 'speak';

const PHASE_ORB: Record<VoicePhase, AuraOrbState> = {
  idle: 'idle',
  listen: 'listening',
  understand: 'thinking',
  think: 'thinking',
  speak: 'speaking',
};

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function VoiceView({
  settings,
  onUpdateSettings,
  onRefreshStats,
  openVisionRequest = false,
  onConsumeVisionRequest,
}: {
  settings: AuraSettings;
  onUpdateSettings: (patch: Partial<AuraSettings>) => Promise<void>;
  onRefreshStats: () => void;
  openVisionRequest?: boolean;
  onConsumeVisionRequest?: () => void;
}) {
  const [visionOpen, setVisionOpen] = useState(false);
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [wakeEnabled, setWakeEnabled] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [reply, setReply] = useState('');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [browserNote, setBrowserNote] = useState<string | null>(null);
  const [micPermission, setMicPermission] = useState<'granted' | 'denied' | 'prompt' | 'unknown'>('unknown');

  // Voice Vault state
  const [profiles, setProfiles] = useState<VoiceProfile[]>([]);
  const [cloningInfo, setCloningInfo] = useState<{ prototype: string; productionTarget: string } | null>(null);
  const [internetVoices, setInternetVoices] = useState<Array<InternetVoice & { available: boolean }>>([]);
  const [internetProviders, setInternetProviders] = useState<
    Record<'edge' | 'elevenlabs' | 'openai', { available: boolean; requirement: string }>
  >({
    edge: { available: false, requirement: 'Optional: pip install edge-tts.' },
    elevenlabs: { available: false, requirement: 'Set ELEVENLABS_API_KEY.' },
    openai: { available: false, requirement: 'Set OPENAI_API_KEY.' },
  });
  const [voiceQuery, setVoiceQuery] = useState('');
  const debouncedVoiceQuery = useDebouncedValue(voiceQuery, 250);
  const [voiceClones, setVoiceClones] = useState<
    Array<{
      id: string;
      name: string;
      register: 'Female' | 'Male';
      language: 'en' | 'hi';
      f0Hz: number;
      baseVoiceId: string;
      pitchTag: string;
      engine: string;
      durationMs: number;
    }>
  >([]);
  const [cloneName, setCloneName] = useState('');
  const [cloneRegister, setCloneRegister] = useState<'auto' | 'female' | 'male'>('auto');
  const [cloneLang, setCloneLang] = useState<AuraLanguage>('en');
  const [cloneAudio, setCloneAudio] = useState<File | null>(null);
  const [cloneMessage, setCloneMessage] = useState<string | null>(null);
  const [cloningBusy, setCloningBusy] = useState(false);
  const [enrollName, setEnrollName] = useState('');
  const [enrollLang, setEnrollLang] = useState<AuraLanguage>('en');
  const [enrollTone, setEnrollTone] = useState<PersonaTone>('friendly');
  const [consentChecked, setConsentChecked] = useState(false);
  const [enrollAudio, setEnrollAudio] = useState<File | Blob | null>(null);
  const [recordingFor, setRecordingFor] = useState<'enroll' | 'verify' | null>(null);
  const [vaultMessage, setVaultMessage] = useState<string | null>(null);

  // Challenge-response state
  const [challengeProfileId, setChallengeProfileId] = useState<string>('');
  const [challengeData, setChallengeData] = useState<{
    challengePhrase: string;
    token: string;
    expiresAt: number;
  } | null>(null);
  const [verifyResult, setVerifyResult] = useState<{
    score: number;
    band: string;
    unlocked: boolean;
    reason: string;
  } | null>(null);

  const recRef = useRef<SpeechRecLike | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const pttRecorderRef = useRef<{ stop: () => void } | null>(null);
  const preferServerSttRef = useRef(false);
  const phaseRef = useRef<VoicePhase>(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  const startVoiceCaptureRef = useRef<(continuousWake?: boolean) => void>(() => undefined);
  const stopSpeakingRef = useRef<() => void>(() => undefined);

  // Microphone permission check & request
  const checkMicPermission = useCallback(async () => {
    try {
      const perm = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      setMicPermission(perm.state as 'granted' | 'denied' | 'prompt');
      perm.onchange = () => {
        setMicPermission(perm.state as 'granted' | 'denied' | 'prompt');
      };
    } catch {
      setMicPermission('unknown');
    }
  }, []);

  const requestMicPermission = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMicPermission('granted');
      setBrowserNote(null);
      return true;
    } catch (err: any) {
      setMicPermission('denied');
      setBrowserNote(`Microphone access denied: ${err.message || err.name}. Click "Fix Mic Permission" to retry.`);
      return false;
    }
  }, []);

  useEffect(() => {
    void checkMicPermission();
  }, [checkMicPermission]);

  const loadProfiles = async () => {
    const res = await fetch('/api/voice-profiles');
    if (res.ok) {
      const json = (await res.json()) as {
        profiles: VoiceProfile[];
        cloningEngine: { prototype: string; productionTarget: string };
      };
      setProfiles(json.profiles || []);
      setCloningInfo(json.cloningEngine || null);
      if (!challengeProfileId && json.profiles?.length) {
        setChallengeProfileId(json.profiles[0].id);
      }
    }
  };

  const loadInternetVoices = useCallback(async (q: string) => {
    const res = await fetch(`/api/voice/catalog${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
    if (!res.ok) return;
    const json = (await res.json()) as {
      voices: Array<InternetVoice & { available: boolean }>;
      providers: Record<'edge' | 'elevenlabs' | 'openai', { available: boolean; requirement: string }>;
    };
    setInternetVoices(json.voices || []);
    if (json.providers) setInternetProviders(json.providers);
  }, []);

  useEffect(() => {
    void loadInternetVoices(debouncedVoiceQuery);
  }, [debouncedVoiceQuery, loadInternetVoices]);

  const loadClones = useCallback(async () => {
    const res = await fetch('/api/voice/clone');
    if (res.ok) {
      const json = (await res.json()) as { clones: typeof voiceClones };
      setVoiceClones(json.clones || []);
    }
  }, []);

  const submitVoiceClone = async () => {
    if (!cloneName.trim() || !cloneAudio) {
      setCloneMessage('Enter a clone name and choose an audio demo file.');
      return;
    }
    setCloningBusy(true);
    setCloneMessage(null);
    try {
      const fd = new FormData();
      fd.append('name', cloneName.trim());
      fd.append('register', cloneRegister);
      fd.append('language', cloneLang);
      fd.append('audio', cloneAudio, cloneAudio.name || 'demo.wav');
      const res = await fetch('/api/voice/clone', { method: 'POST', body: fd });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        clone?: (typeof voiceClones)[number];
      };
      if (!res.ok || !json.clone) {
        setCloneMessage(json.error || 'Voice cloning failed.');
        return;
      }
      setCloneMessage(
        `Cloned "${json.clone.name}" (${json.clone.register}, F0 ${json.clone.f0Hz} Hz, engine: ${json.clone.engine}).`
      );
      setCloneName('');
      setCloneAudio(null);
      await loadClones();
      await onUpdateSettings({
        internetVoiceId: `clone:${json.clone.id}`,
        internetVoiceProvider: 'auto',
      });
    } finally {
      setCloningBusy(false);
    }
  };

  const deleteClone = async (id: string) => {
    const res = await fetch(`/api/voice/clone?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      if (settings.internetVoiceId === `clone:${id}`) {
        await onUpdateSettings({ internetVoiceId: '', internetVoiceProvider: 'auto' });
      }
      await loadClones();
    }
  };

  useEffect(() => {
    void loadProfiles();
    void loadClones();
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    if (!w.SpeechRecognition && !w.webkitSpeechRecognition) {
      preferServerSttRef.current = true;
      setBrowserNote(
        'Browser Web Speech API is unavailable — Push to Talk will use local mic + server Whisper STT (/api/voice/stt).'
      );
    }
    return () => {
      recRef.current?.stop();
      pttRecorderRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (openVisionRequest) {
      setVisionOpen(true);
      onConsumeVisionRequest?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openVisionRequest]);

  const stopSpeaking = () => {
    stopAllSpeech();
    pttRecorderRef.current?.stop();
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    if (phase === 'speak' || phase === 'listen') setPhase('idle');
  };
  useEffect(() => {
    stopSpeakingRef.current = stopSpeaking;
  });

  const speakText = async (text: string) => {
    if (!text.trim()) {
      setPhase('idle');
      return;
    }
    setPhase('speak');
    // Real server TTS first (local espeak-ng / Groq Orpheus), Web Speech fallback.
    speakViaTts(text, {
      language: settings.language,
      tone: settings.tone,
      profileId: settings.activeVoiceProfileId,
      voiceId: settings.internetVoiceId || undefined,
      voiceProvider: settings.internetVoiceProvider,
      onEnd: () => setPhase((p) => (p === 'speak' ? 'idle' : p)),
    });
  };

  const runVoiceTurn = async (spoken: string) => {
    setPhase('think');
    setReply('');
    const t0 = Date.now();
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ message: spoken, sessionId: 'voice', settings }),
      });
      const reader = res.body?.getReader();
      if (!reader) return;
      const decoder = new TextDecoder();
      let buf = '';
      let full = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const frames = buf.split('\n\n');
        buf = frames.pop() || '';
        for (const f of frames) {
          const ev = f.split('\n').find((l) => l.startsWith('event: '))?.slice(7).trim();
          const dl = f.split('\n').find((l) => l.startsWith('data: '))?.slice(6);
          if (!ev || !dl) continue;
          const payload = JSON.parse(dl) as Record<string, unknown>;
          if (ev === 'token') {
            full += String(payload.delta ?? '');
            setReply(full);
          } else if (ev === 'done') {
            setLatencyMs(Number(payload.latency_ms ?? Date.now() - t0));
          }
        }
      }

      if (settings.autoSpeak || full) {
        await speakText(full);
      } else {
        setPhase('idle');
      }
    } catch {
      setPhase('idle');
    }
  };

  const startServerSttCapture = async () => {
    if (pttRecorderRef.current) {
      pttRecorderRef.current.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicPermission('granted');
      const mr = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      let stopped = false;
      let audioCtx: AudioContext | null = null;
      let rafId = 0;
      let maxTimer: ReturnType<typeof setTimeout> | null = null;

      const finish = () => {
        if (stopped) return;
        stopped = true;
        if (rafId) cancelAnimationFrame(rafId);
        if (maxTimer) clearTimeout(maxTimer);
        pttRecorderRef.current = null;
        try {
          if (mr.state !== 'inactive') mr.stop();
        } catch {
          // ignore
        }
        stream.getTracks().forEach((t) => t.stop());
        void audioCtx?.close().catch(() => undefined);
      };

      pttRecorderRef.current = { stop: finish };

      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      mr.onstop = async () => {
        const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
        if (blob.size < 256) {
          setPhase('idle');
          return;
        }
        setPhase('understand');
        setTranscript('Transcribing via server Whisper STT…');
        try {
          const fd = new FormData();
          fd.append('audio', blob, 'speech.webm');
          fd.append('language', settings.language === 'hi' ? 'hi' : 'en');
          const res = await fetch('/api/voice/stt', { method: 'POST', body: fd });
          const json = (await res.json().catch(() => null)) as { transcript?: string; error?: string } | null;
          if (!res.ok || !json?.transcript?.trim()) {
            setBrowserNote(json?.error || `Transcription failed (HTTP ${res.status}).`);
            setTranscript('');
            setPhase('idle');
            return;
          }
          const text = json.transcript.trim();
          setTranscript(text);
          setBrowserNote(null);
          await runVoiceTurn(text);
        } catch (err) {
          setBrowserNote(err instanceof Error ? err.message : 'Server STT request failed.');
          setPhase('idle');
        }
      };

      setPhase('listen');
      setBrowserNote('Using server Whisper STT — speak now (auto-sends on pause, or click Push to Talk to send).');
      mr.start(250);

      // Silence auto-stop using Web Audio RMS so Push to Talk feels hands-free.
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          audioCtx = new AudioCtx();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 1024;
          source.connect(analyser);
          const data = new Uint8Array(analyser.fftSize);
          let heardSpeech = false;
          let silenceSince = 0;
          const startedAt = Date.now();
          const monitor = () => {
            if (stopped) return;
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              const v = (data[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            const now = Date.now();
            if (rms > 0.025) {
              heardSpeech = true;
              silenceSince = 0;
            } else if (heardSpeech && now - startedAt > 900) {
              if (!silenceSince) silenceSince = now;
              else if (now - silenceSince > 1300) {
                finish();
                return;
              }
            }
            rafId = requestAnimationFrame(monitor);
          };
          rafId = requestAnimationFrame(monitor);
        }
      } catch {
        // Fallback to manual stop / max timeout if AudioContext is unavailable
      }
      maxTimer = setTimeout(finish, 15000);
    } catch (err: any) {
      setMicPermission('denied');
      setBrowserNote(`Microphone access denied: ${err?.message || err?.name || 'permission error'}.`);
      setPhase('idle');
    }
  };

  const startVoiceCapture = (continuousWake = false) => {
    if (!continuousWake && pttRecorderRef.current) {
      pttRecorderRef.current.stop();
      return;
    }

    // Barge-in: immediately stop active TTS
    stopSpeaking();

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor || preferServerSttRef.current) {
      if (!continuousWake) {
        void startServerSttCapture();
      } else {
        setWakeEnabled(false);
        setBrowserNote('Continuous wake word requires browser Web Speech API; use Push to Talk with server Whisper STT.');
      }
      return;
    }

    // Ensure microphone permission before starting recognition
    if (micPermission !== 'granted') {
      setBrowserNote('Microphone permission not granted. Click "Fix Mic Permission" below.');
      return;
    }

    const rec = new Ctor();
    rec.continuous = continuousWake;
    rec.interimResults = true;
    rec.lang = settings.language === 'hi' ? 'hi-IN' : 'en-IN';
    recRef.current = rec;
    let networkAborted = false;
    setPhase('listen');
    setBrowserNote(null);

    rec.onresult = (ev) => {
      const idx = ev.results.length - 1;
      const item = ev.results[idx];
      const text = item?.[0]?.transcript || '';
      setTranscript(text);

      if (item.isFinal) {
        const wakeWord = (settings.wakeWord || 'Aura').toLowerCase();
        if (continuousWake) {
          const re = new RegExp(`\\b${wakeWord}\\b[,:\\s]*(.*)`, 'i');
          const m = text.match(re);
          if (m) {
            const cmd = (m[1] || '').trim() || 'Hello Aura';
            setPhase('understand');
            void runVoiceTurn(cmd);
          }
        } else {
          setPhase('understand');
          rec.stop();
          void runVoiceTurn(text);
        }
      }
    };

    rec.onerror = (ev: any) => {
      const errMsg = ev?.error || 'unknown';
      if (errMsg === 'network') {
        networkAborted = true;
        preferServerSttRef.current = true;
        try {
          rec.stop();
        } catch {
          // ignore
        }
        if (!continuousWake) {
          void startServerSttCapture();
        } else {
          setWakeEnabled(false);
          setPhase('idle');
          setBrowserNote(
            'Browser Web Speech API returned a network error (blocked/offline). Switched to server Whisper STT — use Push to Talk to speak.'
          );
        }
        return;
      }
      let msg = 'Speech recognition error.';
      if (errMsg === 'not-allowed') msg = 'Microphone access blocked by browser. Click "Fix Mic Permission".';
      else if (errMsg === 'no-speech') msg = 'No speech detected. Try again.';
      else if (errMsg === 'audio-capture') msg = 'No microphone found. Connect a mic and retry.';
      setBrowserNote(msg);
      setPhase('idle');
    };
    rec.onend = () => {
      if (networkAborted) return;
      if (continuousWake && wakeEnabled) {
        try {
          rec.start();
        } catch {
          setPhase('idle');
        }
      } else if (phase === 'listen') {
        setPhase('idle');
      }
    };
    rec.start();
  };
  useEffect(() => {
    startVoiceCaptureRef.current = startVoiceCapture;
  });

  // Background gesture/clap bridge: single clap toggles listen mode and
  // "stop_speech" / emergency stop cancels active speech from any view.
  useEffect(() => {
    const onToggleListen = () => {
      if (phaseRef.current === 'listen') {
        try {
          recRef.current?.stop();
        } catch {
          // ignore
        }
        setPhase('idle');
        return;
      }
      startVoiceCaptureRef.current(false);
    };
    const onStop = () => {
      stopSpeakingRef.current();
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setPhase('idle');
    };
    window.addEventListener('aura:voice:toggle-listen', onToggleListen);
    window.addEventListener('aura:voice:stop', onStop);
    return () => {
      window.removeEventListener('aura:voice:toggle-listen', onToggleListen);
      window.removeEventListener('aura:voice:stop', onStop);
    };
  }, []);

  const startBlobRecording = async (target: 'enroll' | 'verify') => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
        if (target === 'enroll') {
          setEnrollAudio(blob);
          setVaultMessage(`Recorded ${(blob.size / 1024).toFixed(1)} KB sample ready for enrollment.`);
        } else {
          void submitVerificationBlob(blob);
        }
        setRecordingFor(null);
      };
      mediaRecRef.current = mr;
      setRecordingFor(target);
      mr.start();
    } catch {
      setVaultMessage('Microphone permission denied or unavailable.');
    }
  };

  const stopBlobRecording = () => {
    mediaRecRef.current?.stop();
  };

  const enrollProfile = async () => {
    if (!enrollName.trim() || !consentChecked || !enrollAudio) {
      setVaultMessage('Name, mandatory consent declaration, and audio sample are required.');
      return;
    }
    const fd = new FormData();
    fd.append('name', enrollName.trim());
    fd.append('language', enrollLang);
    fd.append('tone', enrollTone);
    fd.append('consent', 'true');
    fd.append('audio', enrollAudio, enrollAudio instanceof File ? enrollAudio.name : 'sample.webm');

    const res = await fetch('/api/voice-profiles', { method: 'POST', body: fd });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setVaultMessage(json.error || 'Enrollment failed.');
      return;
    }
    setEnrollName('');
    setEnrollAudio(null);
    setConsentChecked(false);
    setVaultMessage('Voice profile enrolled: 32-D spectral voiceprint + 64-pt rhythm envelope extracted server-side.');
    await loadProfiles();
    onRefreshStats();
  };

  const issueVoiceChallenge = async () => {
    if (!challengeProfileId) return;
    setVerifyResult(null);
    const res = await fetch('/api/voice-profiles/challenge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId: challengeProfileId }),
    });
    if (res.ok) {
      const json = (await res.json()) as { challengePhrase: string; token: string; expiresAt: number };
      setChallengeData(json);
    }
  };

  const submitVerificationBlob = async (blob: Blob) => {
    if (!challengeData) return;
    const fd = new FormData();
    fd.append('token', challengeData.token);
    fd.append('audio', blob, blob instanceof File ? blob.name : 'attempt.webm');
    const res = await fetch('/api/voice-profiles/verify', { method: 'POST', body: fd });
    const json = (await res.json()) as {
      score: number;
      band: string;
      unlocked: boolean;
      reason: string;
      error?: string;
      session?: {
        id: string;
        voiceVerified: boolean;
        faceVerified: boolean;
        verifiedAt: number;
        ttlMs: number;
      } | null;
    };
    if (!res.ok) {
      setVaultMessage(json.error || 'Verification failed.');
      return;
    }
    setVerifyResult(json);
    setChallengeData(null);
    onRefreshStats();
    // A passing voice challenge unlocks the biometric auth gate: the verify
    // endpoint returns a server-issued session bound to this match.
    if (json.unlocked) {
      const stored = storeServerAuthSession(json.session);
      if (!stored) {
        setVaultMessage('Voice matched, but the server did not issue an auth session. Please retry.');
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Real-time voice pipeline */}
      <div className="glass-elevated rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-white">Real-Time Voice Loop (4-Phase Pipeline)</h3>
            <p className="text-xs text-slate-400">
              Wake word &ldquo;{settings.wakeWord}&rdquo; &rarr; Streaming ASR &rarr; Agent Think &rarr;
              Sentence TTS with Barge-in
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(['listen', 'understand', 'think', 'speak'] as const).map((p) => (
              <span
                key={p}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium uppercase ${
                  phase === p
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/40'
                    : 'bg-slate-900 text-slate-500'
                }`}
              >
                {p}
              </span>
            ))}
          </div>
        </div>

        {browserNote && (
          <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {browserNote}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {micPermission !== 'granted' && (
            <button
              onClick={requestMicPermission}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/15 px-4 py-2.5 text-sm font-medium text-amber-200 hover:border-amber-400"
            >
              <AlertCircle className="h-4 w-4" />
              Fix Mic Permission
            </button>
          )}
          <button
            onClick={() => startVoiceCapture(false)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-white ${
              phase === 'listen' && preferServerSttRef.current
                ? 'bg-emerald-600 hover:bg-emerald-500'
                : 'bg-indigo-600 hover:bg-indigo-500'
            }`}
          >
            <Mic className="h-4 w-4" />
            {phase === 'listen' && preferServerSttRef.current ? 'Listening… (Click to Send)' : 'Push to Talk'}
          </button>

          <button
            onClick={() => {
              const next = !wakeEnabled;
              setWakeEnabled(next);
              if (next) startVoiceCapture(true);
              else {
                recRef.current?.stop();
                setPhase('idle');
              }
            }}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition ${
              wakeEnabled
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                : 'border-slate-700 bg-slate-900/70 text-slate-300'
            }`}
          >
            <Radio className="h-4 w-4" />
            {wakeEnabled ? `Wake Word Active ("${settings.wakeWord}")` : `Arm Wake Word ("${settings.wakeWord}")`}
          </button>

          <button
            onClick={stopSpeaking}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2.5 text-sm font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-200"
          >
            {phase === 'speak' ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Square className="h-4 w-4" />}
            Barge-In / Stop
          </button>

          <label className="ml-auto inline-flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={settings.autoSpeak}
              onChange={(e) => void onUpdateSettings({ autoSpeak: e.target.checked })}
              className="rounded border-slate-700 bg-slate-900"
            />
            <Volume2 className="h-4 w-4 text-indigo-400" />
            Auto-speak replies
          </label>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
          <div className="space-y-2">
            <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60 p-2">
              <AuraCore state={PHASE_ORB[phase]} look={settings.orbStyle} label={phase.toUpperCase()} />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['orb', 'humanoid'] as const).map((look) => (
                <button
                  key={look}
                  onClick={() => void onUpdateSettings({ orbStyle: look })}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                    settings.orbStyle === look
                      ? 'border-indigo-500/50 bg-indigo-600/20 text-indigo-200'
                      : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  {look === 'orb' ? 'Neural Orb' : 'Sentinel Humanoid'}
                </button>
              ))}
            </div>
            <button
              onClick={() => setVisionOpen((v) => !v)}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                visionOpen
                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
                  : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-rose-500/40 hover:text-rose-200'
              }`}
            >
              <Camera className="h-3 w-3" />
              {visionOpen ? 'Vision Mode active' : 'Vision Mode (camera)'}
            </button>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase text-slate-400">Heard Transcript</p>
                <p className="mt-0.5 min-h-8 truncate text-sm text-slate-200">
                  {transcript || 'Waiting for speech...'}
                </p>
              </div>
              <Waveform
                active={phase === 'listen' || phase === 'speak'}
                color={phase === 'speak' ? 'cyan' : 'emerald'}
                bars={24}
                className="shrink-0"
              />
            </div>

            <div className="min-h-0 flex-1 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-medium uppercase text-slate-400">Spoken Answer</p>
                <div className="flex items-center gap-2">
                  {latencyMs !== null && <span className="text-[11px] text-emerald-400">{latencyMs} ms</span>}
                  {phase === 'speak' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-cyan-300">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
                      speaking
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-1 max-h-40 overflow-y-auto text-sm text-slate-200">
                {reply ? (
                  <MarkdownMessage content={reply} />
                ) : (
                  <p className="text-slate-500">No voice turn yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* OpenUltron Vision Mode (webcam, one frame per question) */}
      <VisionModePanel
        active={visionOpen}
        onClose={() => setVisionOpen(false)}
        language={settings.language}
        tone={settings.tone}
      />

      {/* Internet Neural Voices (Voice Studio) */}
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-cyan-400" />
              Internet Neural Voices (Voice Studio)
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Optional network neural voices from Edge TTS, ElevenLabs, and OpenAI. Server-side audio stays real; if the
              selected provider is not configured AURA reports why and falls back to the browser voice.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[10px]">
            {(
              [
                ['edge', 'Edge'],
                ['elevenlabs', 'ElevenLabs'],
                ['openai', 'OpenAI'],
              ] as const
            ).map(([id, label]) => (
              <span
                key={id}
                title={internetProviders[id]?.requirement}
                className={`rounded-full px-2 py-0.5 font-medium ${
                  internetProviders[id]?.available
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {label} {internetProviders[id]?.available ? 'ready' : 'not configured'}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            value={voiceQuery}
            onChange={(e) => setVoiceQuery(e.target.value)}
            placeholder="Search voices by name, locale or style (250 ms debounce)..."
            className="min-w-[200px] flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500"
          />
          <select
            value={settings.internetVoiceId}
            onChange={(e) => {
              const voiceId = e.target.value;
              const picked = internetVoices.find((v) => v.voiceId === voiceId);
              void onUpdateSettings({
                internetVoiceId: voiceId,
                internetVoiceProvider: picked ? picked.provider : 'auto',
              });
            }}
            className="min-w-[260px] flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
          >
            <option value="">Server default (espeak-ng / Groq Orpheus)</option>
            {internetVoices.map((v) => (
              <option key={`${v.provider}-${v.voiceId}`} value={v.voiceId}>
                {v.available ? '[ready] ' : '[not configured] '}
                {v.label} · {v.provider} · {v.locale}
              </option>
            ))}
          </select>
          {settings.internetVoiceId && (
            <button
              onClick={() => void onUpdateSettings({ internetVoiceId: '', internetVoiceProvider: 'auto' })}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 hover:border-rose-500/40"
            >
              Clear voice
            </button>
          )}
        </div>
        {settings.internetVoiceId && (
          <p className="text-[11px] text-slate-500">
            Active internet voice: <span className="font-mono text-cyan-300">{settings.internetVoiceId}</span>
            {internetVoices.find((v) => v.voiceId === settings.internetVoiceId)?.available
              ? ' — provider ready.'
              : ' — provider not configured; TTS falls back to browser speech with an explicit reason.'}
          </p>
        )}
        <div className="border-t border-slate-800/80 pt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-200">
              Copy / Clone Your Voice Demo ({voiceClones.length} saved)
            </span>
            <span className="text-[11px] text-slate-500">
              Acoustic F0/register matching (or ElevenLabs instant clone when ELEVENLABS_API_KEY is set)
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <input
              value={cloneName}
              onChange={(e) => setCloneName(e.target.value)}
              placeholder="Clone name (e.g. My Voice)"
              className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
            />
            <select
              value={cloneRegister}
              onChange={(e) => setCloneRegister(e.target.value as 'auto' | 'female' | 'male')}
              className="rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="auto">Register: Auto-detect</option>
              <option value="female">Register: Female</option>
              <option value="male">Register: Male</option>
            </select>
            <select
              value={cloneLang}
              onChange={(e) => setCloneLang(e.target.value as AuraLanguage)}
              className="rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="en">Language: English</option>
              <option value="hi">Language: Hindi</option>
            </select>
            <input
              type="file"
              accept="audio/*,.wav,.mp3,.webm,.ogg,.m4a"
              onChange={(e) => setCloneAudio(e.target.files?.[0] || null)}
              className="rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-300 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-0.5 file:text-[11px] file:text-cyan-300"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void submitVoiceClone()}
              disabled={cloningBusy}
              className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              {cloningBusy ? 'Cloning...' : 'Clone & Activate Voice'}
            </button>
            {cloneMessage && <span className="text-[11px] text-cyan-300">{cloneMessage}</span>}
          </div>
          {voiceClones.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {voiceClones.map((c) => {
                const active = settings.internetVoiceId === `clone:${c.id}`;
                return (
                  <div
                    key={c.id}
                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] ${
                      active
                        ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-200'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300'
                    }`}
                  >
                    <button
                      onClick={() =>
                        void onUpdateSettings({ internetVoiceId: `clone:${c.id}`, internetVoiceProvider: 'auto' })
                      }
                      className="font-medium hover:underline"
                    >
                      {c.name} ({c.register} · {c.f0Hz}Hz)
                    </button>
                    <button
                      onClick={() => void deleteClone(c.id)}
                      className="text-slate-500 hover:text-rose-400"
                      title="Delete clone"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Voice Vault */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Voice Vault &amp; Consent-Gated Enrollment</h3>
              <p className="text-xs text-slate-400">
                Engine: {cloningInfo?.prototype || 'cloud default'} (Prod: {cloningInfo?.productionTarget || 'XTTS-v2'})
              </p>
            </div>
            <UserCheck className="h-4 w-4 text-indigo-400" />
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <input
              value={enrollName}
              onChange={(e) => setEnrollName(e.target.value)}
              placeholder="Profile name"
              className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <select
              value={enrollLang}
              onChange={(e) => setEnrollLang(e.target.value as AuraLanguage)}
              className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
            >
              <option value="en">English</option>
              <option value="hi">Hindi</option>
            </select>
            <select
              value={enrollTone}
              onChange={(e) => setEnrollTone(e.target.value as PersonaTone)}
              className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
            >
              <option value="friendly">Friendly</option>
              <option value="formal">Formal</option>
            </select>
          </div>

          <label className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Mandatory Consent Declaration: I confirm this audio is my own voice or used with the
              speaker&rsquo;s documented consent.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {recordingFor === 'enroll' ? (
              <button
                onClick={stopBlobRecording}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-medium text-white"
              >
                <MicOff className="h-3.5 w-3.5" />
                Stop Recording
              </button>
            ) : (
              <button
                onClick={() => void startBlobRecording('enroll')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
              >
                <Mic className="h-3.5 w-3.5 text-indigo-400" />
                Record 6s Sample
              </button>
            )}

            <label className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 hover:border-indigo-500/50">
              Upload WAV/WebM
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setEnrollAudio(f);
                    setVaultMessage(`Loaded ${f.name} (${(f.size / 1024).toFixed(1)} KB).`);
                  }
                }}
              />
            </label>

            <button
              onClick={() => void enrollProfile()}
              className="ml-auto rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Enroll Profile
            </button>
          </div>

          {vaultMessage && <p className="text-xs text-indigo-300">{vaultMessage}</p>}

          <div className="space-y-2 pt-2">
            {profiles.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-white">{p.name}</span>
                    {p.isPrimary && (
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                        Primary
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400">
                      {p.language.toUpperCase()} &middot; {p.tone} &middot; CV {p.cv}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500">{p.cloningEngine}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={async () => {
                      await fetch('/api/voice-profiles', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: p.id, action: 'setPrimary' }),
                      });
                      await loadProfiles();
                      onRefreshStats();
                    }}
                    className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
                  >
                    Activate
                  </button>
                  <button
                    onClick={async () => {
                      await fetch(`/api/voice-profiles?id=${p.id}`, { method: 'DELETE' });
                      await loadProfiles();
                      onRefreshStats();
                    }}
                    className="rounded-lg p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Challenge-response verification */}
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Challenge-Response Voice Unlock</h3>
              <p className="text-xs text-slate-400">
                Single-use 3-word spoken challenge (60 s TTL). Spectral voiceprint + rhythm envelope + anti-flat-tone defence; server-side audio analysis only.
              </p>
            </div>
            <KeyRound className="h-4 w-4 text-amber-400" />
          </div>

          <div className="flex gap-2">
            <select
              value={challengeProfileId}
              onChange={(e) => setChallengeProfileId(e.target.value)}
              className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200"
            >
              <option value="">Select enrolled profile...</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.language}/{p.tone})
                </option>
              ))}
            </select>
            <button
              onClick={() => void issueVoiceChallenge()}
              disabled={!challengeProfileId}
              className="rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"
            >
              Issue Challenge
            </button>
          </div>

          {challengeData && (
            <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-4 space-y-3">
              <p className="text-xs text-indigo-300">Speak this 3-word challenge phrase (60 s TTL):</p>
              <p className="text-lg font-bold tracking-wide text-white">{challengeData.challengePhrase}</p>
              <div className="flex flex-wrap gap-2">
                {recordingFor === 'verify' ? (
                  <button
                    onClick={stopBlobRecording}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-medium text-white"
                  >
                    <MicOff className="h-3.5 w-3.5" />
                    Stop &amp; Verify
                  </button>
                ) : (
                  <button
                    onClick={() => void startBlobRecording('verify')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-medium text-white"
                  >
                    <Mic className="h-3.5 w-3.5" />
                    Record Attempt
                  </button>
                )}

                <label className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200">
                  Upload WAV Attempt
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void submitVerificationBlob(f);
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {verifyResult && (
            <div
              className={`rounded-xl border p-4 text-xs ${
                verifyResult.band === 'pass'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : verifyResult.band === 'review'
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              }`}
            >
              <div className="flex items-center justify-between font-semibold">
                <span className="inline-flex items-center gap-1.5 uppercase">
                  {verifyResult.unlocked ? <CheckCircle2 className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
                  Band: {verifyResult.band}
                </span>
                <span>Score: {verifyResult.score}</span>
              </div>
              <p className="mt-1">{verifyResult.reason}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
