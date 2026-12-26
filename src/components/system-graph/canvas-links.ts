import type { SystemGraphPayload } from '@/lib/system-graph-types';
import {
  IMPACT_HEX,
  clamp,
  hashStr,
  type Pos,
  type Projected,
  type Sector,
  type ViewState,
} from './core';

type Projector = (p: Pos) => Projected;

function hexRgba(hex: string, alpha: number): string {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#818cf8';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function traceRing(ctx: CanvasRenderingContext2D, project: Projector, radius: number, y = 0, segs = 96): void {
  ctx.beginPath();
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const p = project({ x: Math.cos(a) * radius, y, z: Math.sin(a) * radius, angle: a });
    if (i === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  }
  ctx.closePath();
}

function traceSector(ctx: CanvasRenderingContext2D, project: Projector, sector: Sector, radius = 1.5): void {
  const steps = Math.max(4, Math.ceil((sector.a1 - sector.a0) / 0.08));
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = sector.a0 + ((sector.a1 - sector.a0) * i) / steps;
    const p = project({ x: Math.cos(a) * radius, y: 0, z: Math.sin(a) * radius, angle: a });
    if (i === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  }
}

/** Layer orbit rings + colored category sector arcs ("layer by layer" grouping). */
export function drawOrbits(
  ctx: CanvasRenderingContext2D,
  project: Projector,
  view: ViewState,
  sectors: Sector[],
  focusActive: boolean,
  now = 0,
  fx = false
): void {
  ctx.save();
  ctx.globalAlpha = focusActive ? 0.55 : 1;
  const breathe = 0.85 + 0.15 * Math.sin(now * 0.0012);
  const rings: Array<{ r: number; color: string; dash: number[]; visible: boolean; speed: number }> = [
    { r: 1.5, color: 'rgba(148,163,184,0.30)', dash: [2, 6], visible: true, speed: 0.00015 },
    { r: 3.1, color: 'rgba(129,140,248,0.28)', dash: [], visible: true, speed: 0.00012 },
    { r: 4.3, color: 'rgba(56,189,248,0.18)', dash: [2, 7], visible: view.layers.processes, speed: 0.0001 },
    { r: 5.45, color: 'rgba(244,114,182,0.17)', dash: [2, 8], visible: view.layers.activities, speed: 0.000085 },
  ];
  for (const ring of rings) {
    if (!ring.visible) continue;
    // Soft energy band under the ring
    traceRing(ctx, project, ring.r, 0, 96);
    ctx.setLineDash([]);
    ctx.lineWidth = fx ? 7 : 4;
    ctx.strokeStyle = ring.color.replace(/[\d.]+\)$/, `${(fx ? 0.09 : 0.05) * breathe})`);
    ctx.stroke();
    // Crisp ring
    traceRing(ctx, project, ring.r, 0, 96);
    ctx.setLineDash(ring.dash);
    ctx.lineDashOffset = fx ? -now * ring.speed * 12 : 0;
    ctx.lineWidth = 1;
    ctx.strokeStyle = ring.color;
    ctx.stroke();
    ctx.setLineDash([]);

    if (fx) {
      // Comet-like beads orbiting each ring in opposite directions
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const beads = 2;
      for (let k = 0; k < beads; k++) {
        const dir = k === 0 ? 1 : -1;
        const baseAng = (now * ring.speed * dir + k * Math.PI + ring.r * 1.7) % (Math.PI * 2);
        for (let t = 0; t < 4; t++) {
          const a = baseAng - dir * t * 0.045;
          const p = project({ x: Math.cos(a) * ring.r, y: 0, z: Math.sin(a) * ring.r, angle: a });
          const fade = 1 - t / 4;
          ctx.globalAlpha = fade * 0.85;
          ctx.fillStyle = k === 0 ? '#a5b4fc' : '#7dd3fc';
          ctx.shadowBlur = t === 0 ? 12 : 0;
          ctx.shadowColor = '#818cf8';
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, (t === 0 ? 2.4 : 1.7 - t * 0.3), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  const sectorAlpha = focusActive ? 0.35 : 0.72;
  for (const s of sectors) {
    if (s.a1 - s.a0 < 0.02) continue;
    // Soft glowing band
    traceSector(ctx, project, s, 1.5);
    ctx.strokeStyle = s.color;
    ctx.globalAlpha = sectorAlpha * (fx ? 0.16 : 0.08);
    ctx.lineWidth = fx ? 11 : 7;
    ctx.lineCap = 'round';
    ctx.stroke();
    // Crisp arc
    traceSector(ctx, project, s, 1.5);
    ctx.globalAlpha = sectorAlpha;
    ctx.lineWidth = 3;
    ctx.shadowBlur = 12;
    ctx.shadowColor = s.color;
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Running highlight pulse along the arc
    if (fx) {
      traceSector(ctx, project, s, 1.5);
      ctx.setLineDash([5, 90]);
      ctx.lineDashOffset = -now * 0.04;
      ctx.globalAlpha = Math.min(1, sectorAlpha + 0.15);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = focusActive ? 0.55 : 1;
  }
  ctx.restore();
}

export interface DrawLinksParams {
  ctx: CanvasRenderingContext2D;
  proj: Map<string, Projected>;
  data: SystemGraphPayload;
  view: ViewState;
  now: number;
  fx: boolean;
  /** Selected node id when a selection exists, otherwise the hovered node id. */
  focusId: string | null;
  /** True when focusId comes from an explicit selection (dims unrelated links/nodes). */
  selectedActive: boolean;
  /** Nodes connected to the selected node (only meaningful when selectedActive). */
  neighbors: Set<string>;
}

/**
 * Draws links with blast-radius colors:
 *   red    = stopping / corrupting the source strongly affects the target
 *   amber  = partial degradation or warning
 *   green  = safe / isolated helper
 * Selecting a node keeps its links bright (with flowing particles) and darkens everything else.
 */
export function drawLinks({ ctx, proj, data, view, now, fx, focusId, selectedActive, neighbors }: DrawLinksParams): void {
  if (!view.layers.links) return;
  ctx.save();
  ctx.lineCap = 'round';

  data.links.forEach((l, idx) => {
    const a = proj.get(l.source);
    const b = proj.get(l.target);
    if (!a || !b) return;

    const connected = focusId ? neighbors.has(l.source) && neighbors.has(l.target) : false;
    const color = IMPACT_HEX[l.impact];
    let alpha: number;
    let width: number;
    let showParticle = false;
    let glow = false;
    let dashFlow = false;

    if (focusId && selectedActive) {
      if (connected) {
        alpha = 0.94;
        width = l.impact === 'critical' ? 2.4 : 1.8;
        showParticle = true;
        glow = true;
        dashFlow = l.impact === 'critical';
      } else {
        alpha = 0.045;
        width = 0.7;
      }
    } else if (focusId) {
      if (connected) {
        alpha = 0.85;
        width = 1.7;
        showParticle = true;
        dashFlow = l.impact === 'critical';
      } else {
        alpha = 0.07;
        width = 0.7;
      }
    } else {
      alpha = l.kind === 'hierarchy' ? 0.2 : l.kind === 'instance' ? 0.3 : 0.27;
      if (l.impact === 'critical') alpha += 0.08;
      width = l.impact === 'critical' ? 1.3 : l.kind === 'hierarchy' ? 0.9 : 1.0;
      showParticle = l.impact === 'critical' || l.kind === 'runtime';
      dashFlow = fx && l.impact === 'critical';
    }

    if (fx && !(focusId && selectedActive && !connected)) {
      // Perspective depth cue: links further from the camera fade slightly
      const depth = clamp((((a.persp + b.persp) / 2) - 0.72) / 0.5, 0, 1);
      alpha *= 0.82 + 0.18 * depth;
    }

    const dx = b.sx - a.sx;
    const dy = b.sy - a.sy;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const sign = hashStr(l.id) % 2 ? 1 : -1;
    const wave = fx ? 1 + 0.25 * Math.sin(now * 0.0011 + idx * 0.7) : 1;
    const curve = clamp(dist * 0.09, 0, 26) * sign * wave;
    const qx = (a.sx + b.sx) / 2 + nx * curve;
    const qy = (a.sy + b.sy) / 2 + ny * curve;

    const strokeCurve = (strokeStyle: string | CanvasGradient, lineWidth: number, g: number) => {
      ctx.save();
      ctx.globalAlpha = alpha * g;
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.quadraticCurveTo(qx, qy, b.sx, b.sy);
      ctx.stroke();
      ctx.restore();
    };

    // Wide soft underglow for glow links
    if (fx && glow) {
      ctx.save();
      ctx.globalAlpha = alpha * 0.22;
      ctx.strokeStyle = color;
      ctx.lineWidth = width * 4.2;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.quadraticCurveTo(qx, qy, b.sx, b.sy);
      ctx.stroke();
      ctx.restore();
    }

    let stroke: string | CanvasGradient = color;
    if (fx && alpha > 0.2) {
      // Tapered ends give links a flowing energy-arc feel
      const grad = ctx.createLinearGradient(a.sx, a.sy, b.sx, b.sy);
      grad.addColorStop(0, hexRgba(color, 0.25));
      grad.addColorStop(0.35, hexRgba(color, 1));
      grad.addColorStop(0.65, hexRgba(color, 1));
      grad.addColorStop(1, hexRgba(color, 0.25));
      stroke = grad;
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.shadowBlur = glow ? 12 : 0;
    ctx.shadowColor = color;
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.quadraticCurveTo(qx, qy, b.sx, b.sy);
    ctx.stroke();
    ctx.restore();

    // Energy flow dashes along critical links
    if (dashFlow) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, alpha + 0.05);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = Math.max(0.8, width * 0.45);
      ctx.setLineDash([3, 14]);
      ctx.lineDashOffset = -now * 0.018;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.quadraticCurveTo(qx, qy, b.sx, b.sy);
      ctx.stroke();
      ctx.restore();
    }

    if (showParticle && alpha > 0.1) {
      const count = selectedActive && connected ? (fx ? 3 : 2) : fx ? 2 : 1;
      const speed = l.impact === 'critical' ? 0.00022 : 0.00016;
      const baseR = selectedActive && connected ? 2.9 : 1.9;
      for (let k = 0; k < count; k++) {
        const t = (now * speed + idx * 0.137 + k * 0.5) % 1;
        // Trail segments behind the particle head
        const trail = fx ? 3 : 0;
        for (let tr = trail; tr >= 0; tr--) {
          const tt = t - tr * 0.016;
          if (tt < 0) continue;
          const mt = 1 - tt;
          const px = mt * mt * a.sx + 2 * mt * tt * qx + tt * tt * b.sx;
          const py = mt * mt * a.sy + 2 * mt * tt * qy + tt * tt * b.sy;
          const head = tr === 0;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = head ? Math.min(1, alpha + 0.2) : Math.max(0, alpha * 0.32 * (1 - tr / (trail + 1)));
          ctx.fillStyle = color;
          ctx.shadowBlur = head ? 10 : 0;
          ctx.shadowColor = color;
          ctx.beginPath();
          ctx.arc(px, py, head ? baseR : Math.max(0.7, baseR * (1 - tr * 0.25)), 0, Math.PI * 2);
          ctx.fill();
          if (head) {
            ctx.fillStyle = 'rgba(255,255,255,0.9)';
            ctx.beginPath();
            ctx.arc(px, py, 1, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }
    }
  });

  ctx.restore();
}
