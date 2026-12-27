'use client';

import { useEffect, useMemo, useRef } from 'react';

export type AuraOrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'scanning' | 'alert';

interface Palette {
  primary: [number, number, number];
  secondary: [number, number, number];
  accent: [number, number, number];
  label: string;
}

const PALETTES: Record<AuraOrbState, Palette> = {
  idle: { primary: [99, 102, 241], secondary: [34, 211, 238], accent: [129, 140, 248], label: 'STANDBY' },
  listening: { primary: [16, 185, 129], secondary: [34, 211, 238], accent: [52, 211, 153], label: 'LISTENING' },
  thinking: { primary: [245, 158, 11], secondary: [99, 102, 241], accent: [251, 191, 36], label: 'REASONING' },
  speaking: { primary: [34, 211, 238], secondary: [167, 139, 250], accent: [103, 232, 249], label: 'SPEAKING' },
  scanning: { primary: [244, 63, 94], secondary: [245, 158, 11], accent: [251, 113, 133], label: 'SCANNING' },
  alert: { primary: [244, 63, 94], secondary: [251, 191, 36], accent: [253, 164, 175], label: 'ATTENTION' },
};

function rgba([r, g, b]: [number, number, number], a: number): string {
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Point3 {
  x: number;
  y: number;
  z: number;
}

function makeSphere(count: number): Point3[] {
  const rand = mulberry32(1337);
  const points: Point3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / Math.max(1, count - 1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    points.push({
      x: Math.cos(theta) * radius + (rand() - 0.5) * 0.015,
      y: y + (rand() - 0.5) * 0.015,
      z: Math.sin(theta) * radius + (rand() - 0.5) * 0.015,
    });
  }
  return points;
}

function makeEdges(points: Point3[]): Array<[number, number]> {
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dx = points[i].x - points[j].x;
      const dy = points[i].y - points[j].y;
      const dz = points[i].z - points[j].z;
      if (dx * dx + dy * dy + dz * dz < 0.16) edges.push([i, j]);
    }
  }
  return edges.slice(0, 260);
}

