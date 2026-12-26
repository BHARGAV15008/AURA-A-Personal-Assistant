import type { GraphImpact, GraphNode, SystemGraphPayload } from '@/lib/system-graph-types';
import { GRAPH_GROUPS } from '@/lib/app-registry';

export const IMPACT_HEX: Record<GraphImpact, string> = {
  critical: '#ff4d6d',
  warn: '#fbbf24',
  safe: '#34d399',
};

export const IMPACT_CLASSES: Record<GraphImpact, string> = {
  critical: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  warn: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  safe: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
};

export const IMPACT_LABEL: Record<GraphImpact, string> = {
  critical: 'Critical impact',
  warn: 'Warning / partial',
  safe: 'Safe / isolated',
};

export const KIND_LABEL: Record<GraphNode['kind'], string> = {
  system: 'Host',
  group: 'Layer',
  software: 'Software',
  process: 'Process',
  activity: 'Activity',
};

export interface Pos {
  x: number;
  y: number;
  z: number;
  angle: number;
}

export interface Sector {
  groupId: string;
  a0: number;
  a1: number;
  color: string;
  label: string;
}

export interface IconEntry {
  img: HTMLImageElement;
  loaded: boolean;
  failed: boolean;
}

export interface Hit {
  id: string;
  sx: number;
  sy: number;
  r: number;
  z2: number;
}

export interface ViewState {
  yaw: number;
  pitch: number;
  zoom: number;
  autoRotate: boolean;
  showLabels: boolean;
  /** Extra holographic layers: nebula, radar sweep, trail particles, glows. */
  fx: boolean;
  layers: { processes: boolean; activities: boolean; links: boolean };
  query: string;
  selectedId: string | null;
  /** World-space point the camera is looking at (smoothly follows the selected node when zoomed in). */
  focus: { x: number; y: number; z: number };
}

export interface Projected {
  sx: number;
  sy: number;
  z2: number;
  persp: number;
}

export const DEFAULT_YAW = 0.62;
export const DEFAULT_PITCH = 0.44;
export const MIN_ZOOM = 0.45;
export const MAX_ZOOM = 3.4;
export const FOCAL = 13.5;

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function ringPos(radius: number, angle: number, y: number): Pos {
  return { x: Math.cos(angle) * radius, y, z: Math.sin(angle) * radius, angle };
}

/**
 * Deterministic layered 3D layout:
 *  - host core at the origin
 *  - category "layer" rings on the inner orbit (sector width weighted by software count)
 *  - software badges on the second orbit inside their layer's angular sector
 *  - process satellites on the third orbit clustered around their parent software
 *  - activity satellites on the outer orbit clustered around the runtime they ran in
 * Previously seen nodes keep their coordinates so live updates never make the scene jump.
 */
