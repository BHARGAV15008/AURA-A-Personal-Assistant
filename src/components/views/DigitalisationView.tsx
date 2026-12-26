'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Database,
  FileScan,
  Monitor,
  ScanLine,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DigitalisedDoc } from '@/lib/types';

export default function DigitalisationView({ onRefreshStats }: { onRefreshStats: () => void }) {
  const [docs, setDocs] = useState<DigitalisedDoc[]>([]);
  const [selected, setSelected] = useState<DigitalisedDoc | null>(null);
  const [scanning, setScanning] = useState(false);
  const [indexOnUpload, setIndexOnUpload] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [rawText, setRawText] = useState('');
  const [rawFilename, setRawFilename] = useState('field-capture.md');

  // Camera / screen capture state
  const [captureMode, setCaptureMode] = useState<'camera' | 'screen' | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const loadDocs = async () => {
    const res = await fetch('/api/digitalisation/scan');
    if (res.ok) {
      const json = (await res.json()) as { docs: DigitalisedDoc[] };
      const list = json.docs || [];
      setDocs(list);
      if (!selected && list.length > 0) setSelected(list[0]);
    }
  };

  useEffect(() => {
    void loadDocs();
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const uploadFile = async (file: File) => {
    setScanning(true);
    setStatusMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('indexToKb', String(indexOnUpload));
      const res = await fetch('/api/digitalisation/scan', { method: 'POST', body: fd });
      const json = (await res.json()) as { doc?: DigitalisedDoc; error?: string };
      if (!res.ok || !json.doc) {
        setStatusMsg(json.error || 'Digitalisation scan failed.');
      } else {
        setSelected(json.doc);
        setStatusMsg(`Digitalised ${json.doc.filename} via ${json.doc.engine} (${json.doc.entities.length} entities).`);
        await loadDocs();
        onRefreshStats();
      }
    } finally {
      setScanning(false);
    }
  };

  const scanRawText = async () => {
    if (!rawText.trim()) return;
    setScanning(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/digitalisation/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: rawFilename || 'field-capture.md',
          mimeType: rawFilename.endsWith('.csv') ? 'text/csv' : 'text/markdown',
          text: rawText,
          indexToKb: indexOnUpload,
        }),
      });
      const json = (await res.json()) as { doc?: DigitalisedDoc; error?: string };
      if (res.ok && json.doc) {
        setSelected(json.doc);
        setRawText('');
        setStatusMsg(`Digitalised ${json.doc.filename} (${json.doc.entities.length} entities).`);
        await loadDocs();
        onRefreshStats();
      } else {
        setStatusMsg(json.error || 'Scan failed.');
      }
    } finally {
      setScanning(false);
    }
  };

  const startLiveCapture = async (mode: 'camera' | 'screen') => {
    stopLiveCapture();
    try {
      const stream =
        mode === 'camera'
          ? await navigator.mediaDevices.getUserMedia({ video: true })
          : await navigator.mediaDevices.getDisplayMedia({ video: true });
      streamRef.current = stream;
      setCaptureMode(mode);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setStatusMsg(`${mode === 'camera' ? 'Camera' : 'Screen'} capture permission denied or unavailable.`);
    }
  };

  const stopLiveCapture = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCaptureMode(null);
  };

  const captureAndScanFrame = async () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    stopLiveCapture();

    setScanning(true);
    try {
      const res = await fetch('/api/digitalisation/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: `${captureMode || 'frame'}-${Date.now()}.png`,
          mimeType: 'image/png',
          contentBase64: dataUrl,
          indexToKb: indexOnUpload,
        }),
      });
      const json = (await res.json()) as { doc?: DigitalisedDoc };
      if (res.ok && json.doc) {
        setSelected(json.doc);
        setStatusMsg(`Scanned live ${captureMode} frame (${json.doc.dimensions?.width}x${json.doc.dimensions?.height}).`);
        await loadDocs();
        onRefreshStats();
      }
    } finally {
      setScanning(false);
    }
  };

  const indexToKbNow = async (docId: string) => {
    const res = await fetch('/api/digitalisation/scan', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: docId }),
    });
    if (res.ok) {
      setStatusMsg('Indexed digitalised artifact into Knowledge Base.');
      await loadDocs();
      onRefreshStats();
    }
  };

  const saveEntityToMemory = async (kind: string, value: string) => {
    await fetch('/api/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'fact',
        content: `Digitalised ${kind}: ${value}`,
        provenance: `scan:${selected?.filename || 'artifact'}`,
      }),
    });
    setStatusMsg(`Saved "${value}" to Living Memory.`);
    onRefreshStats();
  };

  return (
    <div className="space-y-6">
      <div className="glass-elevated rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Document &amp; Vision Digitalisation Scanner</h3>
            <p className="text-xs text-slate-400">
              Scan PDFs, images, CSVs, logs, or live camera/screen frames into structured entities, byte
              spectra, and RAG knowledge chunks.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={indexOnUpload}
              onChange={(e) => setIndexOnUpload(e.target.checked)}
            />
            Auto-index to Knowledge Base
          </label>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-indigo-500/40 bg-slate-900/60 p-6 text-center transition hover:border-indigo-400 hover:bg-slate-900">
              <Upload className="h-6 w-6 text-indigo-400" />
              <span className="mt-2 text-xs font-medium text-white">
                {scanning ? 'Scanning artifact...' : 'Drop or select PDF, PNG, JPG, SVG, CSV, MD, or binary'}
              </span>
              <span className="mt-1 text-[11px] text-slate-400">
                Uses local pdftotext/pdfinfo, binary header inspector, and GLM-4.5V when configured
              </span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadFile(f);
                }}
              />
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => void startLiveCapture('camera')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:border-indigo-500/50"
              >
                <Camera className="h-3.5 w-3.5 text-cyan-400" />
                Camera Capture
              </button>
              <button
                onClick={() => void startLiveCapture('screen')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:border-indigo-500/50"
              >
                <Monitor className="h-3.5 w-3.5 text-indigo-400" />
                Screen Frame Scan
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex gap-2">
              <input
                value={rawFilename}
                onChange={(e) => setRawFilename(e.target.value)}
                placeholder="Filename (e.g. receipt.csv or notes.md)"
                className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
              />
              <button
                onClick={() => void scanRawText()}
                disabled={scanning || !rawText.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <ScanLine className="h-3.5 w-3.5" />
                Digitalise Text
              </button>
            </div>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={4}
              placeholder="Paste unstructured notes, CSV rows, invoices, or logs to extract entities..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-200"
            />
          </div>
        </div>

        {captureMode && (
          <div className="rounded-2xl border border-cyan-500/40 bg-slate-950 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-cyan-300">
              <span>Live {captureMode} preview active (privacy shutter open)</span>
              <div className="flex gap-2">
                <button
                  onClick={() => void captureAndScanFrame()}
                  className="rounded-lg bg-cyan-600 px-3 py-1 font-medium text-white"
                >
                  Capture &amp; Scan Frame
                </button>
                <button
                  onClick={stopLiveCapture}
                  className="rounded-lg bg-slate-800 px-3 py-1 text-slate-300"
                >
                  Stop
                </button>
              </div>
            </div>
            <video ref={videoRef} className="max-h-56 w-full rounded-xl bg-black object-contain" muted />
          </div>
        )}

        {statusMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            {statusMsg}
          </div>
        )}
      </div>

      {/* Scan Inspection & Visualisation */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="glass-panel rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-white">Scanned Artifacts ({docs.length})</h4>
            <FileScan className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {docs.length === 0 ? (
              <p className="text-xs text-slate-500">No digitalised artifacts yet.</p>
            ) : (
              docs.map((d) => (
                <div
                  key={d.id}
                  onClick={() => setSelected(d)}
                  className={`cursor-pointer rounded-xl border p-3 text-xs transition ${
                    selected?.id === d.id
                      ? 'border-indigo-500 bg-indigo-500/15'
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-white">{d.filename}</span>
                    <button
                      onClick={async (e) => {
                        e.stopPropagation();
                        await fetch(`/api/digitalisation/scan?id=${d.id}`, { method: 'DELETE' });
                        if (selected?.id === d.id) setSelected(null);
                        await loadDocs();
                        onRefreshStats();
                      }}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {d.magicSignature} &middot; {d.entities.length} entities
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="glass-elevated rounded-2xl p-5 lg:col-span-2 space-y-4">
          {!selected ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              Select or upload an artifact to inspect its digitalised structure and byte spectrum.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-white">{selected.filename}</h4>
                  <p className="text-[11px] text-slate-400">
                    {selected.magicSignature} &middot; Engine: {selected.engine} &middot; Entropy:{' '}
                    {selected.entropy} bits/byte
                    {selected.dimensions ? ` · ${selected.dimensions.width}x${selected.dimensions.height}px` : ''}
                    {selected.pageCount ? ` · ${selected.pageCount} page(s)` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    {selected.badge}
                  </span>
                  {!selected.indexedKbDocId ? (
                    <button
                      onClick={() => void indexToKbNow(selected.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-cyan-500"
                    >
                      <Database className="h-3 w-3" />
                      Index to KB
                    </button>
                  ) : (
                    <span className="rounded-lg bg-cyan-500/15 px-2.5 py-1 text-[11px] text-cyan-300">
                      Indexed in KB
                    </span>
                  )}
                </div>
              </div>

              {/* 16-bin Byte Spectrum SVG */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
                  <span>Byte-Nibble Distribution Spectrum (0x00 .. 0xFF)</span>
                  <span className="font-mono">SHA-256: {selected.sha256.slice(0, 16)}...</span>
                </div>
                <svg viewBox="0 0 320 56" className="h-14 w-full">
                  {selected.histogram.map((val, idx) => {
                    const h = Math.max(3, Math.round(val * 44));
                    return (
                      <rect
                        key={idx}
                        x={idx * 20 + 2}
                        y={50 - h}
                        width={14}
                        height={h}
                        rx={3}
                        fill={selected.entropy > 7 ? '#f59e0b' : '#6366f1'}
                        fillOpacity={0.8}
                      />
                    );
                  })}
                </svg>
              </div>

              {/* Extracted Entities */}
              <div>
                <p className="mb-2 text-xs font-semibold text-slate-300">
                  Extracted Structured Entities ({selected.entities.length})
                </p>
                {selected.entities.length === 0 ? (
                  <p className="text-xs text-slate-500">No structured entities detected.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {selected.entities.map((ent, idx) => (
                      <button
                        key={`${ent.kind}-${idx}`}
                        onClick={() => void saveEntityToMemory(ent.kind, ent.value)}
                        title="Click to save to Living Memory"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:border-indigo-500"
                      >
                        <Sparkles className="h-3 w-3 text-indigo-400" />
                        <span className="uppercase text-[10px] text-indigo-300">{ent.kind}:</span>
                        <span className="max-w-xs truncate">{ent.value}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <pre className="max-h-56 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300 whitespace-pre-wrap">
                {selected.extractedText}
              </pre>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
