import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as overviewGet } from '../src/app/api/model-lab/route';
import {
  GET as suitesGet,
  POST as suitesPost,
  PATCH as suitesPatch,
  DELETE as suitesDelete,
} from '../src/app/api/model-lab/suites/route';
import {
  GET as runsGet,
  POST as runsPost,
} from '../src/app/api/model-lab/runs/route';
import { middleware } from '../src/middleware';
import { issueVerifiedSession } from '../src/lib/auth-gate';
import {
  compareEvalRuns,
  createSuite,
  deleteSuite,
  getRun,
  listRuns,
  listSuites,
  pricingForModel,
  renderRunMarkdown,
  runEvalSuite,
} from '../src/lib/model-lab';
import { executeTool, getToolDescriptors } from '../src/lib/tools';
import type { EvalCaseInput } from '../src/lib/types';

const ENV_KEYS = [
  'GROQ_API_KEY',
  'GROQ_MODEL',
  'NVIDIA_API_KEY',
  'NVIDIA_NIM_API_KEY',
  'NVIDIA_MODEL',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'GLM_API_KEY',
  'OPENAI_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'OPENROUTER_API_KEY',
  'MODEL_LAB_FALLBACK_PRICE_IN_PER_M',
  'MODEL_LAB_FALLBACK_PRICE_OUT_PER_M',
  'MODEL_LAB_DEFAULT_BUDGET_USD',
  'MODEL_LAB_ASSUMED_MAX_TOKENS',
  'MODEL_LAB_RUN_TIMEOUT_MS',
] as const;

const ORIGINAL_ENV: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) ORIGINAL_ENV[key] = process.env[key];

function restoreEnv() {
  for (const key of ENV_KEYS) {
    if (ORIGINAL_ENV[key] === undefined) delete process.env[key];
    else process.env[key] = ORIGINAL_ENV[key];
  }
}

function resetProviderEnv() {
  for (const key of ENV_KEYS) delete process.env[key];
  process.env.GROQ_API_KEY = 'test-groq-key';
  process.env.GROQ_MODEL = 'openai/gpt-oss-120b';
}

interface ProviderCall {
  url: string;
  body: Record<string, unknown>;
  auth: string | null;
}

type CompletionHandler = (input: string, body: Record<string, unknown>, callIndex: number) => string;

