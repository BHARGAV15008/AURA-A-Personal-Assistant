'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Minus,
  Move,
  Orbit,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { GraphNode, GraphNodeKind, SystemGraphPayload } from '@/lib/system-graph-types';
import { IMPACT_HEX, type IconEntry } from './system-graph/core';
import DetailsPanel from './system-graph/DetailsPanel';
import {
  CAMERA_PRESETS,
  MAX_UNIVERSE_ZOOM,
  MIN_UNIVERSE_ZOOM,
  applyPreset,
  createCamera3D,
  drawUniverseBackdrop,
  fibonacciSpherePoint,
  generateStarfield,
  projectPoint3D,
  rotatePoint3D,
  stepCamera3D,
  type Camera3D,
  type CameraPresetId,
} from './system-graph/universe3d';

type LayerFilter = 'all' | GraphNodeKind;

interface ProjectedNode {
  node: GraphNode;
  layer: 0 | 1 | 2 | 3 | 4;
  x: number;
  y: number;
  z: number;
  scale: number;
  radius: number;
  spawnProgress: number;
}

interface VisibleGraph {
  nodes: GraphNode[];
  links: SystemGraphPayload['links'];
}

interface RenderConfig {
  autoRotate: boolean;
  showLabels: boolean;
  fx: boolean;
  query: string;
  layerFilter: LayerFilter;
  layers: { processes: boolean; activities: boolean; links: boolean };
  simulateStop: boolean;
  dragTool: 'rotate' | 'move';
}

const LAYER_BY_KIND: Record<GraphNodeKind, 0 | 1 | 2 | 3 | 4> = {
  system: 0,
  process: 1,
  software: 2,
  activity: 3,
  group: 4,
};

const LAYER_ACCENT: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: '#22d3ee',
  1: '#818cf8',
  2: '#38bdf8',
  3: '#34d399',
  4: '#a78bfa',
};

const LAYER_FILTERS: Array<[LayerFilter, string]> = [
  ['all', 'All'],
  ['group', 'Layers'],
  ['software', 'Apps'],
  ['process', 'Proc'],
  ['activity', 'Tasks'],
];

const LAYER_TOGGLES: Array<{ key: 'processes' | 'activities' | 'links'; label: string }> = [
  { key: 'processes', label: 'Running processes' },
  { key: 'activities', label: 'Activities' },
  { key: 'links', label: 'Flow links' },
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#818cf8';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function clampZoom(zoom: number): number {
  return Math.min(MAX_UNIVERSE_ZOOM, Math.max(MIN_UNIVERSE_ZOOM, Number(zoom.toFixed(2))));
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  sides: number,
  rotation = 0
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i += 1) {
    const a = rotation + (i / sides) * Math.PI * 2;
    const vx = x + Math.cos(a) * radius;
    const vy = y + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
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

function clipText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}


interface Rect2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface LabelCandidate {
  item: ProjectedNode;
  text: string;
  priority: number;
  accent: string;
  selected: boolean;
  hovered: boolean;
}

function collisionRadiusOf(item: ProjectedNode): number {
  const kind = item.node.kind;
  if (kind === 'system') return item.radius * 2.2;
  if (kind === 'software') return item.radius + 2.5;
  if (kind === 'process') return item.radius * 1.45 + 1.5;
  if (kind === 'group') return item.radius + 5;
  return item.radius * 1.2 + 1.5;
}

function rectsOverlap(a: Rect2D, b: Rect2D, gap = 2): boolean {
  return (
    a.x < b.x + b.w + gap &&
    a.x + a.w + gap > b.x &&
    a.y < b.y + b.h + gap &&
    a.y + a.h + gap > b.y
  );
}

/**
 * Screen-space de-overlap pass. Keeps the projected 3D arrangement but nudges
 * overlapping node discs apart (and holds a clean halo around the host core)
 * so dense live graphs stay readable at every zoom level.
 */
function relaxProjectedLayout(
  items: ProjectedNode[],
  cx: number,
  cy: number,
  coreKeepOut: number,
  w: number,
  h: number
): void {
  const padX = 18;
  const padTop = 64;
  const padBottom = 64;

  for (let iter = 0; iter < 10; iter += 1) {
    // Push everything out of the core breathing zone.
    for (const it of items) {
      if (it.node.kind === 'system') continue;
      const cr = collisionRadiusOf(it);
      const minD = coreKeepOut + cr;
      let dx = it.x - cx;
      let dy = it.y - cy;
      let d = Math.hypot(dx, dy);
      if (d < 0.001) {
        dx = Math.cos(it.z * 0.02 + iter);
        dy = Math.sin(it.z * 0.02 + iter);
        d = 1;
      }
      if (d < minD) {
        const push = (minD - d) * 0.55;
        it.x += (dx / d) * push;
        it.y += (dy / d) * push;
      }
    }

    // Pairwise separation (the host core stays pinned at the centre).
    for (let a = 0; a < items.length; a += 1) {
      const A = items[a];
      const aFixed = A.node.kind === 'system';
      const ra = collisionRadiusOf(A);
      for (let b = a + 1; b < items.length; b += 1) {
        const B = items[b];
        if (aFixed && B.node.kind === 'system') continue;
        const bFixed = B.node.kind === 'system';
        const rb = collisionRadiusOf(B);
        const minD = ra + rb + 2;
        let dx = B.x - A.x;
        let dy = B.y - A.y;
        let d = Math.hypot(dx, dy);
        if (d >= minD) continue;
        if (d < 0.001) {
          const ang = (a + 1) * 1.618 + b * 2.399;
          dx = Math.cos(ang);
          dy = Math.sin(ang);
          d = 1;
        }
        const overlap = (minD - d) * 0.34;
        const ux = dx / d;
        const uy = dy / d;
        if (aFixed) {
          B.x += ux * overlap * 2;
          B.y += uy * overlap * 2;
        } else if (bFixed) {
          A.x -= ux * overlap * 2;
          A.y -= uy * overlap * 2;
        } else {
          A.x -= ux * overlap;
          A.y -= uy * overlap;
          B.x += ux * overlap;
          B.y += uy * overlap;
        }
      }
    }

    // Keep nodes inside the safe viewport (clear of HUD bars).
    for (const it of items) {
      if (it.node.kind === 'system') continue;
      const cr = collisionRadiusOf(it);
      it.x = Math.min(w - padX - cr * 0.2, Math.max(padX + cr * 0.2, it.x));
      it.y = Math.min(h - padBottom - cr * 0.2, Math.max(padTop + cr * 0.2, it.y));
    }
  }
}

/**
 * Refined Big Bang host core: soft accretion aura, tilted orbiting rings with
 * travelling beads, low-alpha starburst rays, lens flare and a glassy
 * event-horizon sphere instead of a flat neon blob.
 */
