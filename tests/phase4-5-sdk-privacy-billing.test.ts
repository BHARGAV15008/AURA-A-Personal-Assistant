import { describe, expect, it } from 'vitest';
import { listCommunityTools, registerCommunityTool, validateToolPackage } from '../src/lib/tool-sdk';

describe('Community Tool SDK Contract Suite', () => {
  it('validates namespaced schemas and rejects malformed tool descriptors', () => {
    const bad = validateToolPackage({ name: 'Bad Name', category: 'invalid', description: 'short', tier: 9 as 0 });
    expect(bad.ok).toBe(false);
    expect(bad.errors.length).toBeGreaterThan(2);

    const pkg = {
      name: 'git_diff_summary',
      category: 'dev.repo.git',
      description: 'Summarize unstaged git changes safely in read-only mode.',
      tier: 0 as const,
      costEstimate: '$0',
      parameters: { type: 'object', properties: { path: { type: 'string' } } },
    };
    const valid = validateToolPackage(pkg);
    expect(valid.ok).toBe(true);

    const saved = registerCommunityTool(pkg);
    expect(saved.pkg.name).toBe('git_diff_summary');
    expect(listCommunityTools().some((t) => t.name === 'git_diff_summary')).toBe(true);
  });
});