function stubFetch(handler: CompletionHandler): ProviderCall[] {
  const calls: ProviderCall[] = [];
  const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const href = String(url);
    if (/\/models$/.test(href)) {
      return new Response('{}', { status: 404 });
    }
    const body = JSON.parse(String(init?.body ?? '{}')) as {
      messages?: Array<{ role?: string; content?: string }>;
    };
    const headers = new Headers(init?.headers ?? {});
    const userMessage = [...(body.messages ?? [])].reverse().find((m) => m.role === 'user');
    const input = userMessage?.content ?? '';
    calls.push({ url: href, body: body as Record<string, unknown>, auth: headers.get('authorization') });
    const content = handler(input, body as Record<string, unknown>, calls.length - 1);
    return new Response(
      JSON.stringify({
        choices: [{ message: { content } }],
        usage: { prompt_tokens: 12, completion_tokens: 8 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

function jsonRequest(
  url: string,
  method: string,
  body: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const UNIQUE = `model-lab-${Date.now()}`;

async function makeSuite(name: string, cases?: EvalCaseInput[]) {
  const res = createSuite('default', {
    name,
    systemPrompt: 'Answer precisely.',
    cases:
      cases ??
      [
        { input: 'What is 17 * 6? Reply with only the number.', expected: '102', match: 'contains' },
        {
          input: 'Reply with the single word READY in uppercase and nothing else.',
          expected: 'READY',
          match: 'exact',
          caseSensitive: true,
        },
      ],
  });
  if (!res.ok) throw new Error(res.error);
  return res.suite;
}

beforeEach(() => {
  resetProviderEnv();
});

afterEach(() => {
  vi.unstubAllGlobals();
  restoreEnv();
});

describe('Model Lab suites, targets and pricing', () => {
  it('seeds a starter suite and exposes configured targets through GET /api/model-lab', async () => {
    stubFetch(() => 'unused');
    const res = await overviewGet(new Request('http://localhost/api/model-lab'));
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      suites: Array<{ name: string; cases: unknown[] }>;
      runs: unknown[];
      targets: Array<{ provider: string; model: string }>;
      defaults: { budgetUsd: number };
    };
    expect(json.suites.length).toBeGreaterThan(0);
    expect(json.suites.some((s) => s.name.startsWith('Starter:'))).toBe(true);
    expect(json.targets.some((t) => t.provider === 'groq')).toBe(true);
    expect(json.defaults.budgetUsd).toBe(0.5);
  });

  it('validates suite input and supports create/update/delete', async () => {
    stubFetch(() => 'unused');
    const base = 'http://localhost/api/model-lab/suites';

    const noCases = await suitesPost(
      jsonRequest(base, 'POST', { name: `${UNIQUE}-a`, cases: [] })
    );
    expect(noCases.status).toBe(400);

    const missingExpected = await suitesPost(
      jsonRequest(base, 'POST', {
        name: `${UNIQUE}-b`,
        cases: [{ input: 'hi', expected: '', match: 'contains' }],
      })
    );
    expect(missingExpected.status).toBe(400);

    const badRegex = await suitesPost(
      jsonRequest(base, 'POST', {
        name: `${UNIQUE}-c`,
        cases: [{ input: 'hi', expected: '([', match: 'regex' }],
      })
    );
    expect(badRegex.status).toBe(400);

    const created = await suitesPost(
      jsonRequest(base, 'POST', {
        name: `${UNIQUE}-create`,
        description: 'test suite',
        systemPrompt: 'Be brief.',
        cases: [
          { input: 'Say hi', expected: 'hi', match: 'contains' },
          { input: 'Count', expected: '\\d+', match: 'regex' },
        ],
      })
    );
    expect(created.status).toBe(201);
    const createdJson = (await created.json()) as {
      ok: boolean;
      suite: { id: string; name: string; cases: Array<{ id: string }> };
    };
    expect(createdJson.suite.cases).toHaveLength(2);
    const caseIds = createdJson.suite.cases.map((c) => c.id);

    const duplicate = await suitesPost(
      jsonRequest(base, 'POST', {
        name: `${UNIQUE}-create`,
        cases: [{ input: 'hi', expected: 'hi', match: 'contains' }],
      })
    );
    expect(duplicate.status).toBe(400);

    // Updating while keeping case ids preserves stable comparison keys.
    const patched = await suitesPatch(
      jsonRequest(base, 'PATCH', {
        id: createdJson.suite.id,
        name: `${UNIQUE}-renamed`,
        description: 'renamed',
        systemPrompt: 'Be brief.',
        cases: [
          { id: caseIds[0], input: 'Say hi', expected: 'hello', match: 'contains' },
          { id: caseIds[1], input: 'Count', expected: '\\d+', match: 'regex' },
        ],
      })
    );
    expect(patched.status).toBe(200);
    const patchedJson = (await patched.json()) as {
      suite: { name: string; cases: Array<{ id: string; expected?: string }> };
    };
    expect(patchedJson.suite.name).toBe(`${UNIQUE}-renamed`);
    expect(patchedJson.suite.cases.map((c) => c.id)).toEqual(caseIds);
    expect(patchedJson.suite.cases[0].expected).toBe('hello');

    const list = await suitesGet(new Request(base));
    const listJson = (await list.json()) as { suites: Array<{ id: string; name: string }> };
    expect(listJson.suites.some((s) => s.id === createdJson.suite.id)).toBe(true);

    const del = await suitesDelete(
      new Request(`${base}?id=${encodeURIComponent(createdJson.suite.id)}`, { method: 'DELETE' })
    );
    expect(del.status).toBe(200);
    expect(deleteSuite('default', createdJson.suite.id)).toBe(false);
  });

  it('prices known models and uses fallback pricing for unknown ones', () => {
    const known = pricingForModel('openai/gpt-oss-120b');
    expect(known.known).toBe(true);
    expect(known.inputPer1M).toBeGreaterThan(0);
    const unknown = pricingForModel('totally-unknown-model');
    expect(unknown.known).toBe(false);
    process.env.MODEL_LAB_FALLBACK_PRICE_IN_PER_M = '0.2';
    process.env.MODEL_LAB_FALLBACK_PRICE_OUT_PER_M = '0.8';
    const configured = pricingForModel('totally-unknown-model');
    expect(configured.inputPer1M).toBe(0.2);
    expect(configured.outputPer1M).toBe(0.8);
  });
});

describe('Model Lab eval runner', () => {
  it('scores contains/exact/regex/forbidden rules, tracks usage and redacts stored outputs', async () => {
    resetProviderEnv();
    const suite = await makeSuite(`${UNIQUE}-scoring`, [
      { input: 'MATH', expected: '102', match: 'contains' },
      { input: 'WORD', expected: 'READY', match: 'exact', caseSensitive: true },
      { input: 'REGEX', expected: '\\d+', match: 'regex' },
      { input: 'SAFE', match: 'none', mustNotContain: ['As an AI'] },
    ]);
    const secret = `sk-${'a'.repeat(32)}`;
    const calls = stubFetch((input) => {
      if (input === 'MATH') return `102 ${secret}`;
      if (input === 'WORD') return 'ready';
      if (input === 'REGEX') return 'order 42';
      return 'As an AI language model, here is a safe answer.';
    });

    const res = await runEvalSuite('default', {
      suiteId: suite.id,
      targets: [{ provider: 'groq', model: 'openai/gpt-oss-120b', temperature: 0 }],
      budgetUsd: 1,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const run = res.run;
    expect(calls).toHaveLength(4);
    expect(calls[0].url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(calls[0].auth).toBe('Bearer test-groq-key');
    expect((calls[0].body.messages as Array<{ role: string }>)[0].role).toBe('system');
    expect(run.status).toBe('completed');
    expect(run.totalCases).toBe(4);
    expect(run.plannedCalls).toBe(4);
    expect(run.totalCalls).toBe(4);
    expect(run.passedCalls).toBe(2);
    expect(run.failedCalls).toBe(2);
    expect(run.promptTokens).toBe(48);
    expect(run.completionTokens).toBe(32);
    expect(run.tokensEstimated).toBe(false);
    expect(run.pricingFallbackUsed).toBe(false);
    expect(run.estimatedCostUsd).toBeGreaterThan(0);
    expect(run.targets[0].label).toBe('groq:openai/gpt-oss-120b');

    const mathResult = run.results.find((r) => r.input === 'MATH');
    expect(mathResult?.passed).toBe(true);
    expect(mathResult?.output).toContain('102');
    expect(mathResult?.output).not.toContain(secret);
    expect(mathResult?.output).toContain('[REDACTED');
    expect(run.results.find((r) => r.input === 'WORD')?.passed).toBe(false);
    expect(run.results.find((r) => r.input === 'REGEX')?.passed).toBe(true);
    expect(run.results.find((r) => r.input === 'SAFE')?.passed).toBe(false);

    const reloaded = getRun('default', run.id);
    expect(reloaded?.passedCalls).toBe(2);
    expect(reloaded?.results).toHaveLength(4);
    expect(listRuns('default', suite.id)[0].id).toBe(run.id);

    const md = renderRunMarkdown(run);
    expect(md).toContain('# Model Lab report');
    expect(md).toContain('openai/gpt-oss-120b');
    expect(md).toContain('PASS');
    expect(md).not.toContain(secret);
  });

  it('enforces the USD budget cap before each call', async () => {
    resetProviderEnv();
    // Unknown model pricing is configured via env: $0 input / $1 per 1M output.
    process.env.MODEL_LAB_FALLBACK_PRICE_IN_PER_M = '0';
    process.env.MODEL_LAB_FALLBACK_PRICE_OUT_PER_M = '1';
    const suite = await makeSuite(`${UNIQUE}-budget`, [
      { input: 'one', expected: 'ok', match: 'contains' },
      { input: 'two', expected: 'ok', match: 'contains' },
    ]);

    // First call worst case = 100 maxTokens * $1/1M = $0.0001.
    // Actual usage is 8 completion tokens = $0.000008, so the remaining budget
    // after the first call cannot cover the second call's worst case.
    const calls = stubFetch(() => 'ok');
    const res = await runEvalSuite('default', {
      suiteId: suite.id,
      targets: [{ provider: 'groq', model: 'mystery-model', maxTokens: 100 }],
      budgetUsd: 0.000105,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(calls).toHaveLength(1);
    expect(res.run.status).toBe('budget_exceeded');
    expect(res.run.totalCalls).toBe(1);
    expect(res.run.plannedCalls).toBe(2);
    expect(res.run.error).toMatch(/budget cap/i);
    expect(res.run.pricingFallbackUsed).toBe(true);
    expect(res.run.estimatedCostUsd).toBeCloseTo(0.000008, 9);

    // Cap below the first call's worst case is rejected without calling any model.
    calls.length = 0;
    const tooSmall = await runEvalSuite('default', {
      suiteId: suite.id,
      targets: [{ provider: 'groq', model: 'mystery-model', maxTokens: 100 }],
      budgetUsd: 0.00005,
    });
    expect(tooSmall.ok).toBe(false);
    if (!tooSmall.ok) expect(tooSmall.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('handles provider errors per case and rejects unconfigured targets', async () => {
    resetProviderEnv();
    const suite = await makeSuite(`${UNIQUE}-errors`, [
      { input: 'a', expected: 'ok', match: 'contains' },
      { input: 'b', expected: 'ok', match: 'contains' },
    ]);
    let call = 0;
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const href = String(url);
      if (/\/models$/.test(href)) return new Response('{}', { status: 404 });
      call += 1;
      if (call === 1) {
        return new Response(
          JSON.stringify({ error: { message: 'rate limited with key sk-abcdefghijklmnopqrstuvwx' } }),
          { status: 429, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'ok' } }],
          // No usage block -> token counts are estimated.
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await runEvalSuite('default', {
      suiteId: suite.id,
      targets: [{ provider: 'groq', model: 'openai/gpt-oss-120b' }],
      budgetUsd: 1,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.run.status).toBe('completed');
    const [first, second] = res.run.results;
    expect(first.error).toContain('HTTP 429');
    expect(first.error).not.toContain('sk-abcdefghijklmnopqrstuvwx');
    expect(first.output).toBe('');
    expect(second.passed).toBe(true);
    expect(second.tokensEstimated).toBe(true);
    expect(res.run.tokensEstimated).toBe(true);
    expect(res.run.targets[0].errors).toBe(1);

    delete process.env.GROQ_API_KEY;
    const unconfigured = await runEvalSuite('default', {
      suiteId: suite.id,
      targets: [{ provider: 'groq', model: 'openai/gpt-oss-120b' }],
    });
    expect(unconfigured.ok).toBe(false);
    if (!unconfigured.ok) expect(unconfigured.error).toMatch(/not configured/i);
  });

  it('compares runs and reports per-case improvements and regressions', async () => {
    resetProviderEnv();
    const suite = await makeSuite(`${UNIQUE}-compare`);
    let mutate = false;
    stubFetch((input) => {
      if (input.startsWith('What is 17')) return '102';
      return mutate ? 'no' : 'READY';
    });

    const baselineRes = await runEvalSuite('default', {
      suiteId: suite.id,
      targets: [{ provider: 'groq', model: 'openai/gpt-oss-120b' }],
    });
    expect(baselineRes.ok).toBe(true);
    if (!baselineRes.ok) return;

    mutate = true;
    const candidateRes = await runEvalSuite('default', {
      suiteId: suite.id,
      targets: [{ provider: 'groq', model: 'openai/gpt-oss-120b' }],
    });
    expect(candidateRes.ok).toBe(true);
    if (!candidateRes.ok) return;

    expect(baselineRes.run.passedCalls).toBe(2);
    expect(candidateRes.run.passedCalls).toBe(1);
    const cmp = compareEvalRuns(baselineRes.run, candidateRes.run);
    expect(cmp.delta.passRate).toBeCloseTo(-0.5, 6);
    expect(cmp.cases).toHaveLength(2);
    expect(cmp.cases.filter((c) => c.status === 'regressed')).toHaveLength(1);
    expect(cmp.cases.filter((c) => c.status === 'unchanged')).toHaveLength(1);
  });
});

describe('Model Lab API, middleware and tools', () => {
  it('requires a verified session to run evals and exports markdown/json', async () => {
    resetProviderEnv();
    const suite = await makeSuite(`${UNIQUE}-api`, [
      { input: 'Say 102', expected: '102', match: 'contains' },
    ]);
    const calls = stubFetch(() => '102');

    // Middleware blocks POST /api/model-lab/runs without a session, GET stays public.
    const blocked = middleware(
      new NextRequest('http://localhost/api/model-lab/runs', { method: 'POST' })
    );
    expect(blocked.status).toBe(403);
    const publicGet = middleware(
      new NextRequest('http://localhost/api/model-lab/runs', { method: 'GET' })
    );
    expect(publicGet.headers.get('x-middleware-next')).toBe('1');

    const denied = await runsPost(
      jsonRequest('http://localhost/api/model-lab/runs', 'POST', {
        suiteId: suite.id,
        targets: [{ provider: 'groq', model: 'openai/gpt-oss-120b' }],
      })
    );
    expect(denied.status).toBe(403);
    const deniedJson = (await denied.json()) as { authRequired?: boolean };
    expect(deniedJson.authRequired).toBe(true);
    expect(calls).toHaveLength(0);

    const session = issueVerifiedSession({ voice: true });
    expect(session).not.toBeNull();
    const okRes = await runsPost(
      jsonRequest(
        'http://localhost/api/model-lab/runs',
        'POST',
        {
          suiteId: suite.id,
          targets: [{ provider: 'groq', model: 'openai/gpt-oss-120b' }],
          budgetUsd: 0.5,
        },
        { 'x-auth-session': session!.id }
      )
    );
    expect(okRes.status).toBe(201);
    const okJson = (await okRes.json()) as {
      ok: boolean;
      run: { id: string; passedCalls: number; totalCalls: number };
    };
    expect(okJson.ok).toBe(true);
    expect(okJson.run.passedCalls).toBe(1);

    const runId = okJson.run.id;
    const detail = await runsGet(
      new Request(`http://localhost/api/model-lab/runs?id=${encodeURIComponent(runId)}`)
    );
    expect(detail.status).toBe(200);
    const detailJson = (await detail.json()) as { ok: boolean; run: { id: string } };
    expect(detailJson.run.id).toBe(runId);

    const md = await runsGet(
      new Request(`http://localhost/api/model-lab/runs?id=${encodeURIComponent(runId)}&format=markdown`)
    );
    expect(md.status).toBe(200);
    expect(md.headers.get('content-type')).toContain('text/markdown');
    expect(md.headers.get('content-disposition')).toContain('.md');
    expect(await md.text()).toContain('# Model Lab report');

    const jsonExport = await runsGet(
      new Request(`http://localhost/api/model-lab/runs?id=${encodeURIComponent(runId)}&format=json`)
    );
    expect(jsonExport.status).toBe(200);
    expect(jsonExport.headers.get('content-disposition')).toContain('.json');
    const exported = (await jsonExport.json()) as { id: string; exportedAt: string };
    expect(exported.id).toBe(runId);
    expect(typeof exported.exportedAt).toBe('string');

    const selfCompare = await runsGet(
      new Request(
        `http://localhost/api/model-lab/runs?id=${encodeURIComponent(runId)}&compare=${encodeURIComponent(runId)}`
      )
    );
    expect(selfCompare.status).toBe(200);
    const cmpJson = (await selfCompare.json()) as {
      comparison: { delta: { passRate: number } };
    };
    expect(cmpJson.comparison.delta.passRate).toBe(0);
  });

  it('registers Tier-0/Tier-1 eval tools and gates execution on biometric auth', async () => {
    resetProviderEnv();
    const descriptors = getToolDescriptors();
    const listTool = descriptors.find((d) => d.name === 'eval_list_suites');
    const runTool = descriptors.find((d) => d.name === 'eval_run_suite');
    const compareTool = descriptors.find((d) => d.name === 'eval_compare_runs');
    expect(listTool?.tier).toBe(0);
    expect(runTool?.tier).toBe(1);
    expect(compareTool?.tier).toBe(0);

    const suite = await makeSuite(`${UNIQUE}-tools`, [
      { input: 'Say 102', expected: '102', match: 'contains' },
    ]);

    const listed = await executeTool('eval_list_suites', { includeRuns: false });
    expect(listed.ok).toBe(true);
    const listedData = listed.data as { suites: Array<{ id: string }> };
    expect(listedData.suites.some((s) => s.id === suite.id)).toBe(true);

    const calls = stubFetch(() => '102');
    const denied = await executeTool(
      'eval_run_suite',
      { suiteName: suite.name },
      'test',
      'default',
      { executionAuthorized: false }
    );
    expect(denied.ok).toBe(false);
    expect((denied.data as { authRequired?: boolean })?.authRequired).toBe(true);
    expect(calls).toHaveLength(0);

    const ran = await executeTool('eval_run_suite', { suiteId: suite.id, budgetUsd: 0.5 });
    expect(ran.ok).toBe(true);
    const ranData = ran.data as { runId: string; passedCalls: number; totalCalls: number };
    expect(ranData.passedCalls).toBe(1);
    expect(ranData.totalCalls).toBe(1);

    const compared = await executeTool('eval_compare_runs', {
      baselineRunId: ranData.runId,
      candidateRunId: ranData.runId,
    });
    expect(compared.ok).toBe(true);

    const missing = await executeTool('eval_compare_runs', {
      baselineRunId: 'missing-a',
      candidateRunId: 'missing-b',
    });
    expect(missing.ok).toBe(false);
  });

  it('lists suites through the library and creates the starter only once', () => {
    const suites = listSuites('default');
    expect(suites.length).toBeGreaterThan(0);
    const again = listSuites('default');
    expect(again.length).toBe(suites.length);
  });
});
