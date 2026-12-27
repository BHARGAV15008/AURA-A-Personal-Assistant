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
import {
  CAMERA_PRESETS,
  UNIVERSE_FOV,
  orbitRingPoint3D,
  projectPoint3D,
  rotatePoint3D,
} from '@/components/system-graph/universe3d';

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

describe('universe3d orbit lanes', () => {
  it('keeps every orbit point at its lane radius for any angle or roll', () => {
    for (const angle of [0, 0.7, Math.PI / 2, 2.4, Math.PI, 4.9]) {
      const p = orbitRingPoint3D(angle, 190, 0.497, 0.22);
      expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(190, 6);
    }
    for (const roll of [-0.6, 0.22, 1.1]) {
      const p = orbitRingPoint3D(1.2, 242, 0.561, roll);
      expect(Math.hypot(p.x, p.y, p.z)).toBeCloseTo(242, 6);
    }
  });

  it('projects concentric flattened lanes around the core at the default camera', () => {
    const { yaw, pitch } = CAMERA_PRESETS.universe;
    const extents = (radius: number, tilt: number) => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < 120; i += 1) {
        const a = (i / 120) * Math.PI * 2;
        const pt = orbitRingPoint3D(a, radius, tilt, 0.22);
        const r = rotatePoint3D(pt.x, pt.y, pt.z, yaw, pitch);
        const p = projectPoint3D(r.x, r.y, r.z, 0, 0, 1, UNIVERSE_FOV);
        expect(p.visible).toBe(true);
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
      return { halfW: (maxX - minX) / 2, halfH: (maxY - minY) / 2 };
    };

    const group = extents(138, 0.342);
    const software = extents(242, 0.561);
    const activity = extents(310, 0.564);

    // Outer lanes strictly wrap the inner lanes in both screen axes.
    expect(software.halfW).toBeGreaterThan(group.halfW);
    expect(software.halfH).toBeGreaterThan(group.halfH);
    expect(activity.halfW).toBeGreaterThan(software.halfW);
    expect(activity.halfH).toBeGreaterThan(software.halfH);

    // Tilt folds the rings into flattened ellipses rather than circles.
    expect(activity.halfW).toBeGreaterThan(activity.halfH);
    expect(activity.halfH / activity.halfW).toBeGreaterThan(0.6);
  });

  it('wraps every lane around the host core (origin projects to the screen centre)', () => {
    const origin = projectPoint3D(0, 0, 0, 320, 240, 1, UNIVERSE_FOV);
    expect(origin.visible).toBe(true);
    expect(origin.x).toBe(320);
    expect(origin.y).toBe(240);
    expect(origin.scale).toBeCloseTo(1, 6);
  });
});
