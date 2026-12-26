import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { evaluateAuthGate, getAuthSession } from '@/lib/auth-gate';

export const runtime = 'nodejs';

/**
 * Middleware for the biometric auth gate.
 * Protects tool execution, gesture/pointer execution, MCP tool calls, workflow
 * runs, community tool registration and security workbench mutations.
 * Unauthorized requests receive HTTP 403.
 *
 * IMPORTANT: the client only supplies `x-auth-session`; the verified factors
 * (voice / face) are read from the server-side session row. Any
 * `x-auth-voice` / `x-auth-face` headers sent by clients are ignored.
 */

type ProtectedRule = {
  prefix: string;
  /** HTTP methods that require a verified session; omitted = every method. */
  methods?: string[];
};

const PROTECTED_RULES: ProtectedRule[] = [
  { prefix: '/api/tools/run' },
  { prefix: '/api/model-lab/runs', methods: ['POST'] },
  { prefix: '/api/gesture', methods: ['POST', 'PUT', 'PATCH', 'DELETE'] },
  { prefix: '/api/workflows/run', methods: ['POST'] },
  { prefix: '/api/agents/swarm', methods: ['POST'] },
  { prefix: '/api/mcp', methods: ['POST'] },
  { prefix: '/api/tools/sdk', methods: ['POST'] },
  { prefix: '/api/security', methods: ['POST', 'PUT', 'PATCH', 'DELETE'] },
];

// Auth-gate management endpoints are not middleware-protected;
// the route handlers issue sessions only after a real biometric match.
const AUTH_GATE_MANAGE_PATHS = ['/api/auth-gate'];

function matchRule(pathname: string, method: string): ProtectedRule | null {
  for (const rule of PROTECTED_RULES) {
    if (!pathname.startsWith(rule.prefix)) continue;
    if (rule.methods && !rule.methods.includes(method)) continue;
    return rule;
  }
  return null;
}

function actionFor(pathname: string): 'gesture' | 'voice' | 'desktop' | 'filesystem' | 'system' {
  if (pathname.startsWith('/api/gesture')) return 'gesture';
  if (pathname.startsWith('/api/tools/run') || pathname.startsWith('/api/mcp')) return 'system';
  return 'system';
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow auth-gate management endpoints through (enroll, verify); their route
  // handlers enforce verification before issuing any session.
  if (AUTH_GATE_MANAGE_PATHS.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const rule = matchRule(pathname, request.method);
  if (!rule) return NextResponse.next();

  // Read-only calls (GET /api/gesture capability report, GET /api/mcp catalog)
  // are not matched above and remain public.
  const sessionId = request.headers.get('x-auth-session') || null;
  const session = sessionId ? getAuthSession(sessionId) : null;
  const verifiedVoice = Boolean(session?.voiceVerified);
  const verifiedFace = Boolean(session?.faceVerified);

  const result = evaluateAuthGate(actionFor(pathname), sessionId, verifiedVoice, verifiedFace);

  if (!result.authorized) {
    return NextResponse.json(
      {
        ok: false,
        authorized: false,
        reason: result.reason || 'Voice OR face verification required.',
        httpStatus: result.httpStatus,
      },
      { status: result.httpStatus }
    );
  }

  // Attach the verified session id for downstream route handlers.
  const response = NextResponse.next();
  response.headers.set('x-auth-authorized', 'true');
  if (sessionId) response.headers.set('x-auth-session', sessionId);
  response.headers.set('x-auth-mode', result.mode);
  return response;
}

export const config = {
  matcher: ['/api/:path*'],
};
