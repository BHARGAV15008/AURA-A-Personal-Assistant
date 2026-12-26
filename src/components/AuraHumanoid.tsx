'use client';

import { useEffect, useMemo, useRef } from 'react';
import type { AuraOrbState } from './AuraOrb';

/**
 * Sentinel humanoid hologram — AURA's second core look, ported from
 * OpenUltron's "humanoid mode". A rotating point-cloud bust (head, shoulders,
 * torso, arms) with a wireframe mesh, glowing eyes, projector rings and
 * state-reactive scan / voice effects.
 */

interface Palette {
  primary: [number, number, number];
  secondary: [number, number, number];
  accent: [number, number, number];
  label: string;
}

const PALETTES: Record<AuraOrbState, Palette> = {
  idle: { primary: [99, 102, 241], secondary: [34, 211, 238], accent: [129, 140, 248], label: 'SENTINEL · STANDBY' },
  listening: { primary: [16, 185, 129], secondary: [34, 211, 238], accent: [52, 211, 153], label: 'SENTINEL · LISTENING' },
  thinking: { primary: [245, 158, 11], secondary: [99, 102, 241], accent: [251, 191, 36], label: 'SENTINEL · REASONING' },
  speaking: { primary: [34, 211, 238], secondary: [167, 139, 250], accent: [103, 232, 249], label: 'SENTINEL · SPEAKING' },
  scanning: { primary: [244, 63, 94], secondary: [245, 158, 11], accent: [251, 113, 133], label: 'SENTINEL · SCANNING' },
  alert: { primary: [244, 63, 94], secondary: [251, 191, 36], accent: [253, 164, 175], label: 'SENTINEL · ALERT' },
};

