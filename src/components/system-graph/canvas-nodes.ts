import type { GraphNode, SystemGraphPayload } from '@/lib/system-graph-types';
import {
  IMPACT_HEX,
  clamp,
  easeOutBack,
  hashStr,
  type Hit,
  type IconEntry,
  type Projected,
  type ViewState,
} from './core';

const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

export interface DrawNodesParams {
  ctx: CanvasRenderingContext2D;
  now: number;
  data: SystemGraphPayload;
  proj: Map<string, Projected>;
  view: ViewState;
  icons: Map<string, IconEntry>;
  hoverId: string | null;
  selectedId: string | null;
  neighbors: Set<string>;
  matchSet: Set<string> | null;
  born: Map<string, number>;
  sizeBase: number;
  w: number;
  h: number;
  fx: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#818cf8';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function trim(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Centered pill label; (x, y) is the vertical center of the pill. */
function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  alpha: number,
  font = `600 10px ${FONT}`
): void {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 10;
  const h = 15;
  const px = clamp(x - w / 2, 4, ctx.canvas.clientWidth - w - 4);
  const py = clamp(y - h / 2, 4, ctx.canvas.clientHeight - h - 4);
  rr(ctx, px, py, w, h, 6);
  ctx.fillStyle = 'rgba(4,8,17,0.78)';
  ctx.globalAlpha = alpha;
  ctx.fill();
  ctx.strokeStyle = hexToRgba(color, 0.4);
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(text, px + w / 2, py + h / 2 + 0.5);
  ctx.restore();
}

function baseRadius(n: GraphNode): number {
  switch (n.kind) {
    case 'system':
      return 28;
    case 'group':
      return 11;
    case 'software':
      return 11 + Math.min(8, Math.sqrt(n.instances ?? 1) * 2.0 + (n.cpuPct ?? 0) * 0.08);
    case 'process':
      return 5.0 + Math.min(4.8, Math.sqrt(n.rssMb ?? 0) * 0.18 + (n.cpuPct ?? 0) * 0.05);
    case 'activity':
      return 7.5;
  }
}

