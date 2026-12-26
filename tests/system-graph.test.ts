import { describe, expect, it } from 'vitest';
import {
  appIconUrl,
  detectAppKey,
  getGroupDef,
  groupForToken,
  iconSlugCandidates,
  resolveAppSpec,
} from '@/lib/app-registry';
import { isLiveProcess, isRunningProcess } from '@/lib/system-graph';

describe('system graph app registry', () => {
  it('recognises specific apps before generic interpreters', () => {
    expect(detectAppKey('firedragon', '/usr/lib/firedragon/firedragon -contentproc', '/home/technog')).toBe('firedragon');
    expect(detectAppKey('python', '/usr/bin/blueman-applet', '/home/technog')).toBe('blueman');
    expect(detectAppKey('python3', '/opt/antigravity/bin/python server.py', '/home/technog')).toBe('antigravity');
    expect(detectAppKey('node', 'next-server (v16.0.0)', '/run/media/technog/Practices/Assistant')).toBe('aura');
    expect(detectAppKey('node', '/opt/app/server.js', '/tmp/elsewhere')).toBe('node');
  });

  it('creates sanitized dynamic specs with heuristic layers and stable colors', () => {
    const spec = resolveAppSpec('dyn:My Daemon!');
    expect(spec.key).toBe('dyn:My Daemon!');
    expect(spec.label).toBe('My');
    expect(spec.color).toMatch(/^#[0-9a-f]{6}$/i);
    const unknown = detectAppKey('some-tool', '/usr/bin/some-tool --flag', '/home/technog');
    expect(unknown).toBe('dyn:some-tool');
  });

  it('classifies dynamic tokens into graph layers', () => {
    expect(groupForToken('firefox')).toBe('browser');
    expect(groupForToken('ollama-runner')).toBe('ai');
    expect(groupForToken('postgres')).toBe('runtime');
    expect(groupForToken('wireguard')).toBe('network');
    expect(groupForToken('random-blob')).toBe('other');
    expect(getGroupDef('runtime').key).toBe('runtime');
    expect(getGroupDef('missing-layer').key).toBe('other');
  });

  it('builds icon candidates and versioned icon URLs', () => {
    const spec = resolveAppSpec('dyn:sway');
    expect(iconSlugCandidates(spec)).toContain('sway');
    expect(iconSlugCandidates(resolveAppSpec('firedragon'))).toContain('firedragon');
    expect(appIconUrl('dyn:sway')).toBe('/api/system/icon?app=dyn%3Asway&v=2');
  });

  it('shows only actively running processes (state R), never sleeping, stopped, zombie or dead', () => {
    for (const stat of ['R', 'R<', 'Rl', 'RN', 'Rsl+']) {
      expect(isRunningProcess(stat)).toBe(true);
    }
    for (const stat of ['S', 'Sl', 'Ssl', 'D', 'I', 'SNl', 'T', 't', 'Tl', 'T<', 'Z', 'Z<', 'X', 'x', '']) {
      expect(isRunningProcess(stat)).toBe(false);
    }
  });

  it('keeps sleeping workers for software aggregation but drops stopped, zombie and dead rows', () => {
    for (const stat of ['R', 'Rl', 'S', 'Sl', 'Ss', 'D', 'I', 'SNl']) {
      expect(isLiveProcess(stat)).toBe(true);
    }
    for (const stat of ['T', 't', 'Tl', 'T<', 'Z', 'Z<', 'X', 'x', '']) {
      expect(isLiveProcess(stat)).toBe(false);
    }
  });
});
