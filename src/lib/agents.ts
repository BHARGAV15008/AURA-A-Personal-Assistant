import crypto from 'node:crypto';
import { getDb } from './db';
import { createNotification } from './scheduler';
import { checkScope } from './security/roe';
import { executeTool } from './tools';
import type { AgentJob } from './types';

function mapJobRow(r: {
  id: string;
  type: AgentJob['type'];
  input: string;
  status: AgentJob['status'];
  stages_json: string;
  report_md: string;
  created_at: string;
  updated_at: string;
}): AgentJob {
  return {
    id: r.id,
    type: r.type,
    input: r.input,
    status: r.status,
    stages: JSON.parse(r.stages_json),
    reportMd: r.report_md,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function listAgentJobs(): AgentJob[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM agent_jobs ORDER BY created_at DESC LIMIT 30').all() as Array<{
    id: string;
    type: AgentJob['type'];
    input: string;
    status: AgentJob['status'];
    stages_json: string;
    report_md: string;
    created_at: string;
    updated_at: string;
  }>;
  return rows.map(mapJobRow);
}

export function getAgentJob(id: string): AgentJob | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM agent_jobs WHERE id = ?').get(id) as
    | {
        id: string;
        type: AgentJob['type'];
        input: string;
        status: AgentJob['status'];
        stages_json: string;
        report_md: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  return row ? mapJobRow(row) : null;
}

function updateJob(
  id: string,
  status: AgentJob['status'],
  stages: AgentJob['stages'],
  reportMd?: string
): void {
  const db = getDb();
  const now = new Date().toISOString();
  if (reportMd !== undefined) {
    db.prepare('UPDATE agent_jobs SET status = ?, stages_json = ?, report_md = ?, updated_at = ? WHERE id = ?').run(
      status,
      JSON.stringify(stages),
      reportMd,
      now,
      id
    );
  } else {
    db.prepare('UPDATE agent_jobs SET status = ?, stages_json = ?, updated_at = ? WHERE id = ?').run(
      status,
      JSON.stringify(stages),
      now,
      id
    );
  }
}

async function runJobLifecycle(id: string, type: AgentJob['type'], input: string): Promise<void> {
  const stages: AgentJob['stages'] = [
    { name: 'planning', status: 'running' },
    { name: 'executing', status: 'pending' },
    { name: 'drafting', status: 'pending' },
  ];
  updateJob(id, 'running', stages);

  try {
    await new Promise((r) => setTimeout(r, 250));
    stages[0] = { name: 'planning', status: 'done', detail: `Scoped ${type} plan` };
    stages[1] = { name: 'executing', status: 'running' };
    updateJob(id, 'running', stages);

    let reportMd = '';

    if (type === 'research') {
      const web = await executeTool('web_search', { query: input }, 'agent', 'default');
      const kb = await executeTool('search_knowledge', { query: input, topK: 4 }, 'agent', 'default');
      reportMd = [
        `# Research Brief: ${input}`,
        '',
        '## Knowledge Base Hits',
        '```json',
        JSON.stringify(kb.data, null, 2),
        '```',
        '',
        '## Web Search Summary',
        '```json',
        JSON.stringify(web.data, null, 2),
        '```',
      ].join('\n');
    } else if (type === 'coding-note') {
      reportMd = [
        `# Coding Note: ${input}`,
        '',
        '## Checklist',
        '- Keep API routes thin (parse, authorise, delegate to `src/lib/`).',
        '- Return structured `ToolResult { ok, data, error }` without throwing across loop boundaries.',
        '- Add Vitest unit + contract tests under `tests/`.',
      ].join('\n');
    } else if (type === 'daily-plan') {
      const time = await executeTool('get_time', {}, 'agent', 'default');
      const mem = await executeTool('recall_memory', { query: '' }, 'agent', 'default');
      reportMd = [
        `# Daily Plan (${(time.data as { formatted?: string })?.formatted || 'Today'})`,
        '',
        `Focus: ${input || 'Priority tasks & scheduled monitors'}`,
        '',
        '## Active Context',
        '```json',
        JSON.stringify(mem.data, null, 2),
        '```',
      ].join('\n');
    } else if (type === 'code-review') {
      const flags: string[] = [];
      if (/eval\(|new Function\(/i.test(input)) flags.push('HIGH: Dynamic code execution detected (`eval` / `Function`).');
      if (/api[_-]?key|secret|password\s*=\s*['"][^'"]+['"]/i.test(input)) flags.push('CRITICAL: Potential hardcoded credential.');
      if (/innerHTML|dangerouslySetInnerHTML/i.test(input)) flags.push('MEDIUM: Potential XSS sink (`innerHTML`).');
      if (/SELECT\s+.*\+\s*|`\s*SELECT\s+.*\$\{/i.test(input)) flags.push('HIGH: Potential SQL injection via string interpolation.');

      reportMd = [
        '# Security Code Review Report',
        '',
        '## Automated Findings',
        flags.length > 0 ? flags.map((f) => `- ${f}`).join('\n') : '- No high-confidence static red flags detected in the submitted snippet.',
        '',
        '## Recommendations',
        '- Enforce parameterized queries, strict input schemas, and secret-store injection.',
      ].join('\n');
    } else if (type === 'recon-report') {
      const target = input.trim();
      const scope = checkScope(target);
      if (!scope.inScope) {
        reportMd = [
          `# Recon Report Refused (ROE Gate)`,
          '',
          `Target: \`${target}\``,
          `Reason: ${scope.reason}`,
        ].join('\n');
      } else {
        const cve = /^CVE-/i.test(target) ? await executeTool('cve_lookup', { cveId: target }, 'agent', 'default') : null;
        reportMd = [
          `# PTES Recon Report: ${target}`,
          '',
          `Authorization: \`${scope.matchedScope?.authorizationRef}\``,
          '',
          '## Findings & Next Steps',
          '- Target verified inside active ROE window.',
          cve ? `## CVE Intelligence\n\`\`\`json\n${JSON.stringify(cve.data, null, 2)}\n\`\`\`` : '- Run `dig` / `whois` connectors in the Security Workbench for DNS & registration records.',
        ].join('\n');
      }
    }

    stages[1] = { name: 'executing', status: 'done' };
    stages[2] = { name: 'drafting', status: 'done' };
    updateJob(id, 'completed', stages, reportMd);

    createNotification({
      title: `Agent finished: ${type}`,
      body: `Background job for "${input.slice(0, 60)}" completed.`,
      kind: 'agent',
      sourceId: id,
    });
  } catch (err) {
    stages[2] = { name: 'drafting', status: 'failed', detail: err instanceof Error ? err.message : 'Failed' };
    updateJob(id, 'failed', stages, `Job failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
  }
}

export function spawnAgentJob(type: AgentJob['type'], input: string): AgentJob {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const initialStages: AgentJob['stages'] = [
    { name: 'planning', status: 'pending' },
    { name: 'executing', status: 'pending' },
    { name: 'drafting', status: 'pending' },
  ];

  db.prepare(
    'INSERT INTO agent_jobs (id, type, input, status, stages_json, report_md, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, type, input, 'queued', JSON.stringify(initialStages), '', now, now);

  void runJobLifecycle(id, type, input);

  return {
    id,
    type,
    input,
    status: 'queued',
    stages: initialStages,
    reportMd: '',
    createdAt: now,
    updatedAt: now,
  };
}