interface Projected {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export default function AuraOrb({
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

  const points = useMemo(() => makeSphere(200), []);
  const edges = useMemo(() => makeEdges(points), [points]);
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
      const pal = PALETTES[stateRef.current];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * 0.3;
      const rotY = t * 0.22 * speed;
      const rotX = Math.sin(t * 0.16 * speed) * 0.32;
      const fov = 3.2;

      const project = (p: Point3, extraRot = 0): Projected => {
        const ry = rotY + extraRot;
        const x1 = p.x * Math.cos(ry) - p.z * Math.sin(ry);
        const z1 = p.x * Math.sin(ry) + p.z * Math.cos(ry);
        const y1 = p.y * Math.cos(rotX) - z1 * Math.sin(rotX);
        const z2 = p.y * Math.sin(rotX) + z1 * Math.cos(rotX);
        const scale = fov / (fov + z2);
        return { x: cx + x1 * radius * scale, y: cy + y1 * radius * scale, z: z2, scale };
      };

      // Ambient core glow
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 2.1);
      glow.addColorStop(0, rgba(pal.primary, 0.34));
      glow.addColorStop(0.35, rgba(pal.secondary, 0.12));
      glow.addColorStop(1, rgba(pal.secondary, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Outer 3D gyroscope rings with orbiting comet beads
      const rings = [
        { tilt: 0.35, spin: 0.9, alpha: 0.38, rMult: 1.16 },
        { tilt: -0.58, spin: -0.65, alpha: 0.28, rMult: 1.24 },
        { tilt: 1.12, spin: 0.42, alpha: 0.22, rMult: 1.08 },
      ];
      for (let ri = 0; ri < rings.length; ri++) {
        const ring = rings[ri];
        ctx.beginPath();
        const segments = 108;
        for (let i = 0; i <= segments; i++) {
          const angle = (i / segments) * Math.PI * 2;
          const p: Point3 = {
            x: Math.cos(angle) * ring.rMult,
            y: Math.sin(angle) * Math.cos(ring.tilt) * ring.rMult,
            z: Math.sin(angle) * Math.sin(ring.tilt) * ring.rMult,
          };
          const q = project(p, t * ring.spin * speed * 0.22);
          if (i === 0) ctx.moveTo(q.x, q.y);
          else ctx.lineTo(q.x, q.y);
        }
        ctx.strokeStyle = rgba(pal.secondary, ring.alpha);
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Orbiting comet bead on each gyro ring
        const beadAngle = t * (0.9 + ri * 0.35) * speed + ri * 2.1;
        const bead = project(
          {
            x: Math.cos(beadAngle) * ring.rMult,
            y: Math.sin(beadAngle) * Math.cos(ring.tilt) * ring.rMult,
            z: Math.sin(beadAngle) * Math.sin(ring.tilt) * ring.rMult,
          },
          t * ring.spin * speed * 0.22
        );
        ctx.beginPath();
        ctx.arc(bead.x, bead.y, 2.4 * bead.scale, 0, Math.PI * 2);
        ctx.fillStyle = rgba(pal.accent, 0.92);
        ctx.fill();
      }

      // Precision 48-tick outer azimuth dial & segmented HUD brackets
      const dialR = radius * 1.42;
      const dialRot = t * 0.12 * speed;
      for (let i = 0; i < 48; i++) {
        const a = dialRot + (i / 48) * Math.PI * 2;
        const major = i % 12 === 0;
        const med = i % 4 === 0;
        const rIn = dialR - (major ? 7 : med ? 4 : 2);
        const rOut = dialR + (major ? 2 : 0);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
        ctx.strokeStyle = rgba(major ? pal.accent : pal.secondary, major ? 0.65 : med ? 0.32 : 0.14);
        ctx.lineWidth = major ? 1.5 : 0.8;
        ctx.stroke();
      }
      for (let b = 0; b < 4; b++) {
        const baseA = -dialRot * 0.6 + (b * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, dialR + 6, baseA - 0.18, baseA + 0.18);
        ctx.strokeStyle = rgba(pal.primary, 0.45);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Wireframe sphere + synaptic energy pulses
      const projected = points.map((p) => project(p));
      ctx.lineWidth = 0.75;
      for (let ei = 0; ei < edges.length; ei++) {
        const [a, b] = edges[ei];
        const pa = projected[a];
        const pb = projected[b];
        const depth = (pa.z + pb.z) / 2;
        ctx.strokeStyle = rgba(pal.primary, Math.max(0.03, 0.24 - depth * 0.18));
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();

        // Synaptic pulse packet along every 14th edge
        if (ei % 14 === 0 && depth < 0.35) {
          const u = ((t * 0.85 * speed + ei * 0.17) % 1);
          const sx = pa.x + (pb.x - pa.x) * u;
          const sy = pa.y + (pb.y - pa.y) * u;
          ctx.beginPath();
          ctx.arc(sx, sy, 1.5, 0, Math.PI * 2);
          ctx.fillStyle = rgba(pal.accent, 0.75);
          ctx.fill();
        }
      }

      // Nodes, back to front
      const order = projected.map((p, i) => ({ ...p, i })).sort((a, b) => b.z - a.z);
      for (const p of order) {
        const front = Math.max(0, 1 - (p.z + 1) / 2);
        const dot = 0.9 + front * 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, dot, 0, Math.PI * 2);
        ctx.fillStyle = rgba(front > 0.55 ? pal.accent : pal.primary, 0.18 + front * 0.7);
        ctx.fill();
      }

      // Scanning sweep / radar
      if (stateRef.current === 'scanning' || stateRef.current === 'listening' || stateRef.current === 'thinking') {
        const sweep = (t * (stateRef.current === 'scanning' ? 1.5 : 0.9)) % (Math.PI * 2);
        for (let i = 0; i < 34; i++) {
          const angle = sweep - i * 0.035;
          const alpha = (1 - i / 34) * 0.28;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          const rr = radius * 1.32;
          ctx.lineTo(cx + Math.cos(angle) * rr, cy + Math.sin(angle) * rr);
          ctx.strokeStyle = rgba(pal.accent, alpha);
          ctx.lineWidth = i < 4 ? 2 : 1;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 1.32, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(pal.secondary, 0.12);
        ctx.setLineDash([3, 9]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Pulse rings
      const pulseCount = stateRef.current === 'idle' ? 1 : 2;
      for (let i = 0; i < pulseCount; i++) {
        const progress = ((t * (reduceMotion ? 0.08 : 0.32) + i * 0.5) % 1);
        ctx.beginPath();
        ctx.arc(cx, cy, radius * (0.9 + progress * 0.85), 0, Math.PI * 2);
        ctx.strokeStyle = rgba(pal.primary, (1 - progress) * 0.22);
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // Audio-like spikes while speaking
      if (stateRef.current === 'speaking') {
        const bars = 44;
        for (let i = 0; i < bars; i++) {
          const angle = (i / bars) * Math.PI * 2;
          const amplitude = 0.1 + Math.abs(Math.sin(t * 5 + i * 0.7)) * 0.28;
          const r1 = radius * 0.62;
          const r2 = radius * (0.62 + amplitude);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
          ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
          ctx.strokeStyle = rgba(pal.accent, 0.35 + amplitude);
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }

      // Hollow crystalline core: subtle translucent glow + counter-rotating Star-Octahedron
      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.56);
      core.addColorStop(0, rgba(pal.accent, 0.22));
      core.addColorStop(0.5, rgba(pal.primary, 0.1));
      core.addColorStop(1, rgba(pal.primary, 0));
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.56, 0, Math.PI * 2);
      ctx.fill();

      const drawCrystal = (rad: number, rot: number, stroke: string, lw: number) => {
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const a = rot + (k * Math.PI) / 2;
          const px = cx + Math.cos(a) * rad;
          const py = cy + Math.sin(a) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = rgba(pal.primary, 0.06);
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.stroke();
      };

      const cRot = t * 0.55 * speed;
      drawCrystal(radius * 0.36, cRot, rgba(pal.accent, 0.85), 1.3);
      drawCrystal(radius * 0.32, -cRot * 0.8 + Math.PI / 4, rgba(pal.secondary, 0.8), 1.2);
      drawCrystal(radius * 0.17, cRot * 1.4, rgba([255, 255, 255], 0.75), 1.0);

      for (let k = 0; k < 4; k++) {
        const a = cRot + (k * Math.PI) / 2;
        const vx = cx + Math.cos(a) * (radius * 0.36);
        const vy = cy + Math.sin(a) * (radius * 0.36);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(vx, vy);
        ctx.strokeStyle = rgba(pal.accent, 0.28);
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(vx, vy, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = rgba([255, 255, 255], 0.9);
        ctx.fill();
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [edges, points]);

  return (
    <div
      ref={wrapRef}
      className={`relative aspect-square w-full overflow-hidden ${className}`}
      style={size ? { width: size, height: size } : undefined}
      aria-label={`AURA orb ${state}`}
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
