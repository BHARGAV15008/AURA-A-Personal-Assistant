import crypto from 'node:crypto';
import { resolveUserFromRequest } from '@/lib/auth';
import { hasAuthorizedExecutionSession } from '@/lib/auth-gate';
import { getDb, getSettings } from '@/lib/db';
import { INSTANT_TOOL_TIERS, runInstantCommand } from '@/lib/instant-commands';
import { createActionReceipt } from '@/lib/policy';

export const runtime = 'nodejs';

const RECEIPT_TOOLS = new Set([
  'media_control',
  'brightness_control',
  'clipboard_write',
  'screenshot',
  'screen_look',
  'open_url',
  'open_app',
  'lock',
  'voice_forget',
]);

/** Run an OpenUltron-style instant command (no AI call). Returns matched:false if it is a normal request. */
export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as { text?: string; sessionId?: string };
  const text = String(body.text ?? '').trim();
  if (!text) return Response.json({ error: 'text is required.' }, { status: 400 });

  const settings = getSettings(authCtx.userId);
  const started = Date.now();
  const executionAuthorized = hasAuthorizedExecutionSession(req.headers.get('x-auth-session'));
  const result = await runInstantCommand(text, {
    userId: authCtx.userId,
    settings,
    authorized: executionAuthorized,
  });
  if (!result) {
    return Response.json({ matched: false, reply: null, hint: 'Not an instant command; send it to /api/chat.' });
  }
  if (result.blocked) {
    return Response.json(
      {
        ok: false,
        authorized: false,
        matched: true,
        tool: result.tool,
        reply: result.reply,
        error: result.reply,
        httpStatus: 403,
      },
      { status: 403 }
    );
  }

  const latencyMs = Date.now() - started;
  const sessionId = String(body.sessionId ?? 'instant').trim() || 'instant';
  try {
    const db = getDb();
    db.prepare(
      'INSERT INTO tool_calls (id, session_id, message_id, tool, args_json, result_json, tier, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      crypto.randomUUID(),
      sessionId,
      null,
      result.tool,
      JSON.stringify(result.args),
      JSON.stringify({ ok: result.ok, reply: result.reply }),
      INSTANT_TOOL_TIERS[result.tool] ?? 0,
      latencyMs,
      new Date().toISOString()
    );
  } catch {
    // Non-fatal audit write failure
  }
  if (RECEIPT_TOOLS.has(result.tool)) {
    try {
      createActionReceipt({
        userId: authCtx.userId,
        tool: result.tool,
        tier: (INSTANT_TOOL_TIERS[result.tool] ?? 1) as 0 | 1 | 2,
        argsSummary: JSON.stringify(result.args).slice(0, 100),
        status: result.ok ? 'executed' : 'blocked',
        reversibleHours: 0,
        args: result.args,
        result: { ok: result.ok, reply: result.reply },
      });
    } catch {
      // Non-fatal receipt failure
    }
  }

  return Response.json({ matched: true, latencyMs, ...result });
}

/** List the instant-command surface for the UI / docs. */
export async function GET() {
  return Response.json({
    engine: 'deterministic-fast-path',
    latencyTargetMs: 100,
    tools: INSTANT_TOOL_TIERS,
    examples: [
      "what's the time",
      'set the volume to 30%',
      'mute',
      'pause',
      'next track',
      'set brightness to 60%',
      'lock my screen',
      'take a screenshot',
      "what's on my screen",
      "what's in my clipboard",
      'copy hello world to clipboard',
      'open brave',
      'open github.com',
      'system check',
      'humanoid mode',
      'back to the orb',
      'pilot mode',
      'vision mode',
    ],
  });
}
