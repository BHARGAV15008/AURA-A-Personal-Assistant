'use client';

import { useEffect, useState } from 'react';
import { BookOpen, FilePlus2, Search, Trash2 } from 'lucide-react';
import type { KbDocument, KbSearchHit } from '@/lib/types';

export default function KnowledgeView({ onRefreshStats }: { onRefreshStats: () => void }) {
  const [docs, setDocs] = useState<KbDocument[]>([]);
  const [filename, setFilename] = useState('notes.md');
  const [noteText, setNoteText] = useState('');
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<KbSearchHit[]>([]);
  const [fallbackMessage, setFallbackMessage] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadDocs = async () => {
    const res = await fetch('/api/kb/documents');
    if (res.ok) {
      const json = (await res.json()) as { documents: KbDocument[] };
      setDocs(json.documents || []);
    }
  };

  useEffect(() => {
    void loadDocs();
  }, []);

  const uploadFile = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/kb/documents', { method: 'POST', body: fd });
    const json = (await res.json()) as { docId?: string; chunks?: number; error?: string };
    if (!res.ok) {
      setStatusMsg(json.error || 'Upload failed.');
      return;
    }
    setStatusMsg(`Indexed ${file.name} into ${json.chunks} chunk(s).`);
    await loadDocs();
    onRefreshStats();
  };

  const ingestNote = async () => {
    if (!filename.trim() || !noteText.trim()) return;
    const res = await fetch('/api/kb/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, content: noteText }),
    });
    const json = (await res.json()) as { chunks?: number; error?: string };
    if (!res.ok) {
      setStatusMsg(json.error || 'Failed to ingest note.');
      return;
    }
    setNoteText('');
    setStatusMsg(`Indexed ${filename} (${json.chunks} chunk(s)).`);
    await loadDocs();
    onRefreshStats();
  };

  const runSearch = async () => {
    if (!query.trim()) return;
    const res = await fetch('/api/kb/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, topK: 4 }),
    });
    if (res.ok) {
      const json = (await res.json()) as { hits: KbSearchHit[]; fallbackMessage: string | null };
      setHits(json.hits || []);
      setFallbackMessage(json.fallbackMessage);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="glass-elevated rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Ingest Personal Documents</h3>
              <p className="text-xs text-slate-400">
                Heading-aware 800-char chunking (120-char overlap) with BM25-lite + phrase boost.
              </p>
            </div>
            <FilePlus2 className="h-4 w-4 text-indigo-400" />
          </div>

          <label className="flex cursor-pointer items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900/50 p-4 text-xs text-slate-300 hover:border-indigo-500/60">
            <span>Upload .md or .txt file</span>
            <input
              type="file"
              accept=".md,.txt,.markdown"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadFile(f);
              }}
            />
          </label>

          <div className="space-y-2">
            <input
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              placeholder="Filename (e.g. invoices-nov.md)"
              className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={4}
              placeholder="# Heading&#10;Paste markdown or text notes here..."
              className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <button
              onClick={() => void ingestNote()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Index Markdown Note
            </button>
          </div>
          {statusMsg && <p className="text-xs text-emerald-300">{statusMsg}</p>}
        </div>

        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Grounded Retrieval Test</h3>
              <p className="text-xs text-slate-400">
                Low-confidence queries return an honest fallback instead of hallucinated claims.
              </p>
            </div>
            <Search className="h-4 w-4 text-cyan-400" />
          </div>

          <div className="flex gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search your knowledge base..."
              className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <button
              onClick={() => void runSearch()}
              className="rounded-xl bg-cyan-600 px-4 py-2 text-xs font-medium text-white hover:bg-cyan-500"
            >
              Search
            </button>
          </div>

          {fallbackMessage && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              {fallbackMessage}
            </div>
          )}

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {hits.map((h) => (
              <div key={h.chunkId} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs">
                <div className="flex items-center justify-between text-cyan-300 font-medium">
                  <span>from your notes: {h.filename}</span>
                  <span>score {h.score}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-slate-300">{h.chunkText}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Indexed Documents ({docs.length})</h3>
          <BookOpen className="h-4 w-4 text-slate-400" />
        </div>
        <div className="mt-3 space-y-2">
          {docs.length === 0 ? (
            <p className="text-xs text-slate-500">No documents uploaded yet.</p>
          ) : (
            docs.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-medium text-white">{d.filename}</span>
                  <span className="ml-3 text-slate-400">
                    {d.chunkCount} chunk(s) &middot; {d.sizeBytes} bytes
                  </span>
                </div>
                <button
                  onClick={async () => {
                    await fetch(`/api/kb/documents?id=${d.id}`, { method: 'DELETE' });
                    await loadDocs();
                    onRefreshStats();
                  }}
                  className="rounded-lg p-1 text-slate-500 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
