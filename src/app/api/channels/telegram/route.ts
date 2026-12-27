import { getSettings } from '@/lib/db';
import { runAgentLoop } from '@/lib/llm';
import { redactSensitiveOutput } from '@/lib/policy';

export const runtime = 'nodejs';

interface TelegramUpdate {
  message?: {
    chat?: { id?: number | string };
    from?: { first_name?: string };
    text?: string;
  };
  chatId?: string | number;
  text?: string;
}

function telegramToken(): string {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
}

async function sendTelegramMessage(token: string, chatId: string, text: string) {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4096) }),
    signal: AbortSignal.timeout(10000),
  });
  const json = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: { message_id?: number }; description?: string };
  return { ok: Boolean(json.ok), messageId: json.result?.message_id, description: json.description };
}

export async function GET() {
  const token = telegramToken();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim() || '';
  if (!token) {
    return Response.json({
      configured: false,
      note: 'Set TELEGRAM_BOT_TOKEN (and TELEGRAM_CHAT_ID) in .env.local. Point the bot webhook at POST /api/channels/telegram.',
    });
  }
  let botInfo: Record<string, unknown> | null = null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(7000) });
    const json = (await res.json()) as { ok?: boolean; result?: Record<string, unknown> };
    botInfo = json.ok ? (json.result ?? null) : null;
  } catch {
    botInfo = null;
  }
  return Response.json({
    configured: true,
    chatConfigured: Boolean(chatId),
    bot: botInfo ? { username: botInfo.username, name: botInfo.first_name } : null,
  });
}

export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (secret && req.headers.get('x-telegram-bot-api-secret-token') !== secret) {
    return Response.json({ ok: false, error: 'Invalid webhook secret.' }, { status: 401 });
  }

  const token = telegramToken();
  if (!token) {
    return Response.json({ ok: false, error: 'TELEGRAM_BOT_TOKEN is not configured.' }, { status: 400 });
  }

  const body = (await req.json().catch(() => ({}))) as TelegramUpdate;
  const chatIdRaw = body.message?.chat?.id ?? body.chatId;
  const incomingText = (body.message?.text ?? body.text ?? '').trim();
  if (chatIdRaw === undefined || chatIdRaw === null) {
    return Response.json({ ok: false, error: 'Missing chat id.' }, { status: 400 });
  }
  if (!incomingText) {
    return Response.json({ ok: true, ignored: true });
  }

  const chatId = String(chatIdRaw);
  if (incomingText.length > 4000) {
    await sendTelegramMessage(token, chatId, 'Message too long (max 4000 characters).');
    return Response.json({ ok: true, truncated: true });
  }

  // Run the same agent loop used by the web chat, then deliver the answer.
  let reply = '';
  try {
    reply = await runAgentLoop(
      incomingText,
      [],
      getSettings('default'),
      `telegram:${chatId}`,
      {
        onToken: (delta) => {
          reply += delta;
        },
        onToolCall: () => {},
        onToolResult: () => {},
        onCitation: () => {},
      },
      'default'
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown error';
    reply = `Sorry, I hit an error: ${redactSensitiveOutput(message).sanitized}`;
  }

  const sent = await sendTelegramMessage(token, chatId, reply || 'Done.');
  return Response.json({ ok: sent.ok, sent: sent.ok, messageId: sent.messageId, error: sent.description });
}
