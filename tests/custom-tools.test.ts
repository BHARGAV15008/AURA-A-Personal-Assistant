import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createCustomTool,
  deleteCustomTool,
  executeCustomTool,
  getCustomTool,
  listCustomTools,
  listEnabledCustomToolDescriptors,
  updateCustomTool,
  validateCustomTool,
} from '../src/lib/custom-tools';

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.AURA_CUSTOM_TEST_TOKEN;
});

describe('Custom tools registry', () => {
  it('validates names, reserved built-ins, schemas, expressions and kind-specific config', () => {
    const bad = validateCustomTool({
      name: 'Bad Name',
      description: 'short',
      kind: 'template',
      config: {},
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.includes('lowercase snake_case'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('at least 8 characters'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('config.expression'))).toBe(true);

    for (const reserved of ['calculator', 'shell_exec', 'sec_anything']) {
      const res = validateCustomTool({
        name: reserved,
        description: 'A valid long enough description.',
        kind: 'template',
        config: { expression: 'upper(text)' },
      });
      expect(res.ok).toBe(false);
      expect(res.errors.some((e) => e.includes('reserved'))).toBe(true);
    }

    const badSchema = validateCustomTool({
      name: 'my_schema_tool',
      description: 'A valid long enough description.',
      kind: 'template',
      parameters: { type: 'array' },
      config: { expression: 'upper(text)' },
    });
    expect(badSchema.ok).toBe(false);
    expect(badSchema.errors.some((e) => e.includes('JSON Schema'))).toBe(true);

    const badExpr = validateCustomTool({
      name: 'my_bad_expr',
      description: 'A valid long enough description.',
      kind: 'template',
      config: { expression: 'does_not_exist(text)' },
    });
    expect(badExpr.ok).toBe(false);
    expect(badExpr.errors.some((e) => e.includes('Unknown function'))).toBe(true);

    const badKind = validateCustomTool({
      name: 'my_kind_tool',
      description: 'A valid long enough description.',
      kind: 'python' as never,
      config: {},
    });
    expect(badKind.ok).toBe(false);
    expect(badKind.errors.some((e) => e.includes('Kind must be one of'))).toBe(true);

    const badHttp = validateCustomTool({
      name: 'my_http_tool',
      description: 'A valid long enough description.',
      kind: 'http',
      config: { url: 'ftp://example.test', method: 'TRACE' },
    });
    expect(badHttp.ok).toBe(false);
    expect(badHttp.errors.some((e) => e.includes('http:// or https://'))).toBe(true);
    expect(badHttp.errors.some((e) => e.includes('config.method'))).toBe(true);

    const badShell = validateCustomTool({
      name: 'my_shell_tool',
      description: 'A valid long enough description.',
      kind: 'shell',
      config: {},
    });
    expect(badShell.ok).toBe(false);
    expect(badShell.errors.some((e) => e.includes('config.command'))).toBe(true);

    const good = validateCustomTool({
      name: 'my_good_tool',
      description: 'A valid long enough description.',
      kind: 'template',
      config: { expression: 'upper(text)' },
    });
    expect(good).toEqual({ ok: true, errors: [] });
  });

  it('creates, updates, lists, isolates and deletes tools with enforced effective tiers', () => {
    const userA = uid('custom-a');
    const userB = uid('custom-b');
    const created: string[] = [];

    // Seeded templates are available per user.
    expect(listCustomTools(userA).some((t) => t.name === 'text_upper')).toBe(true);

    const tpl = createCustomTool(userA, {
      name: 'custom_echo_upper',
      description: 'Uppercase a provided text value.',
      kind: 'template',
      tier: 0,
      config: { expression: 'upper(text)' },
    });
    expect(tpl.ok).toBe(true);
    if (!tpl.ok) return;
    created.push(tpl.tool.id);
    expect(tpl.tool.tier).toBe(0);
    expect(tpl.tool.category).toBe('custom.user');

    const http = createCustomTool(userA, {
      name: 'custom_http_fetch',
      description: 'Fetch a URL safely over HTTP.',
      kind: 'http',
      tier: 0,
      config: { url: 'https://example.test/{{id}}' },
    });
    expect(http.ok).toBe(true);
    if (!http.ok) return;
    created.push(http.tool.id);
    expect(http.tool.tier).toBe(1);

    const shell = createCustomTool(userA, {
      name: 'custom_shell_echo',
      description: 'Echo text using a shell command.',
      kind: 'shell',
      tier: 0,
      config: { command: 'printf %s {{text}}' },
    });
    expect(shell.ok).toBe(true);
    if (!shell.ok) return;
    created.push(shell.tool.id);
    expect(shell.tool.tier).toBe(2);

    const duplicate = createCustomTool(userA, {
      name: 'custom_echo_upper',
      description: 'Another description with the same name.',
      kind: 'template',
      config: { expression: 'lower(text)' },
    });
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.errors[0]).toContain('already exists');

    // Isolation: another user cannot see or delete user A's tool.
    expect(getCustomTool(userB, tpl.tool.id)).toBeNull();
    expect(deleteCustomTool(userB, tpl.tool.id)).toBe(false);

    const renamed = updateCustomTool(userA, tpl.tool.id, {
      name: 'custom_echo_upper_v2',
      description: 'Updated description for the tool.',
      enabled: false,
    });
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      expect(renamed.tool.name).toBe('custom_echo_upper_v2');
      expect(renamed.tool.enabled).toBe(false);
      expect(renamed.tool.description).toBe('Updated description for the tool.');
    }

    const nameConflict = updateCustomTool(userA, tpl.tool.id, { name: 'custom_http_fetch' });
    expect(nameConflict.ok).toBe(false);

    const missing = updateCustomTool(userA, 'does-not-exist', { description: 'No tool here at all.' });
    expect(missing.ok).toBe(false);

    // Disabled tools are not exposed to the model, enabled ones are.
    const descriptors = listEnabledCustomToolDescriptors(userA);
    expect(descriptors.some((d) => d.name === 'custom_echo_upper_v2')).toBe(false);
    expect(descriptors.some((d) => d.name === 'custom_http_fetch')).toBe(true);

    for (const id of created) {
      expect(deleteCustomTool(userA, id)).toBe(true);
    }
    expect(getCustomTool(userA, tpl.tool.id)).toBeNull();
  });

  it('executes template, HTTP and shell tools with argument substitution and error handling', async () => {
    const user = uid('custom-exec');

    const math = createCustomTool(user, {
      name: 'custom_math_round',
      description: 'Round the sum of two numbers.',
      kind: 'template',
      config: { expression: 'round(a + b, 2)' },
    });
    expect(math.ok).toBe(true);
    if (math.ok) {
      const { result, tier } = await executeCustomTool(user, 'custom_math_round', { a: 1.2, b: 2.34 });
      expect(tier).toBe(1);
      expect(result.ok).toBe(true);
      expect(result.badge).toBe('REAL');
      const mathData = result.data as Record<string, unknown>;
      expect(mathData.result).toBeCloseTo(3.54);
      expect(mathData.output).toBe('3.54');
    }

    process.env.AURA_CUSTOM_TEST_TOKEN = 'tok-123';
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.includes('/fail')) {
        return new Response('upstream down', { status: 502, headers: { 'content-type': 'text/plain' } });
      }
      return new Response(JSON.stringify({ ok: true, body: init?.body ?? null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const http = createCustomTool(user, {
      name: 'custom_http_post',
      description: 'POST JSON to an endpoint with auth.',
      kind: 'http',
      tier: 1,
      config: {
        url: 'https://api.example.test/items/{{item}}',
        method: 'POST',
        headers: { 'X-Auth': '{{env:AURA_CUSTOM_TEST_TOKEN}}' },
        body: '{"name":"{{name}}"}',
      },
    });
    expect(http.ok).toBe(true);

    const okRes = await executeCustomTool(user, 'custom_http_post', {
      item: 'a b/c',
      name: 'Ada "Lovelace"',
    });
    expect(okRes.result.ok).toBe(true);
    expect((okRes.result.data as Record<string, unknown>).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain('/items/a%20b%2Fc');
    expect((calledInit.headers as Record<string, string>)['X-Auth']).toBe('tok-123');
    expect((calledInit.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(calledInit.body).toBe('{"name":"Ada \\"Lovelace\\""}');
    const parsed = (okRes.result.data as Record<string, unknown>).body as { ok?: boolean; body?: string };
    expect(parsed.ok).toBe(true);

    const failing = await executeCustomTool(user, 'custom_http_post', { item: 'fail', name: 'x' });
    expect(failing.result.ok).toBe(false);
    expect(failing.result.error).toBe('HTTP 502');

    // URL schemes cannot be templated: validation only accepts literal http(s).
    const badHttp = createCustomTool(user, {
      name: 'custom_http_bad',
      description: 'HTTP tool with a templated scheme.',
      kind: 'http',
      config: { url: '{{scheme}}://example.test/' },
    });
    expect(badHttp.ok).toBe(false);
    if (!badHttp.ok) expect(badHttp.errors.some((e) => e.includes('http:// or https://'))).toBe(true);

    const marker = `/tmp/opencode/custom-shell-injected-${process.pid}-${Date.now()}`;
    try {
      fs.rmSync(marker, { force: true });
    } catch {
      // ignore
    }
    const shell = createCustomTool(user, {
      name: 'custom_shell_printf',
      description: 'Print text using printf in the shell.',
      kind: 'shell',
      tier: 1,
      config: { command: 'printf %s {{text}}' },
    });
    expect(shell.ok).toBe(true);
    const injectionAttempt = `it's; touch ${marker}`;
    const shellRes = await executeCustomTool(user, 'custom_shell_printf', { text: injectionAttempt });
    expect(shellRes.tier).toBe(2);
    expect(shellRes.result.ok).toBe(true);
    expect((shellRes.result.data as Record<string, unknown>).stdout).toBe(injectionAttempt);
    expect(fs.existsSync(marker)).toBe(false);

    const shellFail = createCustomTool(user, {
      name: 'custom_shell_fail',
      description: 'Shell tool that exits with a failure code.',
      kind: 'shell',
      config: { command: 'echo boom >&2; exit 7' },
    });
    expect(shellFail.ok).toBe(true);
    const failRes = await executeCustomTool(user, 'custom_shell_fail', {});
    expect(failRes.result.ok).toBe(false);
    expect(failRes.result.error).toContain('exit 7');
    expect((failRes.result.data as Record<string, unknown>).exitCode).toBe(7);

    // Disabled and unknown tools return clean errors.
    const disabled = createCustomTool(user, {
      name: 'custom_disabled_tpl',
      description: 'A disabled template tool for tests.',
      kind: 'template',
      enabled: false,
      config: { expression: 'upper(text)' },
    });
    expect(disabled.ok).toBe(true);
    const disabledRes = await executeCustomTool(user, 'custom_disabled_tpl', { text: 'x' });
    expect(disabledRes.result.ok).toBe(false);
    expect(disabledRes.result.error).toContain('disabled');

    const unknownRes = await executeCustomTool(user, 'nope_not_here', {});
    expect(unknownRes.result.ok).toBe(false);
    expect(unknownRes.result.error).toContain('Unknown custom tool');
  });
});
