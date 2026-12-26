import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_GESTURES } from '@/lib/gesture-config';
import { GestureDemo, GestureSymbol } from '@/components/GestureVisuals';

describe('gesture visuals', () => {
  it('renders a hand symbol and animated demo for every mapped gesture', () => {
    const outDir = process.env.GESTURE_PREVIEW_DIR;
    if (outDir) mkdirSync(outDir, { recursive: true });
    expect(DEFAULT_GESTURES.length).toBe(39);
    const missingDemoAnimation: string[] = [];

    for (const g of DEFAULT_GESTURES) {
      const symbol = renderToStaticMarkup(<GestureSymbol id={g.id} className="text-cyan-300" />);
      const demo = renderToStaticMarkup(<GestureDemo id={g.id} className="text-cyan-300" />);
      expect(symbol.startsWith('<svg')).toBe(true);
      expect(demo.startsWith('<svg')).toBe(true);
      expect(symbol).toContain('viewBox="0 0 64 64"');
      expect(demo).toContain('viewBox="0 0 120 60"');
      expect(symbol).toContain('currentColor');
      expect(symbol.length).toBeGreaterThan(400);
      expect(demo.length).toBeGreaterThan(500);
      if (!demo.includes('gd-')) missingDemoAnimation.push(g.id);
      if (outDir) {
        writeFileSync(path.join(outDir, `${g.id}-symbol.svg`), symbol);
        writeFileSync(path.join(outDir, `${g.id}-demo.svg`), demo);
      }
    }
    expect(missingDemoAnimation).toEqual([]);
  });
});
