import crypto from 'node:crypto';
import { resolveUserFromRequest } from '@/lib/auth';
import { hasAuthorizedExecutionSession } from '@/lib/auth-gate';
import { getDb, getSettings } from '@/lib/db';
import { runAgentLoop } from '@/lib/llm';
import { extractAndStoreMemoriesAsync } from '@/lib/memory-extract';
import { checkRateLimit, consumeQuota, createActionReceipt, redactSensitiveOutput } from '@/lib/policy';
import { INSTANT_TOOL_TIERS, runInstantCommand } from '@/lib/instant-commands';
import type { AuraSettings, KbSearchHit } from '@/lib/types';

const INSTANT_RECEIPT_TOOLS = new Set([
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

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('sessionId') || 'default';
  const authCtx = resolveUserFromRequest(req);
  const rl = checkRateLimit(`chat:${authCtx.userId}`);
  if (!rl.allowed) {
    return Response.json({ error: 'Rate limit exceeded. Please retry shortly.' }, { status: 429 });
  }
  const quota = consumeQuota(authCtx.userId, authCtx.tier, 'chat', 1);
  if (!quota.allowed) {
    return Response.json({ error: quota.reason, quotas: quota.snapshot }, { status: 429 });
  }

  const db = getDb();
  const rows = db
    .prepare(
      'SELECT id, session_id, role, content, tool_calls_json, citations_json, latency_ms, created_at FROM messages WHERE session_id = ? AND user_id = ? ORDER BY created_at ASC LIMIT 100'
    )
    .all(sessionId, authCtx.userId) as Array<{
    id: string;
    session_id: string;
    role: string;
    content: string;
    tool_calls_json: string | null;
    citations_json: string | null;
    latency_ms: number | null;
    created_at: string;
  }>;

  return Response.json({
    sessionId,
    messages: rows.map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      role: r.role,
      content: r.content,
      toolCalls: r.tool_calls_json ? JSON.parse(r.tool_calls_json) : [],
      citations: r.citations_json ? JSON.parse(r.citations_json) : [],
      latencyMs: r.latency_ms,
      createdAt: r.created_at,
    })),
  });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('sessionId') || 'default';
  const authCtx = resolveUserFromRequest(req);
  const rl = checkRateLimit(`chat:${authCtx.userId}`);
  if (!rl.allowed) {
    return Response.json({ error: 'Rate limit exceeded. Please retry shortly.' }, { status: 429 });
  }
  const quota = consumeQuota(authCtx.userId, authCtx.tier, 'chat', 1);
  if (!quota.allowed) {
    return Response.json({ error: quota.reason, quotas: quota.snapshot }, { status: 429 });
  }

  const db = getDb();
  db.prepare('DELETE FROM messages WHERE session_id = ? AND user_id = ?').run(sessionId, authCtx.userId);
  return Response.json({ ok: true, sessionId });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    message?: string;
    sessionId?: string;
    settings?: Partial<AuraSettings>;
  };

  const message = String(body.message ?? '').trim();
  const sessionId = String(body.sessionId ?? 'default').trim() || 'default';
  if (!message) {
    return Response.json({ error: 'Message is required.' }, { status: 400 });
  }

  const authCtx = resolveUserFromRequest(req);
  // Chat itself stays available, but side-effect tools and instant commands need
  // a server-verified voice/face session (x-auth-session header from client-auth).
  const executionAuthorized = hasAuthorizedExecutionSession(req.headers.get('x-auth-session'));
  const rl = checkRateLimit(`chat:${authCtx.userId}`);
  if (!rl.allowed) {
    return Response.json({ error: 'Rate limit exceeded. Please retry shortly.' }, { status: 429 });
  }
  const quota = consumeQuota(authCtx.userId, authCtx.tier, 'chat', 1);
  if (!quota.allowed) {
    return Response.json({ error: quota.reason, quotas: quota.snapshot }, { status: 429 });
  }

  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('INSERT OR IGNORE INTO sessions (id, title, created_at, user_id) VALUES (?, ?, ?, ?)').run(
    sessionId,
    sessionId === 'voice' ? 'Voice Loop' : 'Primary Chat',
    now,
    authCtx.userId
  );

  const storedSettings = getSettings(authCtx.userId);
  const effectiveSettings: AuraSettings = { ...storedSettings, ...(body.settings ?? {}) };

  const historyRows = db
    .prepare('SELECT role, content FROM messages WHERE session_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 12')
    .all(sessionId, authCtx.userId) as Array<{ role: string; content: string }>;
  const history = historyRows.reverse();

  db.prepare(
    'INSERT INTO messages (id, session_id, user_id, role, content, tool_calls_json, citations_json, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), sessionId, authCtx.userId, 'user', message, null, null, null, now);

  const encoder = new TextEncoder();
  const startedAt = Date.now();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      const toolCalls: Array<{ name: string; args: Record<string, unknown>; result?: unknown }> = [];
      let citations: KbSearchHit[] = [];

      try {
        // Instant command fast path (OpenUltron): deterministic replies with no AI call.
        const instant =
          effectiveSettings.instantCommands === false
            ? null
            : await runInstantCommand(message, {
                userId: authCtx.userId,
                settings: effectiveSettings,
                authorized: executionAuthorized,
              });

        if (instant) {
          const latencyMs = Date.now() - startedAt;
          const instantToolCall = { name: instant.tool, args: instant.args, result: { ok: instant.ok, reply: instant.reply } };
          try {
            db.prepare(
              'INSERT INTO tool_calls (id, session_id, message_id, tool, args_json, result_json, tier, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).run(
              crypto.randomUUID(),
              sessionId,
              null,
              instant.tool,
              JSON.stringify(instant.args),
              JSON.stringify({ ok: instant.ok, reply: instant.reply }),
              INSTANT_TOOL_TIERS[instant.tool] ?? 0,
              latencyMs,
              new Date().toISOString()
            );
          } catch {
            // Non-fatal audit write failure
          }
          if (INSTANT_RECEIPT_TOOLS.has(instant.tool)) {
            try {
              createActionReceipt({
                userId: authCtx.userId,
                tool: instant.tool,
                tier: (INSTANT_TOOL_TIERS[instant.tool] ?? 1) as 0 | 1 | 2,
                argsSummary: JSON.stringify(instant.args).slice(0, 100),
                status: instant.ok ? 'executed' : 'blocked',
                reversibleHours: 0,
                args: instant.args,
                result: { ok: instant.ok, reply: instant.reply },
              });
            } catch {
              // Non-fatal receipt failure
            }
          }

          send('tool_call', { name: instant.tool, args: instant.args });
          send('tool_result', { name: instant.tool, result: { ok: instant.ok, reply: instant.reply } });
          db.prepare(
            'INSERT INTO messages (id, session_id, user_id, role, content, tool_calls_json, citations_json, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).run(
            crypto.randomUUID(),
            sessionId,
            authCtx.userId,
            'assistant',
            instant.reply,
            JSON.stringify([instantToolCall]),
            JSON.stringify([]),
            latencyMs,
            new Date().toISOString()
          );
          send('token', { delta: instant.reply });
          send('done', {
            latency_ms: latencyMs,
            mode: effectiveSettings.mode,
            language: effectiveSettings.language,
            instant: true,
            tool: instant.tool,
            action: instant.action,
            extractedMemories: 0,
          });
          return;
        }

        const reply = await runAgentLoop(message, history, effectiveSettings, sessionId, {
          onToken: (delta) => send('token', { delta }),
          onToolCall: (name, args) => {
            toolCalls.push({ name, args });
            send('tool_call', { name, args });
          },
          onToolResult: (name, result) => {
            const match = [...toolCalls].reverse().find((t) => t.name === name && t.result === undefined);
            if (match) match.result = result;
            send('tool_result', { name, result });
          },
          onCitation: (hits) => {
            citations = hits;
            send('citation', { hits });
          },
        }, authCtx.userId, { executionAuthorized });

        const latencyMs = Date.now() - startedAt;
        const profileId = effectiveSettings.activeVoiceProfileId || 'default';
        const extracted = extractAndStoreMemoriesAsync(message, sessionId, profileId);

        db.prepare(
          'INSERT INTO messages (id, session_id, user_id, role, content, tool_calls_json, citations_json, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(
          crypto.randomUUID(),
          sessionId,
          authCtx.userId,
          'assistant',
          reply,
          JSON.stringify(toolCalls),
          JSON.stringify(citations),
          latencyMs,
          new Date().toISOString()
        );

        send('done', {
          latency_ms: latencyMs,
          mode: effectiveSettings.mode,
          language: effectiveSettings.language,
          extractedMemories: extracted.length,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unexpected agent loop error.';
        send('token', { delta: redactSensitiveOutput(message).sanitized });
        send('done', { latency_ms: Date.now() - startedAt, error: true });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
