import { resolveUserFromRequest } from '@/lib/auth';
import {
  evaluateAuthGate,
  issueVerifiedSession,
  getAuthSession,
  lockAuthSession,
  enrollFaceProfile,
  issueFaceChallenge,
  verifyFaceLiveness,
  listFaceProfiles,
  deleteFaceProfile,
  DEFAULT_MODE,
} from '@/lib/auth-gate';
import type { AuthPolicyMode } from '@/lib/auth-gate';
import { deleteVoiceProfile, listVoiceProfiles } from '@/lib/voiceprint';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action') as
    | 'gesture'
    | 'voice'
    | 'desktop'
    | 'filesystem'
    | 'system'
    | null;
  const sessionId = searchParams.get('sessionId') || null;
  const session = sessionId ? getAuthSession(sessionId) : null;
  // Factors come from the stored session only; query flags are never trusted.
  const verifiedVoice = Boolean(session?.voiceVerified);
  const verifiedFace = Boolean(session?.faceVerified);

  if (action) {
    const result = evaluateAuthGate(action, sessionId, verifiedVoice, verifiedFace);
    return Response.json(result, { status: result.httpStatus });
  }

  // Return current session status
  return Response.json({
    mode: DEFAULT_MODE,
    session: session
      ? {
          id: session.id,
          voiceVerified: session.voiceVerified,
          faceVerified: session.faceVerified,
          locked: session.locked,
          lockReason: session.lockReason,
          ttlMs: session.ttlMs,
          verifiedAt: session.verifiedAt,
        }
      : null,
    voiceProfilesCount: listVoiceProfiles(authCtx.userId).length,
    faceProfilesCount: listFaceProfiles().length,
  });
}

const VOICE_MOVED_MESSAGE =
  'Voice profiles are managed by /api/voice-profiles (audio enrollment) and /api/voice-profiles/verify (challenge-response). Client-computed embeddings are not accepted.';

export async function POST(req: Request) {
  resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as {
    action?:
      | 'enroll-voice'
      | 'verify-voice'
      | 'enroll-face'
      | 'face-challenge'
      | 'verify-face'
      | 'create-session'
      | 'lock'
      | 'unlock';
    sessionId?: string;
    name?: string;
    embedding?: string;
    signature?: string;
    appearancePatch?: string;
    challengeToken?: string;
    frames?: unknown;
    mode?: AuthPolicyMode;
    voice?: boolean;
    face?: boolean;
    reason?: string;
  };

  switch (body.action) {
    case 'enroll-voice':
    case 'verify-voice': {
      // Legacy client-computed embedding endpoints are retired: voice
      // enrollment/verification requires server-side extraction from audio.
      return Response.json(
        { ok: false, error: VOICE_MOVED_MESSAGE, endpoint: '/api/voice-profiles' },
        { status: 410 }
      );
    }

    case 'enroll-face': {
      if (!body.name || !body.signature || !body.appearancePatch) {
        return Response.json(
          { ok: false, error: 'name, signature and appearancePatch required.' },
          { status: 400 }
        );
      }
      const res = enrollFaceProfile(body.name, body.signature, body.appearancePatch);
      return Response.json(res, { status: res.ok ? 200 : 400 });
    }

    case 'face-challenge': {
      const challenge = issueFaceChallenge();
      return Response.json({ ok: true, ...challenge });
    }

    case 'verify-face': {
      if (body.signature && !body.frames) {
        return Response.json(
          {
            ok: false,
            error:
              'Single-frame face descriptors are not accepted. Request action "face-challenge", then submit multi-frame liveness capture (challengeToken + frames[]).',
          },
          { status: 400 }
        );
      }
      if (!body.challengeToken || !body.frames) {
        return Response.json(
          {
            ok: false,
            error: 'challengeToken and frames[] are required. Request action "face-challenge" first.',
          },
          { status: 400 }
        );
      }
      const res = verifyFaceLiveness(body.frames, { challengeToken: body.challengeToken });
      if (!res.ok) {
        const status = res.httpStatus && res.httpStatus >= 400 ? res.httpStatus : 401;
        const { httpStatus: _status, ok: _ok, error, ...rest } = res;
        return Response.json({ ok: false, error, ...rest }, { status });
      }
      // The server issues the session only after liveness + descriptor match.
      const session = issueVerifiedSession({
        face: true,
        existingSessionId: body.sessionId ?? null,
      });
      return Response.json(
        {
          ok: true,
          matchedId: res.matchedId,
          score: res.score,
          liveness: res.liveness,
          session,
        },
        { status: 200 }
      );
    }

    case 'create-session': {
      return Response.json(
        {
          ok: false,
          error:
            'Sessions are issued only by verified biometric endpoints (/api/auth-gate verify-face or /api/voice-profiles/verify). Client-asserted sessions are not accepted.',
        },
        { status: 403 }
      );
    }

    case 'lock': {
      if (!body.sessionId) {
        return Response.json({ ok: false, error: 'sessionId required.' }, { status: 400 });
      }
      const existing = getAuthSession(body.sessionId);
      if (!existing) {
        return Response.json({ ok: false, error: 'Session not found or expired.' }, { status: 404 });
      }
      lockAuthSession(body.sessionId, body.reason || 'Manually locked.');
      return Response.json({ ok: true });
    }

    case 'unlock': {
      return Response.json(
        {
          ok: false,
          error:
            'Locked sessions cannot be unlocked directly. Re-verify your voice or face to receive a new session.',
        },
        { status: 403 }
      );
    }

    default:
      return Response.json({ ok: false, error: 'Unknown or missing action.' }, { status: 400 });
  }
}

export async function PUT(req: Request) {
  resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    mode?: AuthPolicyMode;
  };
  if (body.id && body.mode) {
    // mode change would require session update; keep simple: just return current mode
    return Response.json({ ok: true, mode: DEFAULT_MODE });
  }
  return Response.json({ ok: false, error: 'id and mode required.' }, { status: 400 });
}

export async function DELETE(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type'); // 'voice' | 'face'
  const id = searchParams.get('id');
  if (!type || !id) {
    return Response.json({ ok: false, error: 'type and id required.' }, { status: 400 });
  }
  if (type === 'voice') {
    const res = deleteVoiceProfile(id, authCtx.userId);
    return Response.json(res, { status: res.ok ? 200 : 400 });
  }
  if (type === 'face') {
    const res = deleteFaceProfile(id);
    return Response.json(res, { status: res.ok ? 200 : 400 });
  }
  return Response.json({ ok: false, error: 'Invalid type.' }, { status: 400 });
}
