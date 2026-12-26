import type { GraphNode, SystemGraphPayload } from '@/lib/system-graph-types';
import {
  IMPACT_HEX,
  IMPACT_LABEL,
  clamp,
  computeNeighbors,
  makeProjector,
  type Hit,
  type IconEntry,
  type Pos,
  type Projected,
  type Sector,
  type ViewState,
} from './core';
import { drawLinks, drawOrbits } from './canvas-links';
import { drawNodes } from './canvas-nodes';

export interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
}

export interface RenderParams {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  now: number;
  view: ViewState;
  data: SystemGraphPayload;
  positions: Map<string, Pos>;
  sectors: Sector[];
  icons: Map<string, IconEntry>;
  hoverId: string | null;
  born: Map<string, number>;
  stars: Star[];
}

const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && cur) {
      lines.push(cur);
      cur = word;
      if (lines.length === maxLines) break;
    } else {
      cur = next;
    }
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  const last = lines[maxLines - 1];
  if (lines.length === maxLines && last && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = `${last.slice(0, Math.max(0, last.length - 1))}…`;
  }
  return lines;
}

/** Slow drifting nebula clouds + vignette behind the constellation. */
function drawNebula(ctx: CanvasRenderingContext2D, w: number, h: number, now: number): void {
  const base = Math.max(w, h);
  const blobs: Array<{ x: number; y: number; r: number; rgb: string; a: number }> = [
    { x: 0.22 + Math.sin(now * 0.00007) * 0.05, y: 0.24 + Math.cos(now * 0.00009) * 0.04, r: 0.62, rgb: '99,102,241', a: 0.2 },
    { x: 0.8 + Math.cos(now * 0.00006) * 0.04, y: 0.74 + Math.sin(now * 0.00008) * 0.05, r: 0.56, rgb: '6,182,212', a: 0.15 },
    { x: 0.56 + Math.sin(now * 0.00005) * 0.06, y: 0.4 + Math.cos(now * 0.00007) * 0.05, r: 0.46, rgb: '168,85,247', a: 0.13 },
    { x: 0.34 + Math.cos(now * 0.00008) * 0.04, y: 0.8 + Math.sin(now * 0.00006) * 0.04, r: 0.42, rgb: '244,114,182', a: 0.09 },
  ];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const b of blobs) {
    const cx = b.x * w;
    const cy = b.y * h;
    const rad = b.r * base;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, `rgba(${b.rgb},${b.a})`);
    g.addColorStop(0.5, `rgba(${b.rgb},${b.a * 0.32})`);
    g.addColorStop(1, `rgba(${b.rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  const vg = ctx.createRadialGradient(
    w / 2,
    h / 2,
    Math.min(w, h) * 0.24,
    w / 2,
    h / 2,
    Math.max(w, h) * 0.74
  );
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(2,5,12,0.62)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);
}

/** Rotating radar-style scan beam radiating from the host core. */
function drawRadarSweep(ctx: CanvasRenderingContext2D, w: number, h: number, now: number): void {
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.hypot(w, h) * 0.6;
  const span = 0.6;
  const ang = (now * 0.00019) % (Math.PI * 2);
  const pulse = 0.7 + 0.3 * Math.sin(now * 0.0013);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);

  const wedge = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  wedge.addColorStop(0, `rgba(129,140,248,${0.11 * pulse})`);
  wedge.addColorStop(0.55, 'rgba(99,102,241,0.05)');
  wedge.addColorStop(1, 'rgba(99,102,241,0)');
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, radius, -span, 0);
  ctx.closePath();
  ctx.fillStyle = wedge;
  ctx.fill();

  const beam = ctx.createLinearGradient(0, 0, radius, 0);
  beam.addColorStop(0, 'rgba(165,180,252,0)');
  beam.addColorStop(0.35, 'rgba(165,180,252,0.28)');
  beam.addColorStop(1, 'rgba(199,210,254,0)');
  ctx.strokeStyle = beam;
  ctx.lineWidth = 1.4;
  ctx.shadowBlur = 14;
  ctx.shadowColor = 'rgba(129,140,248,0.7)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(radius, 0);
  ctx.stroke();
  ctx.restore();
}

/** Expanding holomorphic ripples + rotating rings around the host core. */
function drawCoreAura(ctx: CanvasRenderingContext2D, q: Projected, coreR: number, now: number, fx: boolean): void {
  const breathe = 0.5 + 0.5 * Math.sin(now * 0.0016);
  ctx.save();
  ctx.translate(q.sx, q.sy);

  const halo = ctx.createRadialGradient(0, 0, coreR * 0.4, 0, 0, coreR * (5.2 + breathe * 0.6));
  halo.addColorStop(0, 'rgba(129,140,248,0.28)');
  halo.addColorStop(0.35, 'rgba(56,189,248,0.12)');
  halo.addColorStop(1, 'rgba(56,189,248,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, coreR * 6, 0, Math.PI * 2);
  ctx.fill();

  if (fx) {
    for (let k = 0; k < 3; k++) {
      const phase = ((now * 0.00033 + k / 3) % 1 + 1) % 1;
      const rr = coreR * (1.7 + phase * 3.1);
      ctx.strokeStyle = `rgba(129,140,248,${(1 - phase) * 0.34})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Counter-rotating outer rings
  ctx.save();
  ctx.rotate(now * 0.00016);
  ctx.setLineDash([10, 9]);
  ctx.strokeStyle = 'rgba(165,180,252,0.32)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, coreR * 2.25, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.rotate(-now * 0.00024);
  ctx.setLineDash([3, 10]);
  ctx.strokeStyle = 'rgba(56,189,248,0.34)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, coreR * 1.95, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawTooltip(
  ctx: CanvasRenderingContext2D,
  node: GraphNode,
  q: Projected,
  w: number,
  h: number
): void {
  const imp = IMPACT_HEX[node.impact];
  const boxW = 252;
  const pad = 10;

  ctx.save();
  ctx.font = `700 12px ${FONT}`;
  const title = node.label.length > 30 ? `${node.label.slice(0, 29)}…` : node.label;
  ctx.font = `500 10px ${FONT}`;
  const sub = wrapText(ctx, node.sublabel ?? '', boxW - pad * 2, 2);
  ctx.font = `500 10px ${FONT}`;
  const desc = wrapText(ctx, `${IMPACT_LABEL[node.impact]}: ${node.impactSummary ?? ''}`, boxW - pad * 2, 3);
  const boxH = pad + 16 + sub.length * 13 + desc.length * 13 + 16 + pad;

  let bx = q.sx + 20;
  if (bx + boxW > w - 8) bx = q.sx - boxW - 20;
  bx = clamp(bx, 8, Math.max(8, w - boxW - 8));
  const by = clamp(q.sy - boxH / 2, 8, Math.max(8, h - boxH - 8));

  ctx.shadowBlur = 24;
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.fillStyle = 'rgba(4,9,20,0.95)';
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 12);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = `${imp}88`;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = imp;
  ctx.beginPath();
  ctx.roundRect(bx, by + 10, 3, boxH - 20, 2);
  ctx.fill();

  let ty = by + pad + 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `700 12px ${FONT}`;
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(title, bx + pad + 4, ty);
  ty += 16;
  ctx.font = `500 10px ${FONT}`;
  ctx.fillStyle = '#94a3b8';
  for (const line of sub) {
    ctx.fillText(line, bx + pad + 4, ty);
    ty += 13;
  }
  ctx.fillStyle = imp;
  for (const line of desc) {
    ctx.fillText(line, bx + pad + 4, ty);
    ty += 13;
  }
  ctx.fillStyle = '#64748b';
  ctx.font = `500 9px ${FONT}`;
  ctx.fillText('Click node to isolate links · drag to orbit · scroll to zoom', bx + pad + 4, by + boxH - pad - 10);
  ctx.restore();
}

