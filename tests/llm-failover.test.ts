import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type AuraSettings } from '../src/lib/types';
import { resolveAiEndpoints, runAgentLoop } from '../src/lib/llm';

const PROVIDER_ENV_KEYS = [
  'GLM_API_KEY',
  'OPENAI_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'OPENROUTER_API_KEY',
  'GROQ_API_KEY',
  'NVIDIA_API_KEY',
  'NVIDIA_NIM_API_KEY',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'OLLAMA_BASE_URL',
] as const;

const savedEnv: Record<string, string | undefined> = {};
for (const key of PROVIDER_ENV_KEYS) savedEnv[key] = process.env[key];

function settings(patch: Partial<AuraSettings> = {}): AuraSettings {
  return { ...DEFAULT_SETTINGS, ...patch };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function authOf(init?: RequestInit): string {
  const headers = (init?.headers ?? {}) as Record<string, string>;
  return headers.Authorization || headers.authorization || '';
}

beforeEach(() => {
  for (const key of PROVIDER_ENV_KEYS) delete process.env[key];
  process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:1/v1';
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of PROVIDER_ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

describe('LLM endpoint resolution and failover', () => {
  it('resolves configured endpoints in the documented provider order', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    process.env.NVIDIA_API_KEY = 'nvidia-key';
    process.env.ANTHROPIC_API_KEY = 'anthropic-key';

    // No local Ollama serves the test URL.
    const fetchMock = vi.fn(async () => jsonResponse({}, 404));
    vi.stubGlobal('fetch', fetchMock);

    const general = await resolveAiEndpoints(settings());
    expect(general.map((e) => e.provider)).toEqual(['groq', 'nvidia', 'anthropic']);
    expect(general[0]).toMatchObject({ provider: 'groq', apiKey: 'groq-key' });
    expect(general[0].model).toBeTruthy();
    expect(general[0].baseUrl).toMatch(/\/v1$/);
    expect(general[1]).toMatchObject({ apiKey: 'nvidia-key' });
    expect(general[2]).toMatchObject({ apiKey: 'anthropic-key' });

    const security = await resolveAiEndpoints(settings({ mode: 'security' }));
    expect(security.map((e) => e.provider)).toEqual(['anthropic', 'nvidia', 'groq']);

    for (const mode of ['pentest', 'forensics', 'ethicalhacking'] as const) {
      const sec = await resolveAiEndpoints(settings({ mode }));
      expect(sec[0].provider).toBe('anthropic');
    }

    // Custom key in auto mode comes first.
    const withCustom = await resolveAiEndpoints(
      settings({ customAiApiKey: 'custom-key', customAiBaseUrl: 'https://custom.test/v1', customAiModel: 'my-model' })
    );
    expect(withCustom[0]).toMatchObject({
      provider: 'custom',
      baseUrl: 'https://custom.test/v1',
      model: 'my-model',
      apiKey: 'custom-key',
    });
    expect(withCustom[1].provider).toBe('groq');
  });

  it('honours explicit provider selection and empty-key cases', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, 404)));

    expect(await resolveAiEndpoints(settings({ llmProvider: 'local' }))).toEqual([]);
    expect(await resolveAiEndpoints(settings({ llmProvider: 'groq' }))).toEqual([]);
    expect(await resolveAiEndpoints(settings({ llmProvider: 'custom' }))).toEqual([]);

    process.env.GROQ_API_KEY = 'env-groq';
    const groq = await resolveAiEndpoints(settings({ llmProvider: 'groq', customAiModel: 'override-model' }));
    expect(groq.length).toBe(1);
    expect(groq[0]).toMatchObject({ provider: 'groq', apiKey: 'env-groq', model: 'override-model' });

    const custom = await resolveAiEndpoints(
      settings({
        llmProvider: 'custom',
        customAiBaseUrl: 'https://my-gateway.test/v1/',
        customAiModel: 'gw-model',
        customAiApiKey: 'gw-key',
      })
    );
    expect(custom).toEqual([
      { provider: 'custom', baseUrl: 'https://my-gateway.test/v1', model: 'gw-model', apiKey: 'gw-key' },
    ]);

    // Ollama preference falls back to the configured model when nothing is listening.
    const ollama = await resolveAiEndpoints(settings({ llmProvider: 'ollama', customAiModel: 'llama-test' }));
    expect(ollama).toEqual([
      { provider: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama-test', apiKey: '' },
    ]);
  });

  it('falls through failing providers to the next configured endpoint', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    process.env.NVIDIA_API_KEY = 'nvidia-key';
    process.env.ANTHROPIC_API_KEY = 'anthropic-key';

    const authOrder: string[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/models')) return jsonResponse({}, 404);
      const auth = authOf(init);
      authOrder.push(auth);
      if (auth === 'Bearer groq-key') return jsonResponse({ error: 'overloaded' }, 503);
      if (auth === 'Bearer nvidia-key') return jsonResponse({ error: 'server error' }, 500);
      const body = JSON.parse(String(init?.body ?? '{}')) as { model?: string; messages?: unknown[] };
      expect(body.model).toBeTruthy();
      expect(Array.isArray(body.messages)).toBe(true);
      return jsonResponse({
        choices: [{ message: { role: 'assistant', content: 'Failover works.' } }],
        usage: { prompt_tokens: 10, completion_tokens: 2 },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    let streamed = '';
    const citations: unknown[] = [];
    const result = await runAgentLoop(
      'Explain why leaves appear green in one sentence.',
      [],
      settings(),
      'failover-test-session',
      {
        onToken: (t) => { streamed += t; },
        onToolCall: () => {},
        onToolResult: () => {},
        onCitation: (c) => citations.push(c),
      }
    );

    expect(result).toBe('Failover works.');
    expect(streamed).toBe('Failover works.');
    expect(authOrder).toEqual(['Bearer groq-key', 'Bearer nvidia-key', 'Bearer anthropic-key']);
  });

  it('does not try another provider after a provider started executing tools', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    process.env.NVIDIA_API_KEY = 'nvidia-key';

    let groqCalls = 0;
    const authOrder: string[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/models')) return jsonResponse({}, 404);
      const auth = authOf(init);
      authOrder.push(auth);
      if (auth === 'Bearer groq-key') {
        groqCalls += 1;
        if (groqCalls === 1) {
          return jsonResponse({
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: null,
                  tool_calls: [
                    {
                      id: 'call_1',
                      type: 'function',
                      function: { name: 'calculator', arguments: '{"expression":"6*7"}' },
                    },
                  ],
                },
              },
            ],
          });
        }
        return jsonResponse({ error: 'provider died mid-loop' }, 500);
      }
      return jsonResponse({ choices: [{ message: { content: 'should not be reached' } }] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const toolResults: Array<{ name: string; res: unknown }> = [];
    const reply = await runAgentLoop(
      'Explain why leaves appear green in one sentence.',
      [],
      settings(),
      'failover-tool-session',
      {
        onToken: () => {},
        onToolCall: () => {},
        onToolResult: (name, res) => toolResults.push({ name, res }),
        onCitation: () => {},
      }
    );

    // Groq executed a tool then failed; failover must stop to avoid duplicate side effects.
    expect(groqCalls).toBe(2);
    // Only provider calls with an auth header are counted; the local web-search
    // fallback may make unauthenticated requests afterwards.
    expect(authOrder.filter((a) => a.startsWith('Bearer '))).toEqual(['Bearer groq-key', 'Bearer groq-key']);
    // The first tool result came from the in-flight provider call; the local
    // fallback may run read-only tools afterwards, but no other provider is tried.
    expect(toolResults.length).toBeGreaterThanOrEqual(1);
    expect(toolResults[0].name).toBe('calculator');
    expect(toolResults[0].res).toMatchObject({ ok: true });
    // Falls back to the local deterministic path, not the next provider's "should not be reached".
    expect(reply).not.toBe('should not be reached');
  });

  it('answers simple greetings without calling any provider', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      if (String(input).endsWith('/models')) return jsonResponse({}, 404);
      return jsonResponse({ choices: [{ message: { content: 'provider should not run' } }] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const reply = await runAgentLoop('hello', [], settings(), 'greeting-session', {
      onToken: () => {},
      onToolCall: () => {},
      onToolResult: () => {},
      onCitation: () => {},
    });
    expect(reply.length).toBeGreaterThan(0);
    expect(fetchMock.mock.calls.every(([u]) => String(u).endsWith('/models'))).toBe(true);
  });
});