function drawHostCore(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  R: number,
  timeSec: number,
  alpha: number,
  selected: boolean,
  hovered: boolean,
  fx: boolean
): void {
  ctx.save();
  ctx.globalAlpha = alpha;

  // 1. Ambient accretion aura
  const aura = ctx.createRadialGradient(x, y, R * 0.3, x, y, R * 4.2);
  aura.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
  aura.addColorStop(0.28, 'rgba(56, 189, 248, 0.1)');
  aura.addColorStop(0.55, 'rgba(99, 102, 241, 0.055)');
  aura.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(x, y, R * 4.2, 0, Math.PI * 2);
  ctx.fill();

  if (fx) {
    // 2. Gravity wave pulses
    for (let k = 0; k < 2; k += 1) {
      const t = (timeSec * 0.34 + k * 0.5) % 1;
      const rr = R * (1.25 + t * 2.6);
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(125, 211, 252, ${(1 - t) * 0.2})`;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    // 3. Tilted accretion orbits: faint ellipse + bright travelling arc + bead
    const orbits: Array<{
      rx: number;
      ry: number;
      rot: number;
      speed: number;
      phase: number;
      color: string;
    }> = [
      { rx: R * 1.85, ry: R * 0.62, rot: -0.42, speed: 0.55, phase: 0.2, color: '#7dd3fc' },
      { rx: R * 2.55, ry: R * 0.82, rot: 0.34, speed: -0.38, phase: 2.1, color: '#a5b4fc' },
      { rx: R * 3.15, ry: R * 1.0, rot: 0.12, speed: 0.24, phase: 4.2, color: '#67e8f9' },
    ];
    for (const o of orbits) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(o.rot);

      ctx.strokeStyle = hexToRgba(o.color, 0.16);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, o.rx, o.ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      const head = ((timeSec * o.speed + o.phase) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const span = 0.95;
      ctx.beginPath();
      ctx.ellipse(0, 0, o.rx, o.ry, 0, head - span, head);
      ctx.strokeStyle = hexToRgba(o.color, 0.78);
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.stroke();

      const hx = Math.cos(head) * o.rx;
      const hy = Math.sin(head) * o.ry;
      ctx.beginPath();
      ctx.arc(hx, hy, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = '#f0f9ff';
      ctx.shadowColor = o.color;
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    // 4. Thin starburst rays fading outward
    const rayCount = 8;
    for (let i = 0; i < rayCount; i += 1) {
      const ang = (i / rayCount) * Math.PI * 2 + timeSec * 0.12;
      const len = R * (i % 2 === 0 ? 2.7 : 1.9) + Math.sin(timeSec * 1.6 + i) * R * 0.12;
      const grad = ctx.createLinearGradient(
        x + Math.cos(ang) * R,
        y + Math.sin(ang) * R,
        x + Math.cos(ang) * len,
        y + Math.sin(ang) * len
      );
      grad.addColorStop(0, 'rgba(125, 211, 252, 0.42)');
      grad.addColorStop(1, 'rgba(125, 211, 252, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(ang) * R * 0.9, y + Math.sin(ang) * R * 0.9);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    // 5. Lens-flare streak
    const flare = ctx.createLinearGradient(x - R * 3.6, y, x + R * 3.6, y);
    flare.addColorStop(0, 'rgba(186, 230, 253, 0)');
    flare.addColorStop(0.42, 'rgba(186, 230, 253, 0.16)');
    flare.addColorStop(0.5, 'rgba(255, 255, 255, 0.65)');
    flare.addColorStop(0.58, 'rgba(186, 230, 253, 0.16)');
    flare.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.strokeStyle = flare;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x - R * 3.6, y);
    ctx.lineTo(x + R * 3.6, y);
    ctx.stroke();
  }

  // 6. Event-horizon sphere: white-hot pinpoint -> cyan -> indigo -> deep space
  const sphere = ctx.createRadialGradient(x - R * 0.34, y - R * 0.36, R * 0.05, x, y, R);
  sphere.addColorStop(0, '#ffffff');
  sphere.addColorStop(0.14, '#e0f2fe');
  sphere.addColorStop(0.3, '#38bdf8');
  sphere.addColorStop(0.52, '#4f46e5');
  sphere.addColorStop(0.78, '#1e1b4b');
  sphere.addColorStop(0.93, '#070b1c');
  sphere.addColorStop(1, '#020617');
  ctx.beginPath();
  ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.fillStyle = sphere;
  ctx.fill();

  // 7. Rim + crescent highlight
  ctx.beginPath();
  ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.6)';
  ctx.lineWidth = 1.35;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, R - 2.2, Math.PI * 0.92, Math.PI * 1.58);
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.7)';
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.stroke();

  // 8. Selection / hover ring
  if (selected || hovered) {
    ctx.beginPath();
    ctx.arc(x, y, R + 9, 0, Math.PI * 2);
    ctx.strokeStyle = selected ? '#ffffff' : 'rgba(125, 211, 252, 0.8)';
    ctx.lineWidth = selected ? 1.9 : 1.3;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  ctx.restore();
}

/** Host core name badge + telemetry sub-line; returns its bounding rect for label culling. */
function drawCorePill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  sublabel: string | undefined,
  selected: boolean
): Rect2D {
  ctx.save();
  ctx.font = '600 10.5px ui-sans-serif, system-ui, sans-serif';
  const text = clipText(ctx, label, 180);
  const tw = ctx.measureText(text).width;
  const pw = tw + 27;
  const ph = 20;
  const px = x - pw / 2;
  const py = y;
  drawRoundedRect(ctx, px, py, pw, ph, 10);
  ctx.fillStyle = 'rgba(3, 8, 20, 0.86)';
  ctx.fill();
  ctx.strokeStyle = selected ? 'rgba(255, 255, 255, 0.7)' : 'rgba(125, 211, 252, 0.36)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px + 11, py + ph / 2, 2.3, 0, Math.PI * 2);
  ctx.fillStyle = '#67e8f9';
  ctx.fill();
  ctx.fillStyle = '#e0f2fe';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, px + 18, py + ph / 2 + 0.5);

  let rect: Rect2D = { x: px, y: py, w: pw, h: ph };
  if (sublabel) {
    ctx.font = '500 9px ui-sans-serif, system-ui, sans-serif';
    const st = clipText(ctx, sublabel, 180);
    const sw = ctx.measureText(st).width;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
    ctx.textAlign = 'center';
    ctx.fillText(st, x, py + ph + 11);
    rect = {
      x: Math.min(px, x - sw / 2),
      y: py,
      w: Math.max(pw, sw),
      h: ph + 16,
    };
  }
  ctx.restore();
  return rect;
}

/** Collision-aware label pills: selected/hovered labels always draw, others skip if they collide. */
function drawNodeLabel(
  ctx: CanvasRenderingContext2D,
  cand: LabelCandidate,
  placed: Rect2D[]
): void {
  const { item, selected } = cand;
  const kind = item.node.kind;
  const gap = kind === 'process' ? item.radius * 1.45 + 3 : item.radius + 4;
  ctx.save();
  ctx.font = selected
    ? '600 11px ui-sans-serif, system-ui, sans-serif'
    : '500 9.5px ui-sans-serif, system-ui, sans-serif';
  const text = clipText(ctx, cand.text, 150);
  const tw = ctx.measureText(text).width;
  const pw = tw + 22;
  const ph = 16;
  const rx = Math.max(4, Math.min(ctx.canvas.clientWidth - pw - 4, item.x - pw / 2));
  const ry = Math.max(4, Math.min(ctx.canvas.clientHeight - ph - 4, item.y + gap));
  const rect: Rect2D = { x: rx, y: ry, w: pw, h: ph };
  if (!selected && !cand.hovered) {
    for (const other of placed) {
      if (rectsOverlap(rect, other)) {
        ctx.restore();
        return;
      }
    }
  }
  placed.push(rect);
  drawRoundedRect(ctx, rx, ry, pw, ph, 6);
  ctx.fillStyle = selected ? 'rgba(8, 18, 38, 0.96)' : 'rgba(3, 8, 20, 0.76)';
  ctx.fill();
  if (selected) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(rx + 8, ry + ph / 2, 2, 0, Math.PI * 2);
  ctx.fillStyle = cand.accent;
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = selected ? '#ffffff' : '#dbe7fb';
  ctx.fillText(text, rx + 14, ry + ph / 2 + 0.5);
  ctx.restore();
}

function filterVisibleGraph(
  payload: SystemGraphPayload | null,
  layerFilter: LayerFilter,
  layers: { processes: boolean; activities: boolean; links: boolean }
): VisibleGraph {
  if (!payload) return { nodes: [], links: [] };
  const nodes = payload.nodes.filter((n) => {
    if (n.kind === 'process' && !layers.processes) return false;
    if (n.kind === 'activity' && !layers.activities) return false;
    if (n.kind === 'system') return true;
    return layerFilter === 'all' || n.kind === layerFilter;
  });
  const allowed = new Set(nodes.map((n) => n.id));
  const links = layers.links
    ? payload.links.filter((l) => allowed.has(l.source) && allowed.has(l.target))
    : [];
  return { nodes, links };
}

export default function SystemGraph3D() {
  const [payload, setPayload] = useState<SystemGraphPayload | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [live, setLive] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [fx, setFx] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [layers, setLayers] = useState({ processes: true, activities: true, links: true });
  const [query, setQuery] = useState('');
  const [lastAdded, setLastAdded] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [dragTool, setDragTool] = useState<'rotate' | 'move'>('rotate');
  const [activePreset, setActivePreset] = useState<CameraPresetId | null>('universe');
  const [layerFilter, setLayerFilter] = useState<LayerFilter>('all');
  const [simulateStop, setSimulateStop] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const payloadRef = useRef<SystemGraphPayload | null>(null);
  const visibleRef = useRef<VisibleGraph>({ nodes: [], links: [] });
  const selectedRef = useRef<string | null>(null);
  const hoverRef = useRef<string | null>(null);
  const iconsRef = useRef<Map<string, IconEntry>>(new Map());
  const bornRef = useRef<Map<string, number>>(new Map());
  const seenRef = useRef<Set<string>>(new Set());
  const newTimerRef = useRef<number | null>(null);
  const cameraRef = useRef<Camera3D>(createCamera3D(1));
  const starsRef = useRef(generateStarfield(360, '#38bdf8'));
  const projectedRef = useRef<ProjectedNode[]>([]);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    mode: 'rotate' | 'move';
    lastX: number;
    lastY: number;
    pointerId: number | null;
  }>({
    active: false,
    moved: false,
    mode: 'rotate',
    lastX: 0,
    lastY: 0,
    pointerId: null,
  });
  const configRef = useRef<RenderConfig>({
    autoRotate: true,
    showLabels: true,
    fx: true,
    query: '',
    layerFilter: 'all',
    layers: { processes: true, activities: true, links: true },
    simulateStop: false,
    dragTool: 'rotate',
  });

  const selectNode = useCallback((id: string | null) => {
    selectedRef.current = id;
    setSelectedId(id);
  }, []);

  const preloadIcons = useCallback((nodes: GraphNode[]) => {
    const map = iconsRef.current;
    for (const n of nodes) {
      if (!n.iconUrl || map.has(n.iconUrl)) continue;
      const img = new Image();
      const entry: IconEntry = { img, loaded: false, failed: false };
      img.onload = () => {
        entry.loaded = true;
      };
      img.onerror = () => {
        entry.failed = true;
      };
      img.decoding = 'async';
      img.src = n.iconUrl;
      map.set(n.iconUrl, entry);
    }
  }, []);

  const fetchGraph = useCallback(async () => {
    try {
      const res = await fetch('/api/system/graph', { cache: 'no-store' });
      if (!res.ok) throw new Error(`Graph scan failed (HTTP ${res.status})`);
      const data = (await res.json()) as SystemGraphPayload;
      const now = performance.now();
      if (seenRef.current.size === 0) {
        for (const n of data.nodes) {
          seenRef.current.add(n.id);
          bornRef.current.set(n.id, now - 20000);
        }
      } else {
        const added: string[] = [];
        for (const n of data.nodes) {
          if (!seenRef.current.has(n.id)) {
            seenRef.current.add(n.id);
            bornRef.current.set(n.id, now);
            added.push(n.id);
          }
        }
        if (added.length) {
          setLastAdded(added);
          if (newTimerRef.current) window.clearTimeout(newTimerRef.current);
          newTimerRef.current = window.setTimeout(() => setLastAdded([]), 10000);
        }
      }
      payloadRef.current = data;
      setPayload(data);
      preloadIcons(data.nodes);
      setError(null);
      if (selectedRef.current && !data.nodes.some((n) => n.id === selectedRef.current)) {
        selectNode(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan system graph');
    } finally {
      setLoading(false);
    }
  }, [preloadIcons, selectNode]);

  useEffect(() => {
    void fetchGraph();
    const timer = window.setInterval(() => {
      if (live) void fetchGraph();
    }, 6500);
    return () => window.clearInterval(timer);
  }, [fetchGraph, live]);

  useEffect(
    () => () => {
      if (newTimerRef.current) window.clearTimeout(newTimerRef.current);
    },
    []
  );

  const visibleGraph = useMemo(
    () => filterVisibleGraph(payload, layerFilter, layers),
    [payload, layerFilter, layers]
  );

  useEffect(() => {
    visibleRef.current = visibleGraph;
  }, [visibleGraph]);

  useEffect(() => {
    configRef.current = {
      autoRotate,
      showLabels,
      fx,
      query,
      layerFilter,
      layers,
      simulateStop,
      dragTool,
    };
  }, [autoRotate, showLabels, fx, query, layerFilter, layers, simulateStop, dragTool]);

  useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    setSimulateStop(false);
  }, [selectedId]);

  useEffect(() => {
    if (!expanded) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [expanded]);

  const changeZoom = useCallback((factor: number) => {
    setZoom((prev) => {
      const next = clampZoom(prev * factor);
      cameraRef.current.zoom = next;
      cameraRef.current.targetZoom = null;
      return next;
    });
  }, []);

  const selectPreset = useCallback((preset: CameraPresetId) => {
    const baseZoom = 1.0;
    applyPreset(cameraRef.current, preset, baseZoom);
    if (preset === 'universe') {
      cameraRef.current.zoom = baseZoom;
      setZoom(baseZoom);
    }
    setActivePreset(preset);
  }, []);

  const resetView = useCallback(() => {
    selectPreset('universe');
    selectNode(null);
    setSimulateStop(false);
    setAutoRotate(true);
    setActivePreset('universe');
  }, [selectNode, selectPreset]);

  const hitTest = useCallback((clientX: number, clientY: number): GraphNode | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const list = projectedRef.current;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      if (Math.hypot(x - p.x, y - p.y) <= Math.max(16, p.radius + 6)) {
        return p.node;
      }
    }
    return null;
  }, []);

  // Canvas render / interaction loop -------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const tw = Math.max(1, Math.round(w * dpr));
      const th = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== tw || canvas.height !== th) {
        canvas.width = tw;
        canvas.height = th;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      const cfg = configRef.current;
      const useMove = e.button === 2 || e.shiftKey || cfg.dragTool === 'move';
      dragRef.current = {
        active: true,
        moved: false,
        mode: useMove ? 'move' : 'rotate',
        lastX: e.clientX,
        lastY: e.clientY,
        pointerId: e.pointerId,
      };
      hoverRef.current = null;
      canvas.style.cursor = 'grabbing';
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore unsupported capture
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (drag.active) {
        const dx = e.clientX - drag.lastX;
        const dy = e.clientY - drag.lastY;
        if (Math.hypot(dx, dy) > 3) drag.moved = true;
        drag.lastX = e.clientX;
        drag.lastY = e.clientY;
        const cam = cameraRef.current;
        if (drag.mode === 'move') {
          cam.targetPanX = null;
          cam.targetPanY = null;
          cam.panX += dx;
          cam.panY += dy;
        } else {
          cam.targetYaw = null;
          cam.targetPitch = null;
          cam.yaw += dx * 0.0085;
          cam.pitch += dy * 0.0085;
          setActivePreset(null);
        }
        return;
      }
      const hit = hitTest(e.clientX, e.clientY);
      hoverRef.current = hit ? hit.id : null;
      canvas.style.cursor = hit
        ? 'pointer'
        : configRef.current.dragTool === 'move'
          ? 'move'
          : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag.active) return;
      const wasMoved = drag.moved;
      const pointerId = drag.pointerId;
      drag.active = false;
      drag.pointerId = null;
      if (pointerId !== null) {
        try {
          canvas.releasePointerCapture(pointerId);
        } catch {
          // ignore
        }
      }
      canvas.style.cursor = configRef.current.dragTool === 'move' ? 'move' : 'grab';
      if (!wasMoved) {
        const hit = hitTest(e.clientX, e.clientY);
        const next = hit ? (selectedRef.current === hit.id ? null : hit.id) : null;
        selectedRef.current = next;
        setSelectedId(next);
      }
    };

    const onPointerCancel = () => {
      dragRef.current.active = false;
      dragRef.current.pointerId = null;
    };

    const onPointerLeave = () => {
      if (!dragRef.current.active) {
        hoverRef.current = null;
        canvas.style.cursor = configRef.current.dragTool === 'move' ? 'move' : 'grab';
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 1.12 : 0.89;
      setZoom((prev) => {
        const next = clampZoom(prev * delta);
        cameraRef.current.zoom = next;
        cameraRef.current.targetZoom = null;
        return next;
      });
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const frame = (nowMs: number) => {
      raf = window.requestAnimationFrame(frame);
      const dt = Math.min(60, nowMs - last);
      last = nowMs;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;
      resize();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const fullPayload = payloadRef.current;
      const data = visibleRef.current;
      if (!fullPayload) {
        ctx.fillStyle = 'rgba(148,163,184,0.65)';
        ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Scanning running system processes…', w / 2, h / 2);
        return;
      }

      const cfg = configRef.current;
      const cam = cameraRef.current;
      stepCamera3D(cam);

      if (
        cfg.autoRotate &&
        !dragRef.current.active &&
        !selectedRef.current &&
        cam.targetYaw === null
      ) {
        cam.yaw += dt * 0.00012;
      }

      const cx = w * 0.5 + cam.panX;
      const cy = h * 0.5 + cam.panY;
      const baseScale = (Math.min(w, h) / 720) * cam.zoom;
      const timeSec = nowMs * 0.001;
      const accent = '#38bdf8';
      const dimFactor = selectedRef.current ? 0.35 : 1;

      // Deep-space void + Big Bang nebula/starfield/orbital cages.
      const voidGrad = ctx.createRadialGradient(
        cx,
        cy,
        10,
        cx,
        cy,
        Math.max(w, h) * 0.78
      );
      voidGrad.addColorStop(0, 'rgba(8, 22, 46, 0.95)');
      voidGrad.addColorStop(0.55, 'rgba(5, 9, 20, 0.98)');
      voidGrad.addColorStop(1, 'rgba(2, 4, 10, 1)');
      ctx.fillStyle = voidGrad;
      ctx.fillRect(0, 0, w, h);

      drawUniverseBackdrop(
        ctx,
        starsRef.current,
        cam,
        w,
        h,
        timeSec,
        accent,
        dimFactor,
        cfg.fx,
        true,
        undefined,
        undefined
      );

      // -----------------------------------------------------------------
      // 3D Big Bang layout:
      //   layer 0 core (system) -> layer 4 category halos (groups)
      //   -> layer 2 software worlds (outer Fibonacci shell)
      //   -> layer 1 process satellites orbiting their parent software
      //   -> layer 3 activity/task comets (outermost shell)
      // -----------------------------------------------------------------
      const byKind: Record<GraphNodeKind, GraphNode[]> = {
        system: [],
        group: [],
        software: [],
        process: [],
        activity: [],
      };
      for (const n of data.nodes) byKind[n.kind].push(n);

      const worldCoords = new Map<string, { lx: number; ly: number; lz: number }>();

      byKind.system.forEach((node, idx) => {
        worldCoords.set(node.id, { lx: idx === 0 ? 0 : (idx - 0.5) * 42, ly: 0, lz: 0 });
      });

      const groupList = [...byKind.group].sort((a, b) => a.label.localeCompare(b.label));
      groupList.forEach((node, idx) => {
        const pt = fibonacciSpherePoint(idx, groupList.length, 154, timeSec * 0.025 + 0.6);
        worldCoords.set(node.id, { lx: pt.x, ly: pt.y * 0.66, lz: pt.z });
      });

      const swList = [...byKind.software].sort(
        (a, b) =>
          (b.instances || 1) - (a.instances || 1) ||
          (b.cpuPct || 0) - (a.cpuPct || 0) ||
          a.label.localeCompare(b.label)
      );
      swList.forEach((node, idx) => {
        const pt = fibonacciSpherePoint(idx, swList.length, 300, -timeSec * 0.045 + 1.8);
        worldCoords.set(node.id, { lx: pt.x, ly: pt.y * 0.72, lz: pt.z });
      });

      const procsByParent = new Map<string, GraphNode[]>();
      for (const proc of byKind.process) {
        const pidKey = proc.parentId && worldCoords.has(proc.parentId) ? proc.parentId : '__orphan__';
        const bucket = procsByParent.get(pidKey) ?? [];
        bucket.push(proc);
        procsByParent.set(pidKey, bucket);
      }
      procsByParent.forEach((satellites, pidKey) => {
        const parentPos = worldCoords.get(pidKey);
        satellites.forEach((node, idx) => {
          if (parentPos) {
            const satRing = 34 + Math.min(30, Math.sqrt(satellites.length) * 7);
            const ang = (idx / Math.max(1, satellites.length)) * Math.PI * 2 + timeSec * 0.28 + idx * 0.3;
            const tilt = ((idx % 3) - 1) * 14;
            worldCoords.set(node.id, {
              lx: parentPos.lx + Math.cos(ang) * satRing,
              ly: parentPos.ly + tilt + Math.sin(ang * 2) * 8,
              lz: parentPos.lz + Math.sin(ang) * satRing,
            });
          } else {
            const pt = fibonacciSpherePoint(idx, satellites.length, 185, timeSec * 0.08);
            worldCoords.set(node.id, { lx: pt.x, ly: pt.y * 0.75, lz: pt.z });
          }
        });
      });

      const taskList = byKind.activity;
      taskList.forEach((node, idx) => {
        const pt = fibonacciSpherePoint(idx, taskList.length, 425, timeSec * 0.065 + 2.7);
        worldCoords.set(node.id, { lx: pt.x, ly: pt.y * 0.72, lz: pt.z });
      });

      const projectedMap = new Map<string, ProjectedNode>();
      const projectedList: ProjectedNode[] = [];

      for (const node of data.nodes) {
        const wc = worldCoords.get(node.id) ?? { lx: 0, ly: 0, lz: 0 };
        const rot = rotatePoint3D(wc.lx, wc.ly, wc.lz, cam.yaw, cam.pitch);
        const p = projectPoint3D(rot.x, rot.y, rot.z, cx, cy, baseScale, 900);
        if (!p.visible) continue;

        const layer = LAYER_BY_KIND[node.kind];
        const instBoost = node.kind === 'software' ? Math.min(6.5, Math.sqrt(node.instances || 1) * 1.5) : 0;
        const cpuBoost = node.kind === 'process' ? Math.min(3.5, (node.cpuPct || 0) * 0.05) : 0;
        const baseR =
          node.kind === 'system'
            ? 36
            : node.kind === 'software'
              ? 10.5 + instBoost
              : node.kind === 'process'
                ? 5.2 + cpuBoost
                : node.kind === 'group'
                  ? 8
                  : 7.2;
        const radius = Math.max(4.5, Math.min(48, baseR * p.scale));
        const bornAt = bornRef.current.get(node.id) ?? 0;
        const spawnProgress = bornAt > 0 ? Math.min(1, (nowMs - bornAt) / 1600) : 1;

        const proj: ProjectedNode = {
          node,
          layer,
          x: p.x,
          y: p.y,
          z: p.z,
          scale: p.scale,
          radius,
          spawnProgress,
        };
        projectedMap.set(node.id, proj);
        projectedList.push(proj);
      }

      const coreItem = projectedList.find((it) => it.node.kind === 'system') ?? null;
      const coreKeepOut = coreItem ? Math.max(58, coreItem.radius * 2.15) : 64;
      relaxProjectedLayout(projectedList, cx, cy, coreKeepOut, w, h);

      const curSelected = selectedRef.current;
      const curHovered = hoverRef.current;
      const activeSet = new Set<string>();
      const activeEdgeKeys = new Set<string>();
      if (curSelected && projectedMap.has(curSelected)) {
        activeSet.add(curSelected);
        for (const l of data.links) {
          if (l.source === curSelected || l.target === curSelected) {
            activeSet.add(l.source);
            activeSet.add(l.target);
            activeEdgeKeys.add(`${l.source}->${l.target}`);
          }
        }
      }

      // Curved impact-colored filaments with traveling plasma packets.
      for (let i = 0; i < data.links.length; i += 1) {
        const link = data.links[i];
        const s = projectedMap.get(link.source);
        const t = projectedMap.get(link.target);
        if (!s || !t) continue;
        const key = `${link.source}->${link.target}`;
        const isConnected = !curSelected || activeEdgeKeys.has(key);
        const linkColor = IMPACT_HEX[link.impact] || accent;
        const depthAlpha = Math.max(0.45, Math.min(1, 1 - (s.z + t.z) / 1600));

        const midX = (s.x + t.x) * 0.5;
        const midY = (s.y + t.y) * 0.5;
        const dx = t.x - s.x;
        const dy = t.y - s.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const bend = (i % 2 === 0 ? 1 : -1) * Math.min(26, dist * 0.11);
        const ctrlX = midX - (dy / dist) * bend;
        const ctrlY = midY + (dx / dist) * bend;

        ctx.save();
        if (curSelected) {
          ctx.globalAlpha = isConnected ? 0.96 : 0.07;
        } else {
          ctx.globalAlpha =
            (link.impact === 'critical' ? 0.56 : link.impact === 'warn' ? 0.42 : 0.28) * depthAlpha;
        }
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.quadraticCurveTo(ctrlX, ctrlY, t.x, t.y);
        ctx.strokeStyle = linkColor;

        const simFlash =
          cfg.simulateStop && isConnected && (link.impact === 'critical' || link.impact === 'warn');
        if (simFlash) {
          ctx.lineWidth = 2.8 + Math.sin(timeSec * 8);
          ctx.shadowColor = linkColor;
          ctx.shadowBlur = 12;
        } else {
          ctx.lineWidth = isConnected && curSelected ? 2 : link.impact === 'critical' ? 1.25 : 0.95;
        }
        ctx.stroke();

        if (isConnected) {
          const pt = (timeSec * (link.impact === 'critical' ? 0.58 : 0.36) + i * 0.19) % 1;
          const omt = 1 - pt;
          const px = omt * omt * s.x + 2 * omt * pt * ctrlX + pt * pt * t.x;
          const py = omt * omt * s.y + 2 * omt * pt * ctrlY + pt * pt * t.y;
          ctx.beginPath();
          ctx.arc(px, py, isConnected && curSelected ? 2.8 : 1.6, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.fill();
        }
        ctx.restore();
      }

      // Painter's sort: farthest Z first, nearest Z last.
      projectedList.sort((a, b) => b.z - a.z);
      projectedRef.current = projectedList;

      const isPeakZoom = cam.zoom >= 1.65;
      const searchQ = cfg.query.trim().toLowerCase();
      const cards: ProjectedNode[] = [];
      const labelCandidates: LabelCandidate[] = [];

      for (const item of projectedList) {
        // The host core is rendered separately after all nodes.
        if (item.node.kind === 'system') continue;
        const { node, layer, x, y, z, radius, spawnProgress } = item;
        const isSelected = curSelected === node.id;
        const isHovered = curHovered === node.id;
        const isRelated = !curSelected || activeSet.has(node.id);
        const isMatch =
          !searchQ ||
          node.label.toLowerCase().includes(searchQ) ||
          (node.sublabel ?? '').toLowerCase().includes(searchQ) ||
          node.category.toLowerCase().includes(searchQ) ||
          String(node.pid ?? '').includes(searchQ) ||
          (node.appKey ?? '').toLowerCase().includes(searchQ);
        const nodeAccent = node.color || LAYER_ACCENT[layer];
        const impactCol = IMPACT_HEX[node.impact] || nodeAccent;
        const depthFade = Math.max(0.55, Math.min(1, 1 - z / 1100));

        ctx.save();
        let nodeAlpha = curSelected ? (isRelated ? 1 : 0.12) : depthFade;
        if (searchQ && !isMatch && !isSelected) nodeAlpha *= 0.2;
        ctx.globalAlpha = nodeAlpha;

        // Big Bang supernova wave when a new node spawns.
        if (spawnProgress < 1) {
          ctx.beginPath();
          ctx.arc(x, y, radius * (1 + spawnProgress * 3.2), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(56, 189, 248, ${1 - spawnProgress})`;
          ctx.lineWidth = 2.1;
          ctx.stroke();
        }

        if (
          cfg.simulateStop &&
          curSelected &&
          isRelated &&
          node.id !== curSelected &&
          node.impact !== 'safe'
        ) {
          ctx.beginPath();
          ctx.arc(x, y, radius + 7 + Math.sin(timeSec * 8) * 2.5, 0, Math.PI * 2);
          ctx.strokeStyle = impactCol;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }

        if (isSelected || isHovered) {
          ctx.beginPath();
          ctx.arc(x, y, radius + 5.5, 0, Math.PI * 2);
          ctx.strokeStyle = isSelected ? '#ffffff' : impactCol;
          ctx.lineWidth = isSelected ? 2.2 : 1.4;
          ctx.shadowColor = impactCol;
          ctx.shadowBlur = 14;
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        if (node.kind === 'group') {
          // Category layer halo: orbiting dashed ring + glass hexagon + accent nucleus.
          ctx.save();
          ctx.setLineDash([2, 4]);
          ctx.strokeStyle = hexToRgba(nodeAccent, 0.4);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, radius + 6, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          drawPolygon(ctx, x, y, radius, 6, timeSec * 0.12);
          ctx.fillStyle = hexToRgba(nodeAccent, 0.14);
          ctx.fill();
          ctx.strokeStyle = hexToRgba(nodeAccent, 0.85);
          ctx.lineWidth = 1.25;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(x, y, Math.max(1.8, radius * 0.26), 0, Math.PI * 2);
          ctx.fillStyle = nodeAccent;
          ctx.fill();
        } else if (node.kind === 'software') {
          // Glass planet: real icon in a circular porthole, thin accent rim, compact badges.
          const halo = ctx.createRadialGradient(x, y, radius * 0.45, x, y, radius * 2.1);
          halo.addColorStop(0, hexToRgba(nodeAccent, 0.2));
          halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(x, y, radius * 2.1, 0, Math.PI * 2);
          ctx.fill();

          const bodyGrad = ctx.createRadialGradient(
            x - radius * 0.35,
            y - radius * 0.38,
            radius * 0.1,
            x,
            y,
            radius
          );
          bodyGrad.addColorStop(0, 'rgba(30, 48, 82, 0.98)');
          bodyGrad.addColorStop(0.65, 'rgba(10, 17, 34, 0.98)');
          bodyGrad.addColorStop(1, 'rgba(4, 8, 18, 0.98)');
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fillStyle = bodyGrad;
          if (isSelected || isHovered) {
            ctx.shadowColor = nodeAccent;
            ctx.shadowBlur = isSelected ? 18 : 10;
          }
          ctx.fill();
          ctx.shadowBlur = 0;

          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.strokeStyle = isSelected
            ? '#ffffff'
            : hexToRgba(nodeAccent, isHovered ? 0.95 : 0.5);
          ctx.lineWidth = isSelected ? 2 : 1.15;
          ctx.stroke();

          const iconEntry = node.iconUrl ? iconsRef.current.get(node.iconUrl) : undefined;
          const iconR = radius * 0.72;
          if (iconEntry && iconEntry.loaded && iconEntry.img.complete && iconEntry.img.naturalWidth > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(x, y, iconR, 0, Math.PI * 2);
            ctx.clip();
            ctx.drawImage(iconEntry.img, x - iconR, y - iconR, iconR * 2, iconR * 2);
            ctx.restore();
          } else {
            ctx.beginPath();
            ctx.arc(x, y, iconR, 0, Math.PI * 2);
            ctx.strokeStyle = hexToRgba(nodeAccent, 0.35);
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(x, y, Math.max(1.6, radius * 0.16), 0, Math.PI * 2);
            ctx.fillStyle = hexToRgba(nodeAccent, 0.85);
            ctx.fill();
          }

          // Porthole inner ring
          ctx.beginPath();
          ctx.arc(x, y, iconR, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
          ctx.lineWidth = 0.8;
          ctx.stroke();

          // Impact dot bottom-right with dark cut-out rim
          const dotR = Math.max(2.2, radius * 0.16);
          ctx.beginPath();
          ctx.arc(x + radius * 0.72, y + radius * 0.72, dotR + 1.2, 0, Math.PI * 2);
          ctx.fillStyle = '#050914';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(x + radius * 0.72, y + radius * 0.72, dotR, 0, Math.PI * 2);
          ctx.fillStyle = impactCol;
          ctx.fill();

          // ×N instance pill top-right (only when clustered)
          if ((node.instances || 1) > 1) {
            const badge = `×${node.instances}`;
            ctx.font = '700 8.5px ui-sans-serif, system-ui, sans-serif';
            const bw = ctx.measureText(badge).width + 9;
            const bx = x + radius * 0.78 - bw * 0.5;
            const by = y - radius * 1.22;
            drawRoundedRect(ctx, bx, by, bw, 12.5, 6);
            ctx.fillStyle = 'rgba(4, 9, 20, 0.92)';
            ctx.fill();
            ctx.strokeStyle = hexToRgba(nodeAccent, 0.55);
            ctx.lineWidth = 0.8;
            ctx.stroke();
            ctx.fillStyle = '#e2e8f0';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(badge, bx + bw / 2, by + 6.6);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
          }
        } else if (node.kind === 'process') {
          // Layer 1 process satellite: luminous orb + CPU% gauge arc.
          const outer = radius + Math.max(2.2, radius * 0.42);
          const cpuFrac = Math.max(0.04, Math.min(1, (node.cpuPct || 0) / 100));
          ctx.beginPath();
          ctx.arc(x, y, outer, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
          ctx.lineWidth = 1.1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(x, y, outer, -Math.PI / 2, -Math.PI / 2 + cpuFrac * Math.PI * 2);
          ctx.strokeStyle = impactCol;
          ctx.lineWidth = Math.max(1.4, radius * 0.22);
          ctx.lineCap = 'round';
          ctx.stroke();

          const pg = ctx.createRadialGradient(
            x - radius * 0.3,
            y - radius * 0.3,
            radius * 0.1,
            x,
            y,
            radius
          );
          pg.addColorStop(0, 'rgba(224, 242, 254, 0.85)');
          pg.addColorStop(0.45, hexToRgba(nodeAccent, 0.6));
          pg.addColorStop(1, hexToRgba(nodeAccent, 0.16));
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fillStyle = pg;
          ctx.fill();
          ctx.strokeStyle = hexToRgba(nodeAccent, 0.9);
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          // Outer activity crystal comet with a short ion tail.
          const tailAng = timeSec * 0.4 + Math.PI * 0.25;
          const tailLen = radius * 1.75;
          const tg = ctx.createLinearGradient(
            x,
            y,
            x + Math.cos(tailAng) * tailLen,
            y + Math.sin(tailAng) * tailLen
          );
          tg.addColorStop(0, hexToRgba(impactCol, 0.55));
          tg.addColorStop(1, hexToRgba(impactCol, 0));
          ctx.strokeStyle = tg;
          ctx.lineWidth = 1.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(tailAng) * tailLen, y + Math.sin(tailAng) * tailLen);
          ctx.stroke();

          drawPolygon(ctx, x, y, radius, 4, timeSec * 0.35);
          const dg = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
          dg.addColorStop(0, 'rgba(16, 185, 129, 0.34)');
          dg.addColorStop(1, 'rgba(6, 78, 59, 0.58)');
          ctx.fillStyle = dg;
          ctx.fill();
          ctx.strokeStyle = hexToRgba(impactCol, 0.86);
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        if (
          isPeakZoom &&
          isRelated &&
          (!searchQ || isMatch) &&
          (isSelected ||
            isHovered ||
            (searchQ && isMatch) ||
            node.impact === 'critical' ||
            node.impact === 'warn')
        ) {
          cards.push(item);
        }

        // Label candidates (drawn after nodes with collision culling).
        if (cfg.showLabels && (!curSelected || isRelated || isSelected || isHovered)) {
          let priority = -1;
          if (isSelected) priority = 0;
          else if (isHovered) priority = 1;
          else if (searchQ && isMatch) priority = 2;
          else if (node.kind === 'group' && cam.zoom >= 0.8) priority = 3;
          else if (node.kind === 'software') {
            if ((node.instances || 1) >= 4 || (node.cpuPct || 0) >= 8) {
              if (cam.zoom >= 0.95) priority = 4;
            } else if (cam.zoom >= 1.2) {
              priority = 5;
            }
          } else if (node.kind === 'activity' && cam.zoom >= 1.35) priority = 6;
          else if (node.kind === 'process' && cam.zoom >= 1.5) priority = 6;

          if (priority >= 0) {
            labelCandidates.push({
              item,
              text: node.label,
              priority,
              accent: node.kind === 'group' ? nodeAccent : impactCol,
              selected: isSelected,
              hovered: isHovered,
            });
          }
        }

        ctx.restore();
      }

      // -----------------------------------------------------------------
      // Host core (foreground anchor, always crisp above links & nodes)
      // -----------------------------------------------------------------
      const coreNode = coreItem?.node ?? null;
      const coreX = coreItem ? coreItem.x : cx;
      const coreY = coreItem ? coreItem.y : cy;
      const coreR = coreItem ? coreItem.radius : Math.max(20, 30 * baseScale);
      const coreRelated = !curSelected || !coreNode || activeSet.has(coreNode.id);
      if (coreNode) {
        drawHostCore(
          ctx,
          coreX,
          coreY,
          coreR,
          timeSec,
          coreRelated ? 1 : 0.28,
          curSelected === coreNode.id,
          curHovered === coreNode.id,
          cfg.fx
        );
      }

      const placedRects: Rect2D[] = [
        { x: coreX - coreR * 1.1, y: coreY - coreR * 1.1, w: coreR * 2.2, h: coreR * 2.2 },
      ];
      if (coreNode) {
        const coreSub = `${fullPayload.stats.software} apps · ${fullPayload.system.visibleProcessCount} running · ${fullPayload.stats.activities} tasks`;
        placedRects.push(
          drawCorePill(
            ctx,
            coreX,
            coreY + coreR * 1.55 + 20,
            coreNode.label,
            coreSub,
            curSelected === coreNode.id
          )
        );
      }

      if (cfg.showLabels && labelCandidates.length > 0) {
        labelCandidates.sort((a, b) => a.priority - b.priority || a.item.z - b.item.z);
        ctx.save();
        for (const cand of labelCandidates) {
          drawNodeLabel(ctx, cand, placedRects);
        }
        ctx.restore();
      }

      // Peak zoom telemetry cards (drawn after nodes so foreground nodes do not cover them).
      // Capped so dense live graphs stay readable: selected / hovered / search matches first,
      // then critical and warning impact nodes.
      if (isPeakZoom && cards.length > 0) {
        const priority = (it: ProjectedNode): number => {
          if (it.node.id === curSelected) return 0;
          if (it.node.id === curHovered) return 1;
          if (searchQ && it.node.label.toLowerCase().includes(searchQ)) return 2;
          if (it.node.impact === 'critical') return 3;
          if (it.node.impact === 'warn') return 4;
          return 5;
        };
        const cardList = [...cards].sort((a, b) => priority(a) - priority(b)).slice(0, 8);
        for (const item of cardList) {
          const { node, x, y, radius } = item;
          const impactCol = IMPACT_HEX[node.impact] || item.node.color || accent;
          const cw = 176;
          const ch = 74;
          let cardX = x + radius + 8;
          if (cardX + cw > w - 8) cardX = x - radius - 8 - cw;
          cardX = Math.max(8, Math.min(w - cw - 8, cardX));
          const cardY = Math.max(8, Math.min(h - ch - 8, y - ch * 0.5));

          ctx.save();
          drawRoundedRect(ctx, cardX, cardY, cw, ch, 6);
          ctx.fillStyle = 'rgba(6, 10, 22, 0.94)';
          ctx.fill();
          ctx.strokeStyle = impactCol;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.textAlign = 'start';
          ctx.fillStyle = '#f8fafc';
          ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
          ctx.fillText(clipText(ctx, node.label, cw - 14), cardX + 7, cardY + 13);

          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
          const pidStr = node.pid ? `PID ${node.pid} · ` : '';
          const statLine = `${pidStr}CPU ${node.cpuPct ?? 0}% · MEM ${node.memPct ?? 0}%`;
          ctx.fillText(clipText(ctx, statLine, cw - 14), cardX + 7, cardY + 26);

          ctx.fillStyle = '#38bdf8';
          ctx.fillText(
            clipText(ctx, `Need: ${node.needs?.[0] || 'Runtime'}`, cw - 14),
            cardX + 7,
            cardY + 40
          );
          ctx.fillStyle = '#34d399';
          ctx.fillText(
            clipText(ctx, `Pro: ${node.pros?.[0] || 'Active'}`, cw - 14),
            cardX + 7,
            cardY + 53
          );
          ctx.fillStyle = '#fbbf24';
          ctx.fillText(
            clipText(ctx, `Con: ${node.cons?.[0] || 'None'}`, cw - 14),
            cardX + 7,
            cardY + 66
          );
          ctx.restore();
        }
      }
    };

    raf = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [hitTest]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.style.cursor = dragTool === 'move' ? 'move' : 'grab';
  }, [dragTool]);

  // Keyboard shortcuts: Esc clears selection/exit expanded, Arrow keys pan.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedRef.current) {
          selectedRef.current = null;
          setSelectedId(null);
          setSimulateStop(false);
        } else if (expanded) {
          setExpanded(false);
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;
      const step = 28;
      const cam = cameraRef.current;
      if (e.key === 'ArrowLeft') {
        cam.targetPanX = null;
        cam.panX += step;
      }
      if (e.key === 'ArrowRight') {
        cam.targetPanX = null;
        cam.panX -= step;
      }
      if (e.key === 'ArrowUp') {
        cam.targetPanY = null;
        cam.panY += step;
      }
      if (e.key === 'ArrowDown') {
        cam.targetPanY = null;
        cam.panY -= step;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  // Background gesture / clap bridge: persisted process-node toggle + zoom.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('aura.graph.showProcesses');
      if (stored !== null) {
        setLayers((prev) => ({ ...prev, processes: stored === '1' }));
      }
    } catch {
      // ignore storage access errors
    }

    const onToggleProcessNodes = (ev: Event) => {
      const detail = (ev as CustomEvent<{ enabled?: boolean }>).detail;
      setLayers((prev) => {
        const nextEnabled =
          typeof detail?.enabled === 'boolean' ? detail.enabled : !prev.processes;
        try {
          window.localStorage.setItem('aura.graph.showProcesses', nextEnabled ? '1' : '0');
        } catch {
          // ignore
        }
        return { ...prev, processes: nextEnabled };
      });
    };

    const onZoom = (ev: Event) => {
      const detail = (ev as CustomEvent<{ direction?: string }>).detail;
      const direction = detail?.direction;
      if (direction === 'in') changeZoom(1.2);
      else if (direction === 'out') changeZoom(1 / 1.2);
      else if (direction === 'reset') resetView();
    };

    window.addEventListener('aura:graph:toggle-process-nodes', onToggleProcessNodes);
    window.addEventListener('aura:zoom', onZoom);
    return () => {
      window.removeEventListener('aura:graph:toggle-process-nodes', onToggleProcessNodes);
      window.removeEventListener('aura:zoom', onZoom);
    };
  }, [changeZoom, resetView]);

  const submitSearch = () => {
    const q = query.trim().toLowerCase();
    if (!q || !payload) return;
    const found = payload.nodes.find((n) =>
      `${n.label} ${n.sublabel ?? ''} ${n.category} ${n.appKey ?? ''} ${n.command ?? ''}`
        .toLowerCase()
        .includes(q)
    );
    if (found) selectNode(found.id);
  };

  const stats = payload?.stats;
  const selectedNode = useMemo(
    () => payload?.nodes.find((n) => n.id === selectedId) ?? null,
    [payload, selectedId]
  );
  const isPeak = zoom >= 1.65;

  return (
    <section
      className={
        expanded
          ? 'fixed inset-0 z-[70] flex flex-col gap-3 overflow-hidden bg-slate-950/95 p-3 backdrop-blur-xl sm:p-4'
          : 'glass-elevated space-y-4 rounded-2xl p-4 sm:p-5'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-2 text-base font-semibold text-white">
              <Sparkles className="h-4 w-4 text-cyan-300" />
              3D Big Bang System Universe
            </h3>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
                live
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${live ? 'animate-pulse bg-emerald-400' : 'bg-slate-500'}`} />
              {live ? 'Live scan' : 'Paused'}
            </span>
            {lastAdded.length > 0 && (
              <button
                onClick={() => selectNode(lastAdded[0] ?? null)}
                className="inline-flex animate-pulse items-center gap-1 rounded-full border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-200"
              >
                +{lastAdded.length} new node{lastAdded.length === 1 ? '' : 's'} · inspect
              </button>
            )}
          </div>
          <p className="mt-1 max-w-2xl text-xs text-slate-400">
            Volumetric 3D Big Bang projection of live running software, processes, category layers and
            activities. Drag for unrestricted 360° rotation, right-drag / Shift-drag (or the Move tool) to
            pan across the universe, scroll to zoom from 0.35x to 4.0x, or jump between Universe / Top /
            Side / Front / Iso views. Peak zoom (1.65x+) reveals Needs / Pros / Cons telemetry cards for the selected, hovered, search-matched and critical/warning nodes. Only
            processes in the running state are shown; links glow with flowing plasma by blast radius.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => void fetchGraph()}
            title="Scan now"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 transition hover:border-indigo-500"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Scan
          </button>
          <button
            onClick={() => setLive((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] transition ${
              live
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500'
            }`}
          >
            {live ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {live ? 'Pause' : 'Live'}
          </button>
          <button
            onClick={() => setShowLabels((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 transition hover:border-indigo-500"
          >
            {showLabels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            Labels
          </button>
          <button
            onClick={() => setFx((v) => !v)}
            title="Toggle universe effects (nebula, orbital cages, starfield depth)"
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] transition ${
              fx
                ? 'border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-200 hover:border-fuchsia-400'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            FX {fx ? 'on' : 'off'}
          </button>
          {LAYER_TOGGLES.map((t) => (
            <button
              key={t.key}
              onClick={() => setLayers((prev) => ({ ...prev, [t.key]: !prev[t.key] }))}
              title={`Toggle ${t.label}`}
              className={`rounded-full border px-2 py-1 text-[10px] font-semibold transition ${
                layers[t.key]
                  ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-200'
                  : 'border-slate-800 bg-slate-950/70 text-slate-500'
              }`}
            >
              {t.label}
            </button>
          ))}
          <button
            onClick={resetView}
            title="Reset camera and clear selection"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 transition hover:border-indigo-500"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'Exit fullscreen 3D universe' : 'Fullscreen 3D universe'}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-200 transition hover:border-indigo-500"
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {expanded ? 'Exit' : 'Full'}
          </button>
        </div>
      </div>

      {payload && stats && (
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
          <span className="rounded-full border border-slate-800 bg-slate-950/60 px-2 py-0.5">
            <span className="font-semibold text-violet-300">{stats.software}</span> software
          </span>
          <span className="rounded-full border border-slate-800 bg-slate-950/60 px-2 py-0.5">
            <span className="font-semibold text-cyan-300">{payload.system.visibleProcessCount}</span> running
            <span className="text-slate-500"> / {payload.system.processCount} live processes</span>
          </span>
          <span className="rounded-full border border-slate-800 bg-slate-950/60 px-2 py-0.5">
            <span className="font-semibold text-pink-300">{stats.activities}</span> activities
          </span>
          <span className="rounded-full border border-slate-800 bg-slate-950/60 px-2 py-0.5">
            <span className="font-semibold text-sky-300">{stats.groups}</span> layer groups
          </span>
          <span className="rounded-full border border-slate-800 bg-slate-950/60 px-2 py-0.5">
            <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: IMPACT_HEX.critical }} />
            <span className="font-semibold text-rose-300">{stats.linksCritical}</span> critical links
          </span>
          <span className="rounded-full border border-slate-800 bg-slate-950/60 px-2 py-0.5">
            <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: IMPACT_HEX.warn }} />
            <span className="font-semibold text-amber-300">{stats.linksWarn}</span> warning
          </span>
          <span className="rounded-full border border-slate-800 bg-slate-950/60 px-2 py-0.5">
            <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: IMPACT_HEX.safe }} />
            <span className="font-semibold text-emerald-300">{stats.linksSafe}</span> safe
          </span>
          <span className="rounded-full border border-slate-800 bg-slate-950/60 px-2 py-0.5 text-slate-400">
            {payload.scanMs} ms scan · load {payload.system.loadAvg[0] ?? 0} · {payload.system.cpuCount} cores
          </span>
        </div>
      )}

      <div
        className={
          expanded
            ? 'grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_330px]'
            : 'grid gap-4 xl:grid-cols-[minmax(0,1fr)_330px]'
        }
      >
        <div
          ref={stageRef}
          className={`relative overflow-hidden rounded-2xl border border-slate-800/80 ${
            expanded ? 'h-full min-h-0' : 'h-[560px] sm:h-[650px]'
          }`}
          style={{
            background:
              'radial-gradient(circle at 50% 46%, rgba(30,41,80,0.62) 0%, rgba(6,11,26,0.96) 55%, #02050c 100%)',
          }}
        >
          <canvas
            ref={canvasRef}
            className="absolute inset-0 h-full w-full touch-none select-none"
            aria-label="3D Big Bang live system universe"
          />

          <div className="pointer-events-none absolute inset-0">
            {/* 3D Universe HUD Toolbar */}
            <div className="pointer-events-auto absolute left-2 right-2 top-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/25 bg-slate-950/80 px-2.5 py-2 text-[10px] text-slate-200 backdrop-blur">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                <span className="font-semibold tracking-wide text-cyan-200">
                  3D Big Bang System Universe
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  {visibleGraph.nodes.length} nodes · {visibleGraph.links.length} links
                </span>
                {isPeak && (
                  <span className="rounded-full border border-cyan-400/30 bg-cyan-500/20 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                    Peak Detail ({zoom.toFixed(2)}x)
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2 h-3 w-3 text-slate-500" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') submitSearch();
                      if (e.key === 'Escape') setQuery('');
                    }}
                    placeholder="Find PID/app/activity…"
                    className="w-40 rounded-lg border border-slate-800 bg-slate-900/90 py-1 pl-6 pr-6 text-[10px] text-slate-200 placeholder:text-slate-500 focus:border-cyan-500/50 focus:outline-none"
                  />
                  {query && (
                    <button
                      onClick={() => setQuery('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                      aria-label="Clear search"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {/* Camera View Presets (Universe / Top / Side / Front / Iso) */}
                <div className="flex items-center rounded-lg border border-slate-800 bg-slate-900/90 p-0.5">
                  {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => selectPreset(pid)}
                      className={`rounded-md px-1.5 py-0.5 text-[10px] transition ${
                        activePreset === pid
                          ? 'bg-sky-500/25 text-sky-200 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {CAMERA_PRESETS[pid].label}
                    </button>
                  ))}
                </div>

                {/* Family layer filter */}
                <div className="flex items-center rounded-lg border border-slate-800 bg-slate-900/90 p-0.5">
                  {LAYER_FILTERS.map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setLayerFilter(val)}
                      className={`rounded-md px-1.5 py-0.5 text-[10px] transition ${
                        layerFilter === val
                          ? 'bg-cyan-500/25 text-cyan-200 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Rotate / Move / Drift / Zoom controls */}
                <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 px-1.5 py-0.5">
                  <button
                    type="button"
                    title="Rotate 360° camera mode"
                    onClick={() => setDragTool('rotate')}
                    className={`rounded p-0.5 ${
                      dragTool === 'rotate' ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Orbit className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Free Move / Pan camera mode (or Shift+Drag / Right-Click drag)"
                    onClick={() => setDragTool('move')}
                    className={`rounded p-0.5 ${
                      dragTool === 'move' ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Move className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={autoRotate ? 'Pause universe drift' : 'Resume universe drift'}
                    onClick={() => setAutoRotate((v) => !v)}
                    className={`rounded p-0.5 ${autoRotate ? 'text-cyan-300' : 'text-slate-500 hover:text-white'}`}
                  >
                    <Compass className="h-3.5 w-3.5" />
                  </button>
                  <span className="h-3 w-px bg-slate-700" />
                  <button
                    type="button"
                    title="Zoom out"
                    onClick={() => changeZoom(0.84)}
                    className="p-0.5 text-slate-300 hover:text-cyan-300"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-9 text-center font-mono text-[10px] text-slate-300">
                    {zoom.toFixed(2)}x
                  </span>
                  <button
                    type="button"
                    title="Zoom in"
                    onClick={() => changeZoom(1.2)}
                    className="p-0.5 text-slate-300 hover:text-cyan-300"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="absolute bottom-2 left-2 max-w-[94%] space-y-1 rounded-xl border border-slate-800/80 bg-slate-950/80 px-2.5 py-1.5 text-[10px] text-slate-300 backdrop-blur">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-4 rounded-full" style={{ background: IMPACT_HEX.critical }} />
                  Critical blast radius
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-4 rounded-full" style={{ background: IMPACT_HEX.warn }} />
                  Warning / partial
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-4 rounded-full" style={{ background: IMPACT_HEX.safe }} />
                  Safe / isolated
                </span>
              </div>
              <div className="text-[9.5px] text-slate-500">
                Drag: 360° rotate · Right-drag / Shift: Move · Scroll: Zoom (
                {isPeak ? 'Peak mode' : '1.65x+ for details'}) · Arrow keys: Pan · Click node
              </div>
            </div>
          </div>

          {loading && !payload && (
            <div className="absolute inset-0 grid place-items-center text-xs text-slate-400">
              Scanning running system processes…
            </div>
          )}
          {error && (
            <div className="absolute bottom-16 left-3 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[10px] text-rose-200">
              {error}
            </div>
          )}
        </div>

        <DetailsPanel
          payload={payload}
          selectedId={selectedId}
          onSelect={(id) => selectNode(id)}
          onClose={() => selectNode(null)}
          fullHeight={expanded}
          simulateStop={simulateStop}
          onToggleSimulateStop={() => setSimulateStop((v) => !v)}
        />
      </div>
    </section>
  );
}
