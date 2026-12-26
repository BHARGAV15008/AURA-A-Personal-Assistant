import { describe, expect, it } from 'vitest';
import { resolveAiEndpoint, runAgentLoop } from '../src/lib/llm';
import { deleteMemory, saveMemoryNode, searchMemoriesCombined } from '../src/lib/memory-extract';
import { DEFAULT_SETTINGS } from '../src/lib/types';

describe('Saved Memory + Global Memory -> Web -> Any AI Pipeline', () => {
  it('resolves saved and global memory nodes before web search', async () => {
    const saved = saveMemoryNode('Aditya drinks espresso every morning', 'routine', 'test', 0.95, 'default');
    const globalNode = saveMemoryNode('AURA headquarters timezone is Asia/Kolkata IST', 'fact', 'test', 0.95, 'global');

    const matches = searchMemoriesCombined('What is the headquarters timezone?', 'default');
    expect(matches.some((m) => m.scope === 'global' && m.content.includes('Asia/Kolkata'))).toBe(true);

    let reply = '';
    const tools: string[] = [];
    await runAgentLoop('What is the headquarters timezone?', [], { ...DEFAULT_SETTINGS, llmProvider: 'auto' }, 'test', {
      onToken: (d) => {
        reply += d;
      },
      onToolCall: (n) => tools.push(n),
      onToolResult: () => {},
      onCitation: () => {},
    });

    expect(reply).toContain('Global Memory');
    expect(reply).toContain('Asia/Kolkata');
    expect(tools).not.toContain('web_search');

    if (saved) deleteMemory(saved.id);
    if (globalNode) deleteMemory(globalNode.id);
  });

  it('does not call web_search when no AI provider is configured', async () => {
    let reply = '';
    const tools: string[] = [];
    await runAgentLoop(
      'Who invented the World Wide Web in 1989?',
      [],
      { ...DEFAULT_SETTINGS, llmProvider: 'auto' },
      'test',
      {
        onToken: (d) => {
          reply += d;
        },
        onToolCall: (n) => tools.push(n),
        onToolResult: () => {},
        onCitation: () => {},
      }
    );

    expect(tools).not.toContain('web_search');
    expect(reply).toContain("I don't have an AI provider configured yet");
    expect(reply.length).toBeGreaterThan(20);
  });

  it('resolves custom OpenAI-compatible AI provider settings cleanly', async () => {
    const custom = await resolveAiEndpoint({
      ...DEFAULT_SETTINGS,
      llmProvider: 'custom',
      customAiBaseUrl: 'https://api.openai.com/v1/',
      customAiModel: 'gpt-4o-mini',
      customAiApiKey: 'sk-test-placeholder-only',
    });
    expect(custom?.provider).toBe('custom');
    expect(custom?.baseUrl).toBe('https://api.openai.com/v1');
    expect(custom?.model).toBe('gpt-4o-mini');

    const localOnly = await resolveAiEndpoint({ ...DEFAULT_SETTINGS, llmProvider: 'local' });
    expect(localOnly).toBeNull();
  });
});
