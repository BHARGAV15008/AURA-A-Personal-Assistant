'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Folder, FileText, Play, Pause, RefreshCw, Maximize2, Search, X, ChevronRight, ChevronDown } from 'lucide-react';

type FsNodeType = 'file' | 'directory' | 'symlink';

interface FsNode {
  name: string;
  absPath: string;
  relPath: string;
  type: FsNodeType;
  size: number;
  depth: number;
  extension: string | null;
  children?: FsNode[];
  scanned: boolean;
}

interface Pos { x: number; y: number; z: number }

const EXT_COLORS: Record<string, string> = {
  '.ts': '#3178c6', '.tsx': '#3178c6', '.js': '#f7df1e', '.jsx': '#f7df1e',
  '.json': '#292929', '.md': '#083fa1', '.html': '#e34c26', '.css': '#264de4',
  '.py': '#3776ab', '.sh': '#4d5a72', '.yaml': '#cb171e', '.yml': '#cb171e',
  '.toml': '#9c4222', '.ini': '#9c4222', '.log': '#94a3b8', '.gitignore': '#f05032',
  '.pdf': '#d32f2f', '.zip': '#2a6496', '.png': '#ff7f50', '.jpg': '#ff7f50',
  '.svg': '#ff9900', '.mp4': '#a333c8', '.mp3': '#a333c8',
};

function colorFor(node: FsNode): string {
  if (node.type === 'directory') return '#a78bfa';
  if (node.extension && EXT_COLORS[node.extension]) return EXT_COLORS[node.extension];
  return '#94a3b8';
}

