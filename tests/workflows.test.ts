import { describe, expect, it } from 'vitest';
import { getDb } from '../src/lib/db';
import {
  computeNextRun,
  createWorkflow,
  deleteWorkflow,
  getWorkflow,
  listWorkflowRuns,
  listWorkflows,
  renderTemplateString,
  runWorkflow,
  runWorkflowByNameOrId,
  tickWorkflows,
  updateWorkflow,
  validateWorkflow,
} from '../src/lib/workflows';

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

describe('Workflow engine', () => {
  it('validates workflow names, step ids, step types and schedules', () => {
    expect(validateWorkflow({ name: 'x', steps: [] }).ok).toBe(false);

    const bad = validateWorkflow({
      name: 'Bad Workflow',
      steps: [
        { id: 'Bad-Id', type: 'tool', tool: 'get_time' },
        { id: 'dup', type: 'tool' },
        { id: 'dup', type: 'bogus' as never },
        { id: 'agent_empty', type: 'agent', prompt: '   ' },
      ],
      schedule: 'sometimes',
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.includes('snake_case'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('Duplicate step id'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('requires "tool"'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('type must be'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('requires "prompt"'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('Schedule must be'))).toBe(true);

    const tooMany = {
      name: 'Too Many Steps',
      steps: Array.from({ length: 21 }, (_, i) => ({ id: `step_${i}`, type: 'tool' as const, tool: 'get_time' })),
    };
    expect(validateWorkflow(tooMany).errors.some((e) => e.includes('at most 20 steps'))).toBe(true);

    expect(validateWorkflow({ name: 'Valid Flow', steps: [{ id: 'a', type: 'tool', tool: 'get_time' }] })).toEqual({
      ok: true,
      errors: [],
    });
    expect(validateWorkflow({ name: 'Cron', steps: [{ id: 'a', type: 'agent', prompt: 'hello' }], schedule: 'every:30m' }).ok).toBe(true);
  });

  it('computes next run times for intervals and ISO timestamps', () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    expect(computeNextRun('', from)).toBeNull();
    expect(computeNextRun('every:30s', from)).toBe('2026-01-01T00:00:30.000Z');
    expect(computeNextRun('every:15m', from)).toBe('2026-01-01T00:15:00.000Z');
    expect(computeNextRun('every:2h', from)).toBe('2026-01-01T02:00:00.000Z');
    expect(computeNextRun('every:1d', from)).toBe('2026-01-02T00:00:00.000Z');
    expect(computeNextRun('2026-03-04T05:06:07.000Z', from)).toBe('2026-03-04T05:06:07.000Z');
    expect(computeNextRun('not-a-date', from)).toBeNull();
  });

  it('renders nested template values with dotted paths and array indexes', () => {
    const ctx = {
      input: { city: 'Pune', count: 3 },
      steps: { search: { data: { results: [{ title: 'A' }, { title: 'B' }] } } },
    };
    expect(renderTemplateString('Weather in {{input.city}} ({{ input.count }})', ctx)).toBe('Weather in Pune (3)');
    expect(renderTemplateString('First: {{steps.search.data.results[0].title}}', ctx)).toBe('First: A');
    expect(renderTemplateString('Missing: "{{input.missing}}"', ctx)).toBe('Missing: ""');
  });

  it('supports CRUD, duplicate protection and per-user isolation', async () => {
    const userA = uid('wf-a');
    const userB = uid('wf-b');

    // Seeded default workflows are present for a user.
    const seeded = listWorkflows(userA);
    expect(seeded.some((w) => w.name === 'morning-digest')).toBe(true);

    const created = createWorkflow(userA, {
      name: 'Test Flow',
      description: 'A test workflow.',
      schedule: 'every:5m',
      steps: [{ id: 'calc', type: 'tool', tool: 'calculator', args: { expression: '2+2' } }],
      enabled: true,
      notifyOnComplete: false,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const wf = created.workflow;
    expect(wf.nextRunAt).not.toBeNull();
    expect(getWorkflow(userA, 'Test Flow')?.id).toBe(wf.id);
    expect(getWorkflow(userB, wf.id)).toBeNull();

    const dup = createWorkflow(userA, {
      name: 'Test Flow',
      steps: [{ id: 'calc', type: 'tool', tool: 'calculator', args: { expression: '1+1' } }],
    });
    expect(dup.ok).toBe(false);

    const updated = updateWorkflow(userA, wf.id, {
      name: 'Test Flow Renamed',
      schedule: '',
      enabled: false,
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.workflow.name).toBe('Test Flow Renamed');
      expect(updated.workflow.nextRunAt).toBeNull();
      expect(updated.workflow.enabled).toBe(false);
    }

    const invalidUpdate = updateWorkflow(userA, wf.id, { steps: [] });
    expect(invalidUpdate.ok).toBe(false);
    expect(updateWorkflow(userA, 'missing', { name: 'Nope Flow' }).ok).toBe(false);

    // Disabled workflows cannot be run through the API helper.
    const disabledRun = await runWorkflowByNameOrId(userA, wf.id, {});
    expect(disabledRun.ok).toBe(false);
    expect(disabledRun.error).toContain('disabled');

    expect(deleteWorkflow(userA, wf.id)).toBe(true);
    expect(getWorkflow(userA, wf.id)).toBeNull();
    expect(deleteWorkflow(userA, wf.id)).toBe(false);
  });

  it('runs tool workflows, passes rendered arguments, records runs and stops on failure', async () => {
    const user = uid('wf-run');

    const wf = createWorkflow(user, {
      name: 'Calculator Flow',
      schedule: '',
      notifyOnComplete: true,
      steps: [
        { id: 'sum', type: 'tool', tool: 'calculator', args: { expression: '{{input.a}} + {{input.b}}' } },
        { id: 'indexed', type: 'tool', tool: 'calculator', args: { expression: '{{input.nums[0]}} * {{input.nums[1]}}' } },
        { id: 'time', type: 'tool', tool: 'get_time', args: {} },
      ],
    });
    expect(wf.ok).toBe(true);
    if (!wf.ok) return;

    const run = await runWorkflow(wf.workflow, { a: 40, b: 2, nums: [7, 8] }, user);
    expect(run.status).toBe('completed');
    expect(run.log.length).toBe(3);
    expect(run.log.every((l) => l.status === 'completed')).toBe(true);
    expect(run.log[0].output).toMatchObject({ ok: true, data: { value: 42 } });
    expect(run.log[1].output).toMatchObject({ ok: true, data: { expression: '7 * 8', value: 56 } });
    expect(run.output).toBeTruthy();
    expect(run.durationMs).toBeGreaterThanOrEqual(0);

    const runs = listWorkflowRuns(user, wf.workflow.id, 5);
    expect(runs.length).toBe(1);
    expect(runs[0].id).toBe(run.id);
    expect(runs[0].input).toEqual({ a: 40, b: 2, nums: [7, 8] });

    // A failing tool step stops the workflow and persists a failed run.
    const failing = createWorkflow(user, {
      name: 'Failing Flow',
      steps: [
        { id: 'bad', type: 'tool', tool: 'calculator', args: { expression: 'not a valid expression ???' } },
        { id: 'never', type: 'tool', tool: 'get_time', args: {} },
      ],
    });
    expect(failing.ok).toBe(true);
    if (!failing.ok) return;
    const failedRun = await runWorkflow(failing.workflow, {}, user);
    expect(failedRun.status).toBe('failed');
    expect(failedRun.log.length).toBe(1);
    expect(failedRun.log[0].status).toBe('failed');
    expect(failedRun.log[0].error).toBeTruthy();
    expect(failedRun.output.length).toBeGreaterThan(0);

    // An empty agent prompt fails without calling any model.
    const emptyAgent = createWorkflow(user, {
      name: 'Empty Agent Flow',
      steps: [{ id: 'agent', type: 'agent', prompt: '{{input.blank}}' }],
    });
    expect(emptyAgent.ok).toBe(true);
    if (!emptyAgent.ok) return;
    const agentRun = await runWorkflow(emptyAgent.workflow, { blank: '   ' }, user);
    expect(agentRun.status).toBe('failed');
    expect(agentRun.log[0].error).toContain('empty prompt');

    const missing = await runWorkflowByNameOrId(user, 'No Such Flow', {});
    expect(missing.ok).toBe(false);

    // Completed runs create a notification when notifyOnComplete is set.
    const db = getDb();
    const notif = db
      .prepare('SELECT COUNT(*) AS n FROM notifications WHERE kind = ? AND source_id = ?')
      .get('workflow', wf.workflow.id) as { n: number };
    expect(Number(notif.n)).toBeGreaterThanOrEqual(1);
  });

  it('ticks due scheduled workflows and reschedules them', async () => {
    const user = uid('wf-tick');
    const created = createWorkflow(user, {
      name: 'Scheduled Tick Flow',
      schedule: 'every:10m',
      steps: [{ id: 'calc', type: 'tool', tool: 'calculator', args: { expression: '3 * 3' } }],
      enabled: true,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const wf = created.workflow;

    // Make only this workflow due right now.
    const db = getDb();
    const past = new Date(Date.now() - 60_000).toISOString();
    db.prepare('UPDATE workflows SET next_run_at = ? WHERE id = ?').run(past, wf.id);

    const first = await tickWorkflows();
    expect(first.ran).toBeGreaterThanOrEqual(1);
    const after = getWorkflow(user, wf.id);
    expect(after?.nextRunAt).not.toBeNull();
    expect(new Date(after!.nextRunAt!).getTime()).toBeGreaterThan(Date.now() + 60_000);
    const runs = listWorkflowRuns(user, wf.id, 5);
    expect(runs.length).toBe(1);
    expect(runs[0].status).toBe('completed');

    // Not due anymore -> tick is a no-op for it.
    const second = await tickWorkflows();
    expect(second.ran).toBe(0);
  });
});