function rgba([r, g, b]: [number, number, number], a: number): string {
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

interface P3 {
  x: number;
  y: number;
  z: number;
  part: number; // ring group id for wiring
  row: number;
}

interface Body {
  points: P3[];
  edges: Array<[number, number]>;
  eyes: Array<[number, number, number]>;
  baseY: number;
}

let cachedBody: Body | null = null;

function buildBody(): Body {
  if (cachedBody) return cachedBody;
  const points: P3[] = [];
  const edges: Array<[number, number]> = [];
  const ringStarts: Array<{ start: number; count: number; part: number; row: number }> = [];

  const addRing = (
    y: number,
    halfWidth: number,
    depth: number,
    count: number,
    part: number,
    row: number,
    frontBias = 0
  ) => {
    const start = points.length;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      let x = Math.cos(a) * halfWidth;
      const z = Math.sin(a) * depth;
      // Slightly flatten the front of the torso like a chest plate.
      if (frontBias && z > 0) x *= 1 + frontBias * Math.sin(a);
      points.push({ x, y, z, part, row });
    }
    ringStarts.push({ start, count, part, row });
  };

  // --- Head: ellipsoid rows, top to chin ---
  const headRows = 7;
  for (let r = 0; r < headRows; r++) {
    const lat = Math.PI / 2 - (r / (headRows - 1)) * (Math.PI * 0.82);
    const y = 0.76 + Math.sin(lat) * 0.17;
    const rx = Math.cos(lat) * 0.17;
    const rz = Math.cos(lat) * 0.185;
    addRing(y, Math.max(rx, 0.012), Math.max(rz, 0.012), 14, 0, r);
  }

  // --- Neck ---
  addRing(0.585, 0.075, 0.075, 10, 1, 0);
  addRing(0.535, 0.085, 0.08, 10, 1, 1);

  // --- Torso rows (shoulder -> hips) ---
  const torso: Array<[number, number, number]> = [
    [0.505, 0.44, 0.15],
    [0.455, 0.54, 0.185],
    [0.36, 0.48, 0.2],
    [0.24, 0.41, 0.195],
    [0.11, 0.345, 0.175],
    [-0.03, 0.31, 0.16],
    [-0.17, 0.345, 0.175],
    [-0.31, 0.38, 0.19],
    [-0.44, 0.4, 0.195],
  ];
  torso.forEach(([y, w, d], i) => addRing(y, w, d, 22, 2, i, 0.06));

  // --- Arms: tubes from shoulder to wrist ---
  const armPath: Array<[number, number, number]> = [
    [0.5, 0.46, 0.13],
    [0.58, 0.37, 0.115],
    [0.62, 0.2, 0.105],
    [0.635, 0.04, 0.1],
    [0.64, -0.12, 0.1],
    [0.635, -0.27, 0.105],
  ];
  for (const side of [-1, 1]) {
    armPath.forEach(([x, y, rad], row) => {
      const start = points.length;
      const count = 8;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        points.push({
          x: side * x + Math.cos(a) * rad * 0.9,
          y,
          z: Math.sin(a) * rad,
          part: side < 0 ? 3 : 4,
          row,
        });
      }
      ringStarts.push({ start, count, part: side < 0 ? 3 : 4, row });
    });
  }

  // Wire rings + vertical connections.
  for (const ring of ringStarts) {
    for (let i = 0; i < ring.count; i++) {
      const a = ring.start + i;
      const b = ring.start + ((i + 1) % ring.count);
      edges.push([a, b]);
    }
  }
  const byPartRow = new Map<string, { start: number; count: number }>();
  for (const ring of ringStarts) byPartRow.set(`${ring.part}:${ring.row}`, ring);
  for (const ring of ringStarts) {
    const next = byPartRow.get(`${ring.part}:${ring.row + 1}`);
    if (!next) continue;
    const steps = Math.max(ring.count, next.count);
    for (let i = 0; i < steps; i++) {
      const a = ring.start + Math.floor((i / steps) * ring.count);
      const b = next.start + Math.floor((i / steps) * next.count);
      edges.push([a, b]);
    }
  }
  // Cross-braces on the torso for a denser hologram mesh.
  for (const ring of ringStarts) {
    if (ring.part !== 2) continue;
    const next = byPartRow.get(`${ring.part}:${ring.row + 1}`);
    if (!next) continue;
    for (let i = 0; i < ring.count; i += 2) {
      const a = ring.start + i;
      const b = next.start + ((i + 1) % next.count);
      edges.push([a, b]);
    }
  }

  // Chin tip to neck, shoulders to arms for continuity.
  const body: Body = {
    points,
    edges,
    eyes: [
      [-0.066, 0.775, 0.172],
      [0.066, 0.775, 0.172],
    ],
    baseY: -0.52,
  };
  cachedBody = body;
  return body;
}