function hexToRgba(hex: string, alpha: number): string {
  const m = hex.match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return `rgba(148,163,184,${alpha})`;
  const r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

interface Props {
  entries: FsNode[];
  onOpenFile?: (absPath: string) => void;
  onCreateFolder?: (parentAbsPath: string) => void;
  onDelete?: (absPath: string) => void;
}

export default function FileSystem3D({ entries, onOpenFile, onCreateFolder, onDelete }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [live, setLive] = useState(true);
  const [scanSpeed, setScanSpeed] = useState(2);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [scannedPaths, setScannedPaths] = useState<Set<string>>(new Set());
  const [zoomPct, setZoomPct] = useState(100);

  const flatNodes = useMemo(() => {
    const out: FsNode[] = [];
    const walk = (nodes: FsNode[], prefix = '') => {
      for (const n of nodes) {
        out.push({ ...n, relPath: prefix ? `${prefix}/${n.name}` : n.name });
        if (n.children && expanded.has(n.absPath)) {
          walk(n.children, n.relPath);
        }
      }
    };
    walk(entries);
    return out;
  }, [entries, expanded]);

  const positions = useMemo<Map<string, Pos>>(() => {
    const map = new Map<string, Pos>();
    let col = 0;
    let row = 0;
    const colWidth = 260;
    const rowHeight = 140;
    for (const n of flatNodes) {
      map.set(n.absPath, { x: col * colWidth - (flatNodes.length * colWidth) / 2, y: row * rowHeight - 200, z: n.depth * 60 });
      col++;
      if (col > 6) { col = 0; row++; }
    }
    return map;
  }, [flatNodes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    const last = performance.now();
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

    const drawNode = (n: FsNode, sx: number, sy: number, r: number, isHover: boolean, isSel: boolean, isScanned: boolean) => {
      const color = colorFor(n);
      const isDir = n.type === 'directory';
      ctx.save();
      ctx.globalAlpha = isScanned ? 1 : 0.35;

      // Node body
      ctx.beginPath();
      if (isDir) {
        ctx.roundRect?.(sx - r, sy - r, r * 2, r * 2, r * 0.35);
      } else {
        ctx.roundRect?.(sx - r, sy - r * 0.75, r * 2, r * 1.5, r * 0.25);
      }
      ctx.fillStyle = '#0b0f1a';
      ctx.fill();
      ctx.strokeStyle = isSel ? '#fff' : color;
      ctx.lineWidth = isSel ? 2.5 : (isHover ? 2 : 1.4);
      ctx.stroke();

      // Icon
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${r * 0.9}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isDir ? '📁' : (n.extension ? '📄' : '📎'), sx, sy - (isDir ? 0 : r * 0.15));

      // Label
      ctx.fillStyle = isScanned ? '#e2e8f0' : '#64748b';
      ctx.font = `600 ${Math.max(9, r * 0.55)}px sans-serif`;
      const label = n.name.length > 20 ? n.name.slice(0, 17) + '…' : n.name;
      ctx.fillText(label, sx, sy + (isDir ? r * 0.55 : r * 0.65));

      // Size for files
      if (!isDir && n.size > 0) {
        ctx.font = `400 ${Math.max(8, r * 0.4)}px sans-serif`;
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`${(n.size / 1024).toFixed(1)} KB`, sx, sy + (isDir ? r * 0.85 : r * 0.95));
      }

      ctx.restore();

      // Scan pulse ring
      if (isScanned && live) {
        const pulse = Math.sin((performance.now() - scanOffset) * 0.006) * 0.5 + 0.5;
        ctx.beginPath();
        ctx.arc(sx, sy, r * (1.2 + pulse * 0.6), 0, Math.PI * 2);
        ctx.strokeStyle = hexToRgba(color, 0.5 * pulse);
        ctx.lineWidth = 2;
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
      grad.addColorStop(0, 'rgba(168, 137, 250, 0)');
      grad.addColorStop(0.5, 'rgba(168, 137, 250, 0.35)');
      grad.addColorStop(1, 'rgba(168, 137, 250, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, y - 60, canvas.width, 120);
      ctx.restore();
    };

    const render = () => {
      const now = performance.now();
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Connection lines (parent -> child)
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.8;
      ctx.globalAlpha = 0.4;
      for (const n of flatNodes) {
        const p = positions.get(n.absPath);
        if (!p) continue;
        if (n.children && expanded.has(n.absPath)) {
          for (const c of n.children) {
            const cp = positions.get(c.absPath);
            if (!cp) continue;
            ctx.beginPath();
            ctx.moveTo(p.x + canvas.width / 2 + offsetX, p.y + canvas.height / 2 + offsetY);
            ctx.lineTo(cp.x + canvas.width / 2 + offsetX, cp.y + canvas.height / 2 + offsetY);
            ctx.stroke();
          }
        }
      }

      drawScanLine();

      // Nodes
      for (const n of flatNodes) {
        const p = positions.get(n.absPath);
        if (!p) continue;
        const sx = p.x + canvas.width / 2 + offsetX;
        const sy = p.y + canvas.height / 2 + offsetY;
        const r = 24 * scale;
        const isHover = hovered === n.absPath;
        const isSel = selected === n.absPath;
        const isScanned = scannedPaths.has(n.absPath) || !live;
        drawNode(n, sx, sy, r, isHover, isSel, isScanned);
      }

      raf = requestAnimationFrame(render);
    };

    const localPoint = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const pick = (x: number, y: number): FsNode | null => {
      let best: FsNode | null = null;
      let bestDist = Infinity;
      for (const n of flatNodes) {
        const p = positions.get(n.absPath);
        if (!p) continue;
        const sx = p.x + canvas.width / 2 + offsetX;
        const sy = p.y + canvas.height / 2 + offsetY;
        const dx = x - sx, dy = y - sy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const r = 34 * scale;
        if (dist <= r && dist < bestDist) { bestDist = dist; best = n; }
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
      setHovered(hit?.absPath ?? null);
      canvas.style.cursor = hit ? 'pointer' : 'grab';
    };

    const onPointerUp = () => { dragging = false; canvas.style.cursor = 'grab'; };

    const onClick = (e: PointerEvent) => {
      const pt = localPoint(e);
      const hit = pick(pt.x, pt.y);
      if (!hit) return;
      if (hit.type === 'directory') {
        setExpanded((prev) => {
          const next = new Set(prev);
          if (next.has(hit.absPath)) next.delete(hit.absPath);
          else next.add(hit.absPath);
          return next;
        });
      } else {
        setSelected(hit.absPath);
        onOpenFile?.(hit.absPath);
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
  }, [flatNodes, positions, live, scanSpeed, expanded, selected, hovered, zoomPct, onOpenFile]);

  // Auto-scan animation: mark nodes as scanned over time
  useEffect(() => {
    if (!live) return;
    const interval = setInterval(() => {
      setScannedPaths((prev) => {
        const next = new Set(prev);
        const unscanned = flatNodes.filter((n) => !prev.has(n.absPath));
        const batch = unscanned.slice(0, Math.max(1, scanSpeed * 2));
        for (const n of batch) next.add(n.absPath);
        if (next.size >= flatNodes.length) {
          setScannedPaths(new Set());
        }
        return next;
      });
    }, 800);
    return () => clearInterval(interval);
  }, [live, scanSpeed, flatNodes]);

  return (
    <div className="relative h-full w-full rounded-2xl border border-slate-800/80 bg-[#05070c] overflow-hidden flex flex-col">
      <div className="absolute inset-0 grid place-items-center text-xs text-slate-500 pointer-events-none">
        <span className="animate-pulse">Scanning file system…</span>
      </div>
      <div className="flex-1 relative">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full cursor-grab touch-none select-none"
          aria-label="3D file system visualization"
        />
      </div>
      <div className="absolute bottom-3 left-3 flex flex-wrap gap-2 text-xs">
        <button
          onClick={() => setLive((v) => !v)}
          className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 transition hover:border-indigo-500"
        >
          {live ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {live ? 'Pause' : 'Live'}
        </button>
        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-400">
          {zoomPct}%
        </span>
        <button
          onClick={() => setZoomPct((p) => Math.min(300, p + 25))}
          className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 hover:border-indigo-500"
          title="Zoom in"
        >
          <Maximize2 className="h-3 w-3" />
        </button>
        <button
          onClick={() => setZoomPct((p) => Math.max(50, p - 25))}
          className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 hover:border-indigo-500"
          title="Zoom out"
        >
          <Search className="h-3 w-3" />
        </button>
        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-400">
          speed {scanSpeed}x
        </span>
        <button
          onClick={() => setScanSpeed((s) => (s === 4 ? 1 : s + 1))}
          className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-200 hover:border-indigo-500"
          title="Scan speed"
        >
          <RefreshCw className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