export function computeLayout(
  data: SystemGraphPayload,
  prev: Map<string, Pos>
): { positions: Map<string, Pos>; sectors: Sector[] } {
  const positions = new Map<string, Pos>();
  const sectors: Sector[] = [];
  const nodes = data.nodes;
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const systemNode = nodes.find((n) => n.kind === 'system');
  if (systemNode) positions.set(systemNode.id, prev.get(systemNode.id) ?? { x: 0, y: 0, z: 0, angle: 0 });

  const groups = nodes.filter((n) => n.kind === 'group');
  const software = nodes.filter((n) => n.kind === 'software');
  const swByGroup = new Map<string, GraphNode[]>();
  for (const s of software) {
    const gid = s.groupId ?? 'grp:other';
    const list = swByGroup.get(gid) ?? [];
    list.push(s);
    swByGroup.set(gid, list);
  }

  const order = new Map<string, number>(GRAPH_GROUPS.map((g, i) => [`grp:${g.key}`, i] as [string, number]));
  const orderedGroups = [...groups].sort(
    (a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99) || a.id.localeCompare(b.id)
  );
  const weights = orderedGroups.map((g) => Math.max(1, (swByGroup.get(g.id) ?? []).length) + 0.55);
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  const GAP = 0.06;
  let cursor = 0;
  const swAngles = new Map<string, number>();

  orderedGroups.forEach((g, gi) => {
    const w = weights[gi] ?? 1;
    const a0 = (cursor / totalW) * Math.PI * 2 + GAP / 2;
    const a1 = ((cursor + w) / totalW) * Math.PI * 2 - GAP / 2;
    cursor += w;
    const mid = (a0 + a1) / 2;
    sectors.push({
      groupId: g.id,
      a0,
      a1,
      color: g.color || '#64748b',
      label: g.label,
    });

    const prevGroup = prev.get(g.id);
    positions.set(g.id, prevGroup ?? ringPos(1.85, mid, 0));

    const swsInGroup = [...(swByGroup.get(g.id) ?? [])].sort(
      (a, b) =>
        (b.instances ?? 1) - (a.instances ?? 1) ||
        (b.cpuPct ?? 0) - (a.cpuPct ?? 0) ||
        a.id.localeCompare(b.id)
    );
    const pad = Math.min(0.12, Math.max(0, (a1 - a0) * 0.07));
    const inner0 = a0 + pad;
    const inner1 = Math.max(inner0, a1 - pad);
    swsInGroup.forEach((sw, i) => {
      const angle =
        swsInGroup.length === 1 ? (inner0 + inner1) / 2 : inner0 + (i / (swsInGroup.length - 1)) * (inner1 - inner0);
      const existing = prev.get(sw.id);
      const radius = 3.45 + (i % 3) * 0.55;
      const y = Math.sin(i * 1.9 + (hashStr(sw.groupId ?? '') % 10) * 0.1) * 0.72 + ((i % 3) - 1) * 0.42;
      const pos = existing ?? ringPos(radius, angle, y);
      positions.set(sw.id, pos);
      swAngles.set(sw.id, pos.angle);
    });
  });

  // Process satellites grouped around their software parent.
  const procBySw = new Map<string, GraphNode[]>();
  for (const n of nodes) {
    if (n.kind !== 'process' || !n.parentId) continue;
    const list = procBySw.get(n.parentId) ?? [];
    list.push(n);
    procBySw.set(n.parentId, list);
  }
  for (const [swId, list] of procBySw) {
    const sw = byId.get(swId);
    const baseAngle = swAngles.get(swId) ?? positions.get(swId)?.angle ?? 0;
    const baseY = positions.get(swId)?.y ?? 0;
    const sorted = [...list].sort(
      (a, b) =>
        (b.cpuPct ?? 0) - (a.cpuPct ?? 0) ||
        (b.rssMb ?? 0) - (a.rssMb ?? 0) ||
        a.id.localeCompare(b.id)
    );
    const span = Math.min(1.7, 0.16 + sorted.length * 0.085);
    const seed = (hashStr(swId) % 100) / 100;
    sorted.forEach((p, j) => {
      const existing = prev.get(p.id);
      const angle = baseAngle + (sorted.length === 1 ? 0 : (j / (sorted.length - 1) - 0.5) * span);
      const radius = 5.05 + (j % 4) * 0.34 + ((hashStr(p.id) % 100) / 100) * 0.22;
      const y = baseY * 0.55 + Math.sin(j * 2.1 + seed * 6.28) * 0.52 + ((j % 4) - 1.5) * 0.28;
      positions.set(p.id, existing ?? ringPos(radius, angle, y));
      void sw;
    });
  }
  for (const n of nodes) {
    if (n.kind === 'process' && !positions.has(n.id)) {
      const a = ((hashStr(n.id) % 628) / 100);
      positions.set(n.id, ringPos(4.1, a, 0));
    }
  }

  // Activity satellites around the software runtime they executed in.
  const activityTarget = new Map<string, string>();
  for (const l of data.links) {
    if (l.kind === 'runtime' && byId.get(l.source)?.kind === 'activity') {
      activityTarget.set(l.source, l.target);
    }
  }
  const actsBySw = new Map<string, GraphNode[]>();
  for (const n of nodes) {
    if (n.kind !== 'activity') continue;
    const swId = activityTarget.get(n.id) ?? String(n.meta?.softwareId ?? '');
    const key = byId.has(swId) ? swId : '__none__';
    const list = actsBySw.get(key) ?? [];
    list.push(n);
    actsBySw.set(key, list);
  }
  for (const [swId, list] of actsBySw) {
    const baseAngle = swAngles.get(swId) ?? positions.get(swId)?.angle ?? ((hashStr(swId) % 628) / 100);
    const baseY = positions.get(swId)?.y ?? 0;
    const sorted = [...list].sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')));
    const span = Math.min(1.6, 0.4 + sorted.length * 0.09);
    sorted.forEach((a, j) => {
      const existing = prev.get(a.id);
      const angle = baseAngle + (sorted.length === 1 ? 0 : (j / (sorted.length - 1) - 0.5) * span);
      const radius = 5.35 + (j % 2) * 0.22 + ((hashStr(a.id) % 100) / 100) * 0.18;
      const y = baseY * 0.4 + ((j % 5) - 2) * 0.34 + Math.sin(j * 1.3) * 0.12;
      positions.set(a.id, existing ?? ringPos(radius, angle, y));
    });
  }
  for (const n of nodes) {
    if (positions.has(n.id)) continue;
    const a = (hashStr(n.id) % 628) / 100;
    const r = n.kind === 'group' ? 1.5 : n.kind === 'software' ? 3.1 : 4.3;
    positions.set(n.id, ringPos(r, a, 0));
  }

  return { positions, sectors };
}

export function computeNeighbors(data: SystemGraphPayload, focusId: string | null): Set<string> {
  const set = new Set<string>();
  if (!focusId) return set;
  set.add(focusId);
  for (const l of data.links) {
    if (l.source === focusId) set.add(l.target);
    if (l.target === focusId) set.add(l.source);
  }
  const fn = data.nodes.find((n) => n.id === focusId);
  if (fn?.kind === 'group') {
    for (const n of data.nodes) if (n.groupId === focusId) set.add(n.id);
  }
  if (fn?.kind === 'system') {
    for (const n of data.nodes) if (n.kind === 'group') set.add(n.id);
  }
  return set;
}

export function makeProjector(w: number, h: number, view: ViewState) {
  const unit = Math.min(w, h) / 720;
  const pxUnit = (Math.min(w, h) / 12.9) * view.zoom;
  const sizeMulBase = unit * (0.85 + 0.15 * view.zoom);
  const cx = w / 2;
  const cy = h / 2;
  const cosY = Math.cos(view.yaw);
  const sinY = Math.sin(view.yaw);
  const cosP = Math.cos(view.pitch);
  const sinP = Math.sin(view.pitch);
  const fx = view.focus.x;
  const fy = view.focus.y;
  const fz = view.focus.z;
  const project = (p: Pos): Projected => {
    const px = p.x - fx;
    const py = p.y - fy;
    const pz = p.z - fz;
    const x1 = px * cosY + pz * sinY;
    const z1 = -px * sinY + pz * cosY;
    const y2 = py * cosP - z1 * sinP;
    const z2 = py * sinP + z1 * cosP;
    const persp = FOCAL / Math.max(2.4, FOCAL - z2);
    return { sx: cx + x1 * pxUnit * persp, sy: cy - y2 * pxUnit * persp, z2, persp };
  };
  return { project, unit, sizeMulBase, pxUnit, cx, cy };
}
