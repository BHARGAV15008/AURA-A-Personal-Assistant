import { resolveUserFromRequest } from '@/lib/auth';
import { getDb, getSettings } from '@/lib/db';
import { getAllToolDescriptors, executeTool } from '@/lib/tools';
import { listCustomTools } from '@/lib/custom-tools';
import { ensureWorkflowScheduler, listWorkflowRuns, listWorkflows, tickWorkflows } from '@/lib/workflows';
import { listLiveTasks, listNotifications, tickScheduler } from '@/lib/scheduler';
import { listAgentJobs } from '@/lib/agents';
import { resolveAiEndpoint } from '@/lib/llm';
import { getHealthMetrics } from '@/lib/opentelemetry';
import { getSchedulerStatus } from '@/lib/recovery';
import { getPromptCacheStats } from '@/lib/prompt-cache';
import { getAuditStats } from '@/lib/audit-chain';
import { listActionReceipts } from '@/lib/policy';

export const runtime = 'nodejs';

async function buildSnapshot(userId: string) {
  const db = getDb();
  const settings = getSettings(userId);
  const endpoint = await resolveAiEndpoint(settings);
  const tools = getAllToolDescriptors(userId);
  const builtinCount = tools.length - listCustomTools(userId).filter((t) => t.enabled).length;

  const count = (sql: string) => (db.prepare(sql).get() as { c: number }).c;
  const taskData = listLiveTasks();
  const notif = listNotifications();
  const agentJobs = listAgentJobs();
  const workflows = listWorkflows(userId);
  const runs = listWorkflowRuns(userId, undefined, 15);

  const securityEvents = db
    .prepare(
      'SELECT action, target, in_scope, reason, badge, result_summary, created_at FROM security_audit_logs ORDER BY created_at DESC LIMIT 10'
    )
    .all() as Array<{
    action: string;
    target: string;
    in_scope: number;
    reason: string;
    badge: string;
    result_summary: string;
    created_at: string;
  }>;

  const recentToolCalls = db
    .prepare('SELECT tool, tier, duration_ms, created_at FROM tool_calls ORDER BY created_at DESC LIMIT 12')
    .all() as Array<{ tool: string; tier: number; duration_ms: number; created_at: string }>;

  return {
    generatedAt: new Date().toISOString(),
    userId,
    runtime: {
      model: endpoint ? `${endpoint.provider}:${endpoint.model}` : 'local memory -> web fallback',
      provider: endpoint?.provider ?? 'local',
      llmProvider: settings.llmProvider,
      mode: settings.mode,
      health: getHealthMetrics(),
      scheduler: getSchedulerStatus(),
      promptCache: getPromptCacheStats(),
      audit: getAuditStats(),
    },
    counts: {
      tools: tools.length,
      builtinTools: builtinCount,
      customTools: listCustomTools(userId).filter((t) => t.enabled).length,
      workflows: workflows.length,
      workflowRuns: count('SELECT COUNT(*) as c FROM workflow_runs'),
      agentJobs: agentJobs.length,
      liveTasks: taskData.tasks.length,
      activeTasks: taskData.tasks.filter((t) => t.enabled).length,
      notifications: notif.items.length,
      unreadNotifications: notif.unreadCount,
      memories: count('SELECT COUNT(*) as c FROM memories'),
      kbDocs: count('SELECT COUNT(*) as c FROM kb_documents'),
      digitalisedDocs: count('SELECT COUNT(*) as c FROM digitalised_docs'),
      voiceProfiles: count('SELECT COUNT(*) as c FROM voice_profiles'),
      securityEvents: count('SELECT COUNT(*) as c FROM security_audit_logs'),
      devices: count('SELECT COUNT(*) as c FROM devices'),
    },
    tools,
    customTools: listCustomTools(userId),
    workflows,
    workflowRuns: runs,
    agents: agentJobs.slice(0, 10),
    tasks: taskData.tasks.slice(0, 15),
    taskRuns: taskData.runs.slice(0, 10),
    notifications: notif.items.slice(0, 10),
    receipts: listActionReceipts(userId).slice(0, 10),
    securityEvents,
    recentToolCalls,
    channels: {
      telegramConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
      telegramChatConfigured: Boolean(process.env.TELEGRAM_CHAT_ID?.trim()),
    },
  };
}

export async function GET(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  ensureWorkflowScheduler();
  return Response.json(await buildSnapshot(authCtx.userId));
}

export async function POST(req: Request) {
  const authCtx = resolveUserFromRequest(req);
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  const action = String(body.action ?? '').trim();

  if (action === 'tick-scheduler') {
    tickScheduler();
    await tickWorkflows();
  } else if (action === 'run-brief') {
    const res = await executeTool('morning_brief', {}, 'dashboard', authCtx.userId);
    return Response.json({ ok: res.ok, result: res, snapshot: await buildSnapshot(authCtx.userId) });
  } else if (action !== 'refresh') {
    return Response.json(
      { ok: false, error: 'Unknown action. Use tick-scheduler, run-brief, or refresh.' },
      { status: 400 }
    );
  }

  return Response.json({ ok: true, snapshot: await buildSnapshot(authCtx.userId) });
}