export function renderSystemGraphFrame(p: RenderParams): Hit[] {
  const { ctx, w, h, now, view, data, positions, sectors, icons, hoverId, born, stars } = p;
  const fx = view.fx;

  // Deep-space nebula backdrop --------------------------------------
  if (fx) drawNebula(ctx, w, h, now);

  // Starfield dust ------------------------------------------------
  ctx.save();
  if (fx) ctx.globalCompositeOperation = 'lighter';
  for (const s of stars) {
    const tw = 0.5 + 0.5 * Math.sin(now * 0.0011 + s.phase);
    const driftX = fx ? Math.sin(now * 0.00007 + s.phase * 3) * 4 : 0;
    const driftY = fx ? Math.cos(now * 0.00005 + s.phase * 2) * 3 : 0;
    ctx.globalAlpha = 0.08 + 0.16 * tw;
    ctx.fillStyle = s.phase > 3.2 ? '#a5b4fc' : '#e2e8f0';
    ctx.beginPath();
    ctx.arc(s.x * w + driftX, s.y * h + driftY, s.r, 0, Math.PI * 2);
    ctx.fill();
    if (fx && s.r > 1.2) {
      ctx.globalAlpha = 0.05 + 0.1 * tw;
      ctx.beginPath();
      ctx.arc(s.x * w + driftX, s.y * h + driftY, s.r * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  const { project, sizeMulBase } = makeProjector(w, h, view);

  const nodeById = new Map(data.nodes.map((n) => [n.id, n]));
  const selectedId = view.selectedId && nodeById.has(view.selectedId) ? view.selectedId : null;
  const hoveredId = hoverId && nodeById.has(hoverId) ? hoverId : null;
  const focusId = selectedId ?? hoveredId;
  const neighbors = computeNeighbors(data, focusId);

  const proj = new Map<string, Projected>();
  for (const n of data.nodes) {
    const pos = positions.get(n.id);
    if (!pos) continue;
    proj.set(n.id, project(pos));
  }

  if (fx) drawRadarSweep(ctx, w, h, now);

  // Host core aura behind orbits/links -------------------------------
  const sysNode = data.nodes.find((n) => n.kind === 'system');
  const sysProj = sysNode ? proj.get(sysNode.id) : undefined;
  if (sysProj) drawCoreAura(ctx, sysProj, 26 * sizeMulBase * sysProj.persp, now, fx);

  drawOrbits(ctx, project, view, sectors, Boolean(selectedId), now, fx);

  drawLinks({
    ctx,
    proj,
    data,
    view,
    now,
    fx,
    focusId,
    selectedActive: Boolean(selectedId),
    neighbors,
  });

  // Search matches ----------------------------------------------------
  let matchSet: Set<string> | null = null;
  const q = view.query.trim().toLowerCase();
  if (q) {
    matchSet = new Set<string>();
    for (const n of data.nodes) {
      const hay = `${n.label} ${n.sublabel ?? ''} ${n.category} ${n.appKey ?? ''} ${n.command ?? ''}`.toLowerCase();
      if (hay.includes(q)) matchSet.add(n.id);
    }
  }

  const hits = drawNodes({
    ctx,
    now,
    data,
    proj,
    view,
    icons,
    hoverId: hoveredId,
    selectedId,
    neighbors,
    matchSet,
    born,
    sizeBase: sizeMulBase,
    w,
    h,
    fx,
  });

  // Hover tooltips only for non-selected nodes — the inspector panel already covers
  // the selected node, and a duplicate tooltip would hide its links.
  if (hoveredId && hoveredId !== selectedId) {
    const hn = nodeById.get(hoveredId);
    const qp = proj.get(hoveredId);
    if (hn && qp) drawTooltip(ctx, hn, qp, w, h);
  }

  // Soft vignette frame on top of scene -----------------------------
  if (fx) {
    const edge = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.75);
    edge.addColorStop(0, 'rgba(0,0,0,0)');
    edge.addColorStop(1, 'rgba(2,5,12,0.35)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, w, h);
  }

  return hits;
}