export function drawNodes(p: DrawNodesParams): Hit[] {
  const { ctx, now, data, proj, view, icons, hoverId, selectedId, neighbors, matchSet, born, sizeBase, fx } = p;
  const hits: Hit[] = [];
  // Simple label collision avoidance: labels are drawn far→near and skipped when they
  // would overlap an already placed pill (focused labels always win).
  const placedLabels: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];

  const visible = (n: GraphNode): boolean => {
    if (n.kind === 'process' && !view.layers.processes) return false;
    if (n.kind === 'activity' && !view.layers.activities) return false;
    return true;
  };

  const list: Array<{ n: GraphNode; sx: number; sy: number; z2: number; persp: number }> = [];
  for (const n of data.nodes) {
    if (!visible(n)) continue;
    const q = proj.get(n.id);
    if (!q) continue;
    list.push({ n, sx: q.sx, sy: q.sy, z2: q.z2, persp: q.persp });
  }
  list.sort((a, b) => a.z2 - b.z2);

  for (const item of list) {
    const { n, sx, sy, z2, persp } = item;
    const color = n.color || '#818cf8';
    const imp = IMPACT_HEX[n.impact];
    const isSelected = selectedId === n.id;
    const isHovered = hoverId === n.id;
    const connected = !selectedId || neighbors.has(n.id);
    const isNew = now - (born.get(n.id) ?? -1e9) < 8000;
    const spawnAge = now - (born.get(n.id) ?? -1e9);
    const spawnScale = spawnAge < 700 ? Math.max(0.05, easeOutBack(Math.max(0, spawnAge) / 700)) : 1;
    const isMatch = matchSet ? matchSet.has(n.id) : false;

    let alpha = 1;
    if (selectedId && !connected) alpha = 0.13;
    alpha *= 0.62 + 0.38 * clamp((z2 + 5.5) / 11, 0, 1);
    if (matchSet && !isMatch) alpha *= 0.25;
    if (isSelected || isHovered || isMatch) alpha = 1;

    const r = Math.max(1.4, baseRadius(n) * sizeBase * persp * spawnScale);
    const outer = r + Math.max(2, r * 0.42);
    const shown = alpha > 0.45;
    const focusLike = isSelected || isHovered || isMatch;

    // Labels -----------------------------------------------------------
    const labelAllowed =
      n.kind === 'system' || n.kind === 'group'
        ? true
        : n.kind === 'software'
          ? view.zoom >= 1.35 ||
            focusLike ||
            (n.instances ?? 0) >= 6 ||
            (n.cpuPct ?? 0) >= 8 ||
            (n.rssMb ?? 0) >= 700
          : n.kind === 'process'
            ? view.zoom >= 2.35 || isSelected || isHovered
            : view.zoom >= 2.0 || isSelected || isHovered;
    const showLabel = view.showLabels && labelAllowed && shown;

    ctx.save();
    ctx.globalAlpha = alpha;

    if (n.kind === 'system') {
      const cr = r * 1.55;
      // Soft atmospheric aura (transparent, never a solid opaque ball)
      const sysGlow = ctx.createRadialGradient(sx, sy, r * 0.4, sx, sy, cr * 2.0);
      sysGlow.addColorStop(0, 'rgba(56,189,248,0.16)');
      sysGlow.addColorStop(0.5, 'rgba(99,102,241,0.08)');
      sysGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sysGlow;
      ctx.beginPath();
      ctx.arc(sx, sy, cr * 2.0, 0, Math.PI * 2);
      ctx.fill();

      // Segmented 4-quadrant HUD brackets (non-round crystalline frame)
      ctx.save();
      const brkR = cr * 1.12;
      const brkRot = now * 0.00018;
      for (let b = 0; b < 4; b++) {
        const a = brkRot + (b * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(sx, sy, brkR, a - 0.24, a + 0.24);
        ctx.strokeStyle = b % 2 === 0 ? 'rgba(56,189,248,0.8)' : 'rgba(167,139,250,0.75)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      if (fx) {
        // 24-tick laser azimuth bezel
        const dialR = cr * 1.3;
        const dialRot = -now * 0.00022;
        for (let k = 0; k < 24; k++) {
          const a = dialRot + (k / 24) * Math.PI * 2;
          const major = k % 6 === 0;
          ctx.beginPath();
          ctx.moveTo(sx + Math.cos(a) * (dialR - (major ? 5.5 : 2.5)), sy + Math.sin(a) * (dialR - (major ? 5.5 : 2.5)));
          ctx.lineTo(sx + Math.cos(a) * dialR, sy + Math.sin(a) * dialR);
          ctx.strokeStyle = major ? 'rgba(167,139,250,0.9)' : 'rgba(56,189,248,0.38)';
          ctx.lineWidth = major ? 1.6 : 0.9;
          ctx.stroke();
        }
      }
      ctx.restore();

      // Hollow counter-rotating Star-Octahedron (two intersecting wireframe diamonds)
      const drawDiamond = (radius: number, rot: number, stroke: string, fillAlpha: number, lw: number) => {
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const ang = rot + (k * Math.PI) / 2;
          const px = sx + Math.cos(ang) * radius;
          const py = sy + Math.sin(ang) * radius;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = `rgba(14, 165, 233, ${fillAlpha})`;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.stroke();
      };

      const rotA = now * 0.00045;
      const rotB = -now * 0.00035 + Math.PI / 4;
      ctx.save();
      ctx.shadowBlur = 14;
      ctx.shadowColor = '#38bdf8';
      drawDiamond(r * 1.05, rotA, 'rgba(56,189,248,0.92)', 0.06, 1.5);
      drawDiamond(r * 0.96, rotB, 'rgba(168,85,247,0.88)', 0.05, 1.4);
      drawDiamond(r * 0.56, rotA * 1.6, 'rgba(224,242,254,0.8)', 0.04, 1.1);
      ctx.shadowBlur = 0;

      // Vertex nodes + crosshairs connecting to a crisp center spark
      for (let k = 0; k < 4; k++) {
        const ang = rotA + (k * Math.PI) / 2;
        const vx = sx + Math.cos(ang) * (r * 1.05);
        const vy = sy + Math.sin(ang) * (r * 1.05);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(vx, vy);
        ctx.strokeStyle = 'rgba(125,211,252,0.28)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(vx, vy, 2.1, 0, Math.PI * 2);
        ctx.fillStyle = '#e0f2fe';
        ctx.fill();
      }
      // Tiny diamond center spark
      drawDiamond(4.2 + Math.sin(now * 0.004) * 0.9, rotB, '#ffffff', 0.5, 1.0);
      ctx.restore();
    } else if (n.kind === 'group') {
      const halo = r * 2.1;
      ctx.save();
      ctx.setLineDash([3, 6]);
      ctx.lineDashOffset = -now * 0.006;
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, halo, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = alpha * 0.16;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();
      if (fx) {
        // Slowly rotating tick marks around the layer badge
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(now * 0.00012 + hashStr(n.id) * 0.001);
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha * 0.55;
        ctx.lineWidth = 1.2;
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * (r * 1.55), Math.sin(a) * (r * 1.55));
          ctx.lineTo(Math.cos(a) * (r * 1.95), Math.sin(a) * (r * 1.95));
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else if (n.kind === 'software') {
      if (n.meta?.isSelf) {
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.lineDashOffset = -now * 0.01;
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 1.52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const glowR = fx ? 2.1 + 0.12 * Math.sin(now * 0.002 + hashStr(n.id)) : 1.7;
      const glow = ctx.createRadialGradient(sx, sy, r * 0.2, sx, sy, r * glowR);
      glow.addColorStop(0, hexToRgba(color, 0.4));
      glow.addColorStop(0.55, hexToRgba(color, 0.12));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, sy, r * glowR, 0, Math.PI * 2);
      ctx.fill();

      if (fx && (isSelected || isHovered)) {
        ctx.save();
        ctx.setLineDash([9, 7]);
        ctx.lineDashOffset = -now * 0.014;
        ctx.strokeStyle = hexToRgba(color, 0.75);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 1.85, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Circular holographic planetary pod (replaces heavy square tiles)
      if ((n.instances ?? 1) > 1 && fx) {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(-0.35);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.62, r * 0.56, 0, 0, Math.PI * 2);
        ctx.strokeStyle = hexToRgba(color, 0.48);
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();
      }

      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(6, 12, 26, 0.88)';
      ctx.shadowBlur = isSelected ? 22 : 12;
      ctx.shadowColor = color;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = isSelected || isHovered ? 2.2 : 1.5;
      ctx.strokeStyle = color;
      ctx.stroke();

      const entry = n.iconUrl ? icons.get(n.iconUrl) : undefined;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.84, 0, Math.PI * 2);
      ctx.clip();
      if (entry?.loaded && !entry.failed) {
        ctx.drawImage(entry.img, sx - r * 0.72, sy - r * 0.72, r * 1.44, r * 1.44);
      } else {
        const podGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 0.84);
        podGrad.addColorStop(0, hexToRgba(color, 0.36));
        podGrad.addColorStop(1, hexToRgba(color, 0.08));
        ctx.fillStyle = podGrad;
        ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
        ctx.fillStyle = '#f8fafc';
        ctx.font = `700 ${Math.max(8, r * 0.95)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(n.label.charAt(0).toUpperCase(), sx, sy + 0.5);
      }
      ctx.restore();

      const dotR = Math.max(2.6, r * 0.17);
      ctx.beginPath();
      ctx.arc(sx + r * 0.78, sy + r * 0.78, dotR, 0, Math.PI * 2);
      ctx.fillStyle = imp;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#050914';
      ctx.stroke();

      if ((n.instances ?? 1) > 1) {
        const txt = `×${n.instances}`;
        ctx.font = `700 8.5px ${FONT}`;
        const tw = ctx.measureText(txt).width + 8;
        const bx = sx - r - 3;
        const by = sy - r - 9;
        rr(ctx, bx, by, tw, 12, 5);
        ctx.fillStyle = 'rgba(5,10,22,0.92)';
        ctx.fill();
        ctx.strokeStyle = hexToRgba(color, 0.65);
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, bx + tw / 2, by + 6.4);
      }
    } else if (n.kind === 'process') {
      const cpu = clamp((n.cpuPct ?? 0) / 100, 0.03, 1);
      if (fx && (n.cpuPct ?? 0) >= 15) {
        // Hot process halo pulses with CPU load
        const hot = clamp((n.cpuPct ?? 0) / 100, 0, 1);
        const hp = 0.5 + 0.5 * Math.sin(now * 0.005 + hashStr(n.id));
        const halo = ctx.createRadialGradient(sx, sy, r * 0.6, sx, sy, outer * (2.1 + hot));
        halo.addColorStop(0, hexToRgba(imp, 0.28 * (0.5 + hot * 0.5)));
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.globalAlpha = alpha * (0.55 + 0.35 * hp);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(sx, sy, outer * (3.2 + hot), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(sx, sy, outer, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(148,163,184,0.18)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, outer, -Math.PI / 2, -Math.PI / 2 + cpu * Math.PI * 2);
      ctx.strokeStyle = imp;
      ctx.lineWidth = Math.max(1.8, r * 0.24);
      ctx.lineCap = 'round';
      if (n.impact === 'critical') {
        ctx.shadowBlur = 8;
        ctx.shadowColor = imp;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(color, n.status === 'zombie' ? 0.12 : 0.28);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (n.meta?.primary) {
        ctx.beginPath();
        ctx.arc(sx, sy, r * 0.4, 0, Math.PI * 2);
        ctx.fillStyle = imp;
        ctx.fill();
      }
      if (n.status === 'zombie') {
        ctx.strokeStyle = '#ff4d6d';
        ctx.lineWidth = 1.6;
        const z = r * 0.5;
        ctx.beginPath();
        ctx.moveTo(sx - z, sy - z);
        ctx.lineTo(sx + z, sy + z);
        ctx.moveTo(sx + z, sy - z);
        ctx.lineTo(sx - z, sy + z);
        ctx.stroke();
      }
    } else if (n.kind === 'activity') {
      const d = r * 1.25;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.PI / 4);
      if (n.impact === 'critical') {
        ctx.shadowBlur = 10;
        ctx.shadowColor = imp;
      }
      ctx.fillStyle = hexToRgba(color, 0.26);
      ctx.fillRect(-d, -d, d * 2, d * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-d, -d, d * 2, d * 2);
      ctx.restore();
      if (n.status === 'active') {
        ctx.save();
        ctx.setLineDash([2, 4]);
        ctx.lineDashOffset = -now * 0.012;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 1.75, 0, Math.PI * 2);
        ctx.stroke();
        if (fx) {
          // Orbiting status beacon on active activities
          const oa = now * 0.0022 + hashStr(n.id) * 0.01;
          ctx.setLineDash([]);
          ctx.fillStyle = hexToRgba(color, 0.95);
          ctx.shadowBlur = 10;
          ctx.shadowColor = color;
          ctx.beginPath();
          ctx.arc(sx + Math.cos(oa) * r * 1.75, sy + Math.sin(oa) * r * 1.75, Math.max(1.5, r * 0.16), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (n.status === 'failed') {
        ctx.strokeStyle = '#ffe4e6';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 0.95, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1.8, r * 0.26), 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.restore();

    // Hits -------------------------------------------------------------
    const hitR =
      n.kind === 'group'
        ? r * 2.2
        : n.kind === 'system'
          ? r * 1.45
          : n.kind === 'software'
            ? Math.max(r * 1.25, 13)
            : n.kind === 'process'
              ? Math.max(r + 6, 11)
              : Math.max(r + 6, 10);
    hits.push({ id: n.id, sx, sy, r: hitR, z2 });

    if (!shown) continue;
    const ringR =
      n.kind === 'group'
        ? r * 2.35
        : n.kind === 'system'
          ? r * 1.7
          : n.kind === 'software'
            ? r * 1.55
            : outer + 5;

    // Selection / hover / search rings + NEW pulse ----------------------
    if (isMatch) {
      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.lineDashOffset = -now * 0.012;
      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, ringR + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (isNew) {
      const pulse = ringR + 5 + Math.sin(now * 0.006 + (hashStr(n.id) % 10)) * 3;
      ctx.save();
      ctx.strokeStyle = '#fde68a';
      ctx.globalAlpha = alpha * 0.75;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(sx, sy, pulse, 0, Math.PI * 2);
      ctx.stroke();
      if (fx && spawnAge < 1400) {
        // Spawn burst rays
        const burst = Math.max(0, 1 - spawnAge / 1400);
        ctx.setLineDash([]);
        ctx.globalAlpha = alpha * burst * 0.85;
        ctx.lineWidth = 1.2;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + now * 0.002;
          const r0 = ringR + 4 + (1 - burst) * 10;
          const r1 = r0 + 7 * burst;
          ctx.beginPath();
          ctx.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0);
          ctx.lineTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    if (isHovered && !isSelected) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (isSelected) {
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.shadowBlur = 14;
      ctx.shadowColor = imp;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, ringR + Math.sin(now * 0.005) * 2.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Labels -----------------------------------------------------------
    if (showLabel) {
      const labelColor = n.kind === 'group' || n.kind === 'system' ? color : imp;
      const text = trim(n.label, n.kind === 'activity' ? 26 : 20);
      const labelY = sy + ringR + 11;
      const font =
        n.kind === 'software' && view.zoom >= 1.9 && n.sublabel
          ? `700 ${n.meta?.isSelf ? 11 : 10}px ${FONT}`
          : `600 10px ${FONT}`;
      ctx.save();
      ctx.font = font;
      const pillW = ctx.measureText(text).width + 10;
      ctx.restore();
      const pillH = 15;
      const px = clamp(sx - pillW / 2, 4, p.w - pillW - 4);
      const py = clamp(labelY - pillH / 2, 4, p.h - pillH - 4);
      const rect = { x0: px, y0: py, x1: px + pillW, y1: py + pillH };
      const overlaps = placedLabels.some(
        (r) => rect.x0 < r.x1 + 3 && rect.x1 > r.x0 - 3 && rect.y0 < r.y1 + 2 && rect.y1 > r.y0 - 2
      );
      if (!overlaps || isSelected || isHovered) {
        placedLabels.push(rect);
        drawPill(
          ctx,
          text,
          sx,
          labelY,
          n.kind === 'software' && view.zoom >= 1.9 && n.sublabel ? color : labelColor,
          Math.min(1, alpha + 0.15),
          font
        );
      }
    }
  }

  return hits;
}
