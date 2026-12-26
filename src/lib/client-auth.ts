'use client';

export interface ClientAuthSession {
  id: string;
  voiceVerified: boolean;
  faceVerified: boolean;
  verifiedAt: number;
  ttlMs: number;
}

const STORAGE_KEY = 'aura.auth.session.v1';

/**
 * Read the locally stored biometric auth session (if any) and drop it once expired.
 */
export function getClientAuthSession(): ClientAuthSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as ClientAuthSession;
    if (!session?.id) return null;
    const ttl = session.ttlMs || 15 * 60 * 1000;
    if (Date.now() - session.verifiedAt > ttl) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

/**
 * Headers to attach to protected API calls (`/api/tools/run`, `/api/gesture`, etc.).
 * Only the server-issued session ID is sent; the server looks up which factors
 * (voice / face) that session actually verified — client-asserted flags are ignored.
 * Returns an empty object when the owner has not verified voice/face yet, so the
 * server can return an explicit 403 that callers surface to the user.
 */
export function authHeaders(): Record<string, string> {
  const session = getClientAuthSession();
  if (!session) return {};
  return { 'x-auth-session': session.id };
}

export function clearClientAuthSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  notifyAuthChanged();
}

function notifyAuthChanged(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('aura:auth:changed'));
  } catch {
    // ignore
  }
}

function storeClientAuthSession(session: ClientAuthSession): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
  notifyAuthChanged();
}

/**
 * Persist a server-issued auth session returned by a successful biometric verify
 * call (`/api/auth-gate` verify-face with liveness or `/api/voice-profiles/verify`).
 * The browser can no longer mint sessions on its own.
 */
export function storeServerAuthSession(
  session: Partial<ClientAuthSession> | null | undefined
): ClientAuthSession | null {
  if (typeof window === 'undefined') return null;
  if (!session || typeof session.id !== 'string' || !session.id) return null;
  const stored: ClientAuthSession = {
    id: session.id,
    voiceVerified: Boolean(session.voiceVerified),
    faceVerified: Boolean(session.faceVerified),
    verifiedAt: typeof session.verifiedAt === 'number' ? session.verifiedAt : Date.now(),
    ttlMs: typeof session.ttlMs === 'number' && session.ttlMs > 0 ? session.ttlMs : 15 * 60 * 1000,
  };
  if (!stored.voiceVerified && !stored.faceVerified) return null;
  storeClientAuthSession(stored);
  return stored;
}
