'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppWindow, Maximize2, Pause, Play, RefreshCw, Search, X, LayoutList, Monitor } from 'lucide-react';

interface AppWindowGroup {
  appId: string;
  appName: string;
  windows: Array<{ id: number; name: string; appId: string; focused: boolean }>;
  focused: boolean;
}

interface Pos { x: number; y: number; z: number }

function hexToRgba(hex: string, alpha: number): string {
  const m = hex.match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return `rgba(148,163,184,${alpha})`;
  const r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function appColor(appId: string): string {
  const hash = appId.split('').reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0);
  const h = Math.abs(hash) % 360;
  return `hsl(${h}, 65%, 55%)`;
}

interface Props {
  apps: AppWindowGroup[];
  onFocusWindow?: (appId: string, windowName: string) => void;
  onFocusApp?: (appId: string) => void;
}

export default function AppTabs3D({ apps, onFocusWindow, onFocusApp }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [live, setLive] = useState(true);
  const [zoomPct, setZoomPct] = useState(100);
  const [scanSpeed, setScanSpeed] = useState(2);
  const [selectedApp, setSelectedApp] = useState<string | null>(null);
  const [selectedWin, setSelectedWin] = useState<number | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [scannedIds, setScannedIds] = useState<Set<string>>(new Set());

  const positions = useMemo<Map<string, Pos>>(() => {
    const map = new Map<string, Pos>();
    let col = 0;
    let row = 0;
    const colWidth = 260;
    const rowHeight = 180;
    for (const app of apps) {
      map.set(`app:${app.appId}`, {
        x: col * colWidth - (apps.length * colWidth) / 2,
        y: row * rowHeight - 240,
        z: app.focused ? 0 : 60,
      });
      // Windows as sub-tabs below the app tab
      let winRow = 0;
      for (let i = 0; i < app.windows.length; i++) {
        map.set(`win:${app.windows[i].id}`, {
          x: col * colWidth - (apps.length * colWidth) / 2 + (i % 4) * 140 - 210,
          y: row * rowHeight + 120 + winRow * 50,
          z: app.windows[i].focused ? 0 : 30,
        });
        winRow++;
      }
      col++;
      if (col > 3) { col = 0; row++; }
    }
    return map;
  }, [apps]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let scanOffset = 0;
    let dragging = false;
    let lastX = 0, lastY = 0;
    let offsetX = 0, offsetY = 0;
    const scale = zoomPct / 100;

    const resize = () => {
      canvas.width = canvas.parentElement?.clientWidth || 800;
      canvas.height = canvas.parentElement?.clientHeight || 600;
    };
    resize();
    window.addEventListener('resize', resize);

    const drawAppTab = (app: AppWindowGroup, sx: number, sy: number, r: number, isHover: boolean, isSel: boolean, isScanned: boolean) => {
      const color = appColor(app.appId);
      const isFocused = app.focused;
      ctx.save();
      ctx.globalAlpha = isScanned ? 1 : 0.3;

      // App tab (larger, like a browser tab)
      ctx.beginPath();
      ctx.roundRect?.(sx - r, sy - r * 0.85, r * 2, r * 1.7, r * 0.3);
      ctx.fillStyle = '#0b0f1a';
      ctx.fill();
      ctx.strokeStyle = isSel ? '#fff' : (isFocused ? color : '#334155');
      ctx.lineWidth = isSel ? 2.5 : (isHover ? 2 : 1.4);
      ctx.stroke();

      // Focus indicator dot
      if (isFocused) {
        ctx.beginPath();
        ctx.arc(sx - r * 0.85, sy - r * 0.85, r * 0.2, 0, Math.PI * 2);
        ctx.fillStyle = '#22d3ee';
        ctx.fill();
      }

      // App name
      ctx.fillStyle = '#e2e8f0';
      ctx.font = `600 ${Math.max(10, r * 0.6)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = app.appName.length > 22 ? app.appName.slice(0, 19) + '…' : app.appName;
      ctx.fillText(label, sx, sy + r * 0.05);

      // Window count badge
      ctx.fillStyle = color;
      ctx.font = `600 ${Math.max(9, r * 0.5)}px sans-serif`;
      ctx.fillText(`${app.windows.length}`, sx + r * 0.75, sy - r * 0.75);

      // App ID small
      ctx.font = `400 ${Math.max(8, r * 0.4)}px sans-serif`;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(app.appId.length > 18 ? app.appId.slice(0, 15) + '…' : app.appId, sx, sy + r * 0.55);

      ctx.restore();

      // Scan pulse
      if (isScanned && live) {
        const pulse = Math.sin((performance.now() - scanOffset) * 0.006) * 0.5 + 0.5;
        ctx.beginPath();
        ctx.arc(sx, sy, r * (1.35 + pulse * 0.8), 0, Math.PI * 2);
        ctx.strokeStyle = hexToRgba(color, 0.5 * pulse);
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    };

    const drawWindowTab = (w: { id: number; name: string; appId: string; focused: boolean }, sx: number, sy: number, r: number, isHover: boolean, isSel: boolean, isScanned: boolean) => {
      const color = appColor(w.appId);
      const isFocused = w.focused;
      ctx.save();
      ctx.globalAlpha = isScanned ? 1 : 0.3;

      ctx.beginPath();
      ctx.roundRect?.(sx - r * 0.85, sy - r * 0.8, r * 1.7, r * 1.5, r * 0.25);
      ctx.fillStyle = '#0b0f1a';
      ctx.fill();
      ctx.strokeStyle = isSel ? '#fff' : (isFocused ? color : '#334155');
      ctx.lineWidth = isSel ? 2 : (isHover ? 1.8 : 1.2);
      ctx.stroke();

      if (isFocused) {
        ctx.beginPath();
        ctx.arc(sx - r * 0.75, sy - r * 0.75, r * 0.16, 0, Math.PI * 2);
        ctx.fillStyle = '#22d3ee';
        ctx.fill();
      }

      ctx.fillStyle = '#e2e8f0';
      ctx.font = `500 ${Math.max(8, r * 0.5)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = w.name.length > 18 ? w.name.slice(0, 15) + '…' : w.name;
      ctx.fillText(label, sx, sy);

      ctx.restore();

      if (isScanned && live) {
        const pulse = Math.sin((performance.now() - scanOffset) * 0.006) * 0.5 + 0.5;
        ctx.beginPath();
        ctx.arc(sx, sy, r * (1.25 + pulse * 0.6), 0, Math.PI * 2);
        ctx.strokeStyle = hexToRgba(color, 0.4 * pulse);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    };

    const drawScanLine = () => {
      if (!live) return;
      scanOffset += scanSpeed * 2;
      const h = canvas.height;
      const y = (scanOffset % (h + 400)) - 200;
      ctx.save();
      const grad = ctx.createLinearGradient(0, y - 60, 0, y + 60);
      grad.addColorStop(0, 'rgba(34, 211, 238, 0)');
      grad.addColorStop(0.5, 'rgba(34, 211, 238, 0.35)');
      grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, y - 60, canvas.width, 120);
      ctx.restore();
    };

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawScanLine();

      // Connection lines: app -> its windows
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.8;
      ctx.globalAlpha = 0.3;
      for (const app of apps) {
        const ap = positions.get(`app:${app.appId}`);
        if (!ap) continue;
        for (const w of app.windows) {
          const wp = positions.get(`win:${w.id}`);
          if (!wp) continue;
          ctx.beginPath();
          ctx.moveTo(ap.x + canvas.width / 2 + offsetX, ap.y + canvas.height / 2 + offsetY);
          ctx.lineTo(wp.x + canvas.width / 2 + offsetX, wp.y + canvas.height / 2 + offsetY);
          ctx.stroke();
        }
      }

      // Draw windows first (behind apps)
      for (const app of apps) {
        for (const w of app.windows) {
          const p = positions.get(`win:${w.id}`);
          if (!p) continue;
          const sx = p.x + canvas.width / 2 + offsetX;
          const sy = p.y + canvas.height / 2 + offsetY;
          const r = 20 * scale;
          const isHover = hovered === `win:${w.id}`;
          const isSel = selectedWin === w.id;
          const isScanned = scannedIds.has(`win:${w.id}`) || !live;
          drawWindowTab(w, sx, sy, r, isHover, isSel, isScanned);
        }
      }

      // Draw app tabs (on top)
      for (const app of apps) {
        const p = positions.get(`app:${app.appId}`);
        if (!p) continue;
        const sx = p.x + canvas.width / 2 + offsetX;
        const sy = p.y + canvas.height / 2 + offsetY;
        const r = 28 * scale;
        const isHover = hovered === `app:${app.appId}`;
        const isSel = selectedApp === app.appId;
        const isScanned = scannedIds.has(`app:${app.appId}`) || !live;
        drawAppTab(app, sx, sy, r, isHover, isSel, isScanned);
      }

      raf = requestAnimationFrame(render);
    };

    const localPoint = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const pick = (x: number, y: number): { kind: 'app' | 'win'; id: string | number } | null => {
      let best: { kind: 'app' | 'win'; id: string | number } | null = null;
      let bestDist = Infinity;
      for (const app of apps) {
        const p = positions.get(`app:${app.appId}`);
        if (!p) continue;
        const sx = p.x + canvas.width / 2 + offsetX;
        const sy = p.y + canvas.height / 2 + offsetY;
        const dx = x - sx, dy = y - sy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const r = 38 * scale;
        if (dist <= r && dist < bestDist) { bestDist = dist; best = { kind: 'app', id: app.appId }; }
      }
      for (const app of apps) {
        for (const w of app.windows) {
          const p = positions.get(`win:${w.id}`);
          if (!p) continue;
          const sx = p.x + canvas.width / 2 + offsetX;
          const sy = p.y + canvas.height / 2 + offsetY;
          const dx = x - sx, dy = y - sy;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const r = 30 * scale;
          if (dist <= r && dist < bestDist) { bestDist = dist; best = { kind: 'win', id: w.id }; }
        }
      }
      return best;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      dragging = true;
      lastX = e.clientX; lastY = e.clientY;
      canvas.style.cursor = 'grabbing';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        offsetX += dx; offsetY += dy;
        return;
      }
      const pt = localPoint(e);
      const hit = pick(pt.x, pt.y);
      setHovered(hit ? (hit.kind === 'app' ? `app:${hit.id}` : `win:${hit.id}`) : null);
      canvas.style.cursor = hit ? 'pointer' : 'grab';
    };

    const onPointerUp = () => { dragging = false; canvas.style.cursor = 'grab'; };

    const onClick = (e: PointerEvent) => {
      const pt = localPoint(e);
      const hit = pick(pt.x, pt.y);
      if (!hit) return;
      if (hit.kind === 'app') {
        setSelectedApp(hit.id as string);
        setSelectedWin(null);
        onFocusApp?.(hit.id as string);
      } else {
        setSelectedWin(hit.id as number);
        const app = apps.find((a) => a.windows.some((w) => w.id === hit.id));
        const w = app?.windows.find((w) => w.id === hit.id);
        if (w) onFocusWindow?.(w.appId, w.name);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      setZoomPct((p) => Math.min(300, Math.max(50, p * delta)));
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('click', onClick);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    render();

    return () => {
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('wheel', onWheel);
      cancelAnimationFrame(raf);
    };
  }, [apps, positions, live, scanSpeed, selectedApp, selectedWin, hovered, zoomPct, onFocusWindow, onFocusApp]);

  useEffect(() => {
    if (!live) return;
    const interval = setInterval(() => {
      setScannedIds((prev) => {
        const next = new Set(prev);
        const all: string[] = [];
        for (const app of apps) {
          all.push(`app:${app.appId}`);
          for (const w of app.windows) all.push(`win:${w.id}`);
        }
        const unscanned = all.filter((id) => !prev.has(id));
        const batch = unscanned.slice(0, Math.max(1, scanSpeed * 2));
        for (const id of batch) next.add(id);
        if (next.size >= all.length) {
          setScannedIds(new Set());
        }
        return next;
      });
    }, 800);
    return () => clearInterval(interval);
  }, [live, scanSpeed, apps]);

  return (
    <div className="relative h-full w-full rounded-2xl border border-slate-800/80 bg-[#05070c] overflow-hidden flex flex-col">
      <div className="absolute inset-0 grid place-items-center text-xs text-slate-500 pointer-events-none">
        <span className="animate-pulse">Scanning software tabs…</span>
      </div>
      <div className="flex-1 relative">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full cursor-grab touch-none select-none"
          aria-label="3D software tabs visualization"
        />
      </div>
      <div className="absolute bottom-3 left-3 flex flex-wrap gap-2 text-xs">
        <button
          onClick={() => setLive((v) => !v)}
          className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 transition hover:border-emerald-500"
        >
          {live ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {live ? 'Pause' : 'Live'}
        </button>
        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-400">
          {zoomPct}%
        </span>
        <button
          onClick={() => setZoomPct((p) => Math.min(300, p + 25))}
          className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 hover:border-emerald-500"
          title="Zoom in"
        >
          <Maximize2 className="h-3 w-3" />
        </button>
        <button
          onClick={() => setZoomPct((p) => Math.max(50, p - 25))}
          className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 hover:border-emerald-500"
          title="Zoom out"
        >
          <Search className="h-3 w-3" />
        </button>
        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-400">
          speed {scanSpeed}x
        </span>
        <button
          onClick={() => setScanSpeed((s) => (s === 4 ? 1 : s + 1))}
          className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 hover:border-emerald-500"
          title="Scan speed"
        >
          <RefreshCw className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