interface Projected {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export default function AuraHumanoid({
  state = 'idle',
  size,
  label,
  className = '',
  showHud = true,
}: {
  state?: AuraOrbState;
  size?: number;
  label?: string;
  className?: string;
  showHud?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<AuraOrbState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const body = useMemo(() => buildBody(), []);
  const palette = PALETTES[state];

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let width = 0;
    let height = 0;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);

    const start = performance.now();
    const reduceMotion =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const draw = (now: number) => {
      const t = (now - start) / 1000;
      const speed = reduceMotion ? 0.15 : 1;
      const st = stateRef.current;
      const pal = PALETTES[st];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height * 0.47;
      const scale = Math.min(width, height) * 0.44;
      const rotY = Math.sin(t * 0.42 * speed) * 0.55;
      const rotX = 0.06 + Math.sin(t * 0.23 * speed) * 0.035;
      const breathe = st === 'speaking' ? 1 + Math.sin(t * 9 * speed) * 0.018 : 1 + Math.sin(t * 1.4 * speed) * 0.006;

      const project = (p: P3): Projected => {
        const x1 = p.x * Math.cos(rotY) - p.z * Math.sin(rotY);
        const z1 = p.x * Math.sin(rotY) + p.z * Math.cos(rotY);
        const y0 = p.y * breathe;
        const y1 = y0 * Math.cos(rotX) - z1 * Math.sin(rotX);
        const z2 = y0 * Math.sin(rotX) + z1 * Math.cos(rotX);
        const persp = 3.1 / (3.1 + z2);
        return {
          x: cx + x1 * scale * persp,
          y: cy - y1 * scale * persp,
          z: z2,
          scale: persp,
        };
      };

      // Ambient backlight glow, tinted by state.
      const glow = ctx.createRadialGradient(cx, cy - scale * 0.15, 0, cx, cy, Math.max(width, height) * 0.62);
      glow.addColorStop(0, rgba(pal.primary, 0.22));
      glow.addColorStop(0.4, rgba(pal.secondary, 0.08));
      glow.addColorStop(1, rgba(pal.secondary, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Hologram projector rings at the base.
      for (let r = 0; r < 3; r++) {
        const phase = ((t * (reduceMotion ? 0.1 : 0.35) + r / 3) % 1);
        const rx = scale * (0.36 + phase * 0.34);
        const ry = rx * 0.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy + scale * 0.6, rx, ry, 0, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(pal.secondary, (1 - phase) * 0.38);
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      // Base disc glow.
      const disc = ctx.createRadialGradient(cx, cy + scale * 0.58, 0, cx, cy + scale * 0.58, scale * 0.42);
      disc.addColorStop(0, rgba(pal.primary, 0.28));
      disc.addColorStop(1, rgba(pal.primary, 0));
      ctx.save();
      ctx.translate(cx, cy + scale * 0.58);
      ctx.scale(1, 0.24);
      ctx.beginPath();
      ctx.arc(0, 0, scale * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = disc;
      ctx.fill();
      ctx.restore();

      // Project the point cloud.
      const projected = body.points.map(project);

      // Horizontal scan sweep (thinking / scanning / listening).
      const scanActive = st === 'thinking' || st === 'scanning' || st === 'listening';
      const scanY = st === 'scanning'
        ? ((t * 0.45 * speed) % 1)
        : (Math.sin(t * 0.7 * speed) * 0.5 + 0.5);
      const scanWorldY = 0.95 - scanY * 1.55;

      // Edges, far to near.
      const edgeOrder = body.edges
        .map(([a, b]) => ({ a, b, z: (projected[a].z + projected[b].z) / 2 }))
        .sort((p, q) => q.z - p.z);
      for (const { a, b, z } of edgeOrder) {
        const pa = projected[a];
        const pb = projected[b];
        const front = Math.max(0, 1 - (z + 0.35) / 0.85);
        const alpha = 0.05 + front * 0.34;
        const scanning = scanActive && Math.abs((body.points[a].y + body.points[b].y) / 2 - scanWorldY) < 0.045;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.strokeStyle = scanning
          ? rgba(pal.accent, Math.min(0.9, alpha + 0.45))
          : rgba(front > 0.55 ? pal.primary : pal.secondary, alpha);
        ctx.lineWidth = scanning ? 1.5 : 0.75;
        ctx.stroke();
      }

      // Nodes, back to front.
      const order = projected.map((p, i) => ({ ...p, i })).sort((a, b) => b.z - a.z);
      for (const p of order) {
        const front = Math.max(0, 1 - (p.z + 0.35) / 0.85);
        const wy = body.points[p.i].y;
        const scanning = scanActive && Math.abs(wy - scanWorldY) < 0.045;
        const radius = (scanning ? 2 : 1) + front * 1.15;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = scanning
          ? rgba(pal.accent, 0.95)
          : rgba(front > 0.5 ? pal.accent : pal.primary, 0.16 + front * 0.72);
        ctx.fill();
      }

      // Eyes — the face lights up only while the hologram faces the viewer.
      const facing = Math.cos(rotY);
      if (facing > 0.25) {
        for (const eye of body.eyes) {
          const p = project({ x: eye[0], y: eye[1], z: eye[2], part: 0, row: 0 });
          const blink = st === 'thinking' ? 0.55 + 0.45 * Math.sin(t * 3.2) : 0.85 + 0.15 * Math.sin(t * 2.1);
          const rr = Math.max(1.5, 3.1 * p.scale);
          const eg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr * 4.2);
          eg.addColorStop(0, rgba([255, 255, 255], 0.95 * blink * facing));
          eg.addColorStop(0.25, rgba(pal.accent, 0.9 * blink * facing));
          eg.addColorStop(1, rgba(pal.primary, 0));
          ctx.fillStyle = eg;
          ctx.beginPath();
          ctx.arc(p.x, p.y, rr * 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Chest core light.
      const core = project({ x: 0, y: 0.3, z: 0.19, part: 2, row: 0 });
      if (facing > 0.05) {
        const cr = Math.max(2, 4 * core.scale);
        const cg = ctx.createRadialGradient(core.x, core.y, 0, core.x, core.y, cr * 5);
        cg.addColorStop(0, rgba(pal.accent, 0.85 * facing));
        cg.addColorStop(0.35, rgba(pal.primary, 0.4 * facing));
        cg.addColorStop(1, rgba(pal.primary, 0));
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(core.x, core.y, cr * 5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Listening ripples from the head.
      if (st === 'listening') {
        const head = project({ x: 0, y: 0.76, z: 0, part: 0, row: 0 });
        for (let i = 0; i < 3; i++) {
          const p = (t * 0.55 * speed + i / 3) % 1;
          ctx.beginPath();
          ctx.arc(head.x, head.y, scale * (0.22 + p * 0.5), 0, Math.PI * 2);
          ctx.strokeStyle = rgba(pal.accent, (1 - p) * 0.32);
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }

      // Voice wave arcs while speaking.
      if (st === 'speaking') {
        const bars = 34;
        const base = cy + scale * 0.6;
        for (let i = 0; i < bars; i++) {
          const u = (i / (bars - 1)) * 2 - 1;
          const x = cx + u * scale * 0.42;
          const amp = (0.12 + Math.abs(Math.sin(t * 7.5 * speed + i * 0.55)) * 0.88) * scale * 0.12;
          const curve = u * u * scale * 0.07;
          ctx.beginPath();
          ctx.moveTo(x, base - curve);
          ctx.lineTo(x, base - curve - amp);
          ctx.strokeStyle = rgba(pal.accent, 0.55 + Math.abs(u) * -0.2);
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }

      // Glitch ticks for alert / scanning.
      if (st === 'alert' || st === 'scanning') {
        for (let i = 0; i < 6; i++) {
          const gy = cy - scale * 0.5 + ((Math.sin(t * 4.2 + i * 1.7) + 1) / 2) * scale * 1.15;
          const gw = scale * (0.15 + 0.25 * Math.abs(Math.sin(t * 2.1 + i)));
          const gx = cx - gw / 2 + Math.sin(t * 9 + i) * scale * 0.04;
          ctx.fillStyle = rgba(pal.accent, 0.22);
          ctx.fillRect(gx, gy, gw, 1.2);
        }
      }

      // Floating dust motes around the hologram.
      for (let i = 0; i < 26; i++) {
        const seed = i * 12.9898;
        const px = cx + Math.sin(seed) * scale * (0.55 + (i % 5) * 0.07);
        const py = cy + Math.cos(seed * 1.7) * scale * 0.55 + Math.sin(t * 0.6 * speed + seed) * scale * 0.05;
        const tw = 0.25 + 0.3 * Math.abs(Math.sin(t * 1.8 * speed + i));
        ctx.fillStyle = rgba(i % 3 === 0 ? pal.accent : pal.secondary, tw * 0.55);
        ctx.beginPath();
        ctx.arc(px, py, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [body]);

  return (
    <div
      ref={wrapRef}
      className={`relative aspect-square w-full overflow-hidden ${className}`}
      style={size ? { width: size, height: size } : undefined}
      aria-label={`AURA humanoid hologram ${state}`}
      role="img"
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />
      {showHud && (
        <div className="pointer-events-none absolute inset-x-0 bottom-1 flex flex-col items-center gap-0.5">
          <span
            className="rounded-full border px-2 py-0.5 text-[9px] font-semibold tracking-[0.22em]"
            style={{
              borderColor: rgba(palette.primary, 0.35),
              backgroundColor: rgba(palette.primary, 0.1),
              color: rgba(palette.accent, 0.95),
            }}
          >
            {label || palette.label}
          </span>
        </div>
      )}
    </div>
  );
}
