/**
 * Browser-side speech output helper.
 *
 * Tries the real server TTS pipeline (`POST /api/tts`: local espeak-ng or Groq
 * Orpheus) and plays the returned audio blob. When the server has no engine
 * (HTTP 503) or audio playback fails, it falls back to the Web Speech API.
 * Every player shares one active handle so any view or gesture can stop speech.
 */

export interface SpeakOptions {
  language?: 'en' | 'hi';
  tone?: 'formal' | 'friendly';
  profileId?: string | null;
  voiceId?: string | null;
  voiceProvider?: string | null;
  rate?: number;
  onStart?: () => void;
  onEnd?: () => void;
}

export interface SpeakHandle {
  cancel: () => void;
}

let activeHandle: SpeakHandle | null = null;
let sequence = 0;

/** Stop server audio and browser speechSynthesis everywhere. */
export function stopAllSpeech(): void {
  const current = activeHandle;
  activeHandle = null;
  if (current) {
    try {
      current.cancel();
    } catch {
      // ignore
    }
  }
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
}

export function speakViaTts(text: string, opts: SpeakOptions = {}): SpeakHandle {
  const spoken = text.trim();
  if (!spoken) {
    opts.onEnd?.();
    return { cancel: () => undefined };
  }

  stopAllSpeech();
  const token = ++sequence;
  const controller = new AbortController();
  let finished = false;
  let cancelled = false;
  let audio: HTMLAudioElement | null = null;
  let objectUrl: string | null = null;
  let usingBrowser = false;

  const cleanupAudio = () => {
    if (audio) {
      try {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch {
        // ignore
      }
      audio = null;
    }
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
      objectUrl = null;
    }
  };

  const finish = (fireEnd: boolean) => {
    if (finished) return;
    finished = true;
    cleanupAudio();
    if (activeHandle === handle) activeHandle = null;
    if (fireEnd && !cancelled) opts.onEnd?.();
  };

  const handle: SpeakHandle = {
    cancel: () => {
      cancelled = true;
      try {
        controller.abort();
      } catch {
        // ignore
      }
      cleanupAudio();
      if (usingBrowser && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
      finish(false);
    },
  };
  activeHandle = handle;

  const speakWithBrowser = () => {
    if (cancelled || finished || token !== sequence) return;
    cleanupAudio();
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      finish(true);
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(spoken.slice(0, 4000));
    utter.lang = opts.language === 'hi' ? 'hi-IN' : 'en-IN';
    utter.pitch = opts.tone === 'formal' ? 0.94 : 1.05;
    utter.rate = opts.rate ?? 1.02;
    utter.onend = () => finish(true);
    utter.onerror = () => finish(true);
    usingBrowser = true;
    synth.speak(utter);
  };

  void (async () => {
    try {
      opts.onStart?.();
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: spoken.slice(0, 4000),
          ...(opts.profileId ? { profileId: opts.profileId } : {}),
          ...(opts.voiceId ? { voiceId: opts.voiceId } : {}),
          ...(opts.voiceProvider && opts.voiceProvider !== 'auto' ? { voiceProvider: opts.voiceProvider } : {}),
          ...(opts.language ? { language: opts.language } : {}),
          ...(opts.tone ? { tone: opts.tone } : {}),
        }),
        signal: controller.signal,
      });
      if (cancelled || token !== sequence) return;
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.startsWith('audio/')) {
        speakWithBrowser();
        return;
      }
      const blob = await res.blob();
      if (cancelled || token !== sequence) return;
      if (blob.size === 0) {
        speakWithBrowser();
        return;
      }
      objectUrl = URL.createObjectURL(blob);
      const el = new Audio(objectUrl);
      audio = el;
      el.onended = () => finish(true);
      el.onerror = () => {
        if (!cancelled && token === sequence) speakWithBrowser();
      };
      await el.play();
    } catch (err) {
      if (cancelled || token !== sequence) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      speakWithBrowser();
    }
  })();

  return handle;
}
