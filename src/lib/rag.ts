import crypto from 'node:crypto';
import { getDb } from './db';
import type { KbDocument, KbSearchHit } from './types';

const CHUNK_SIZE = 800;
const CHUNK_OVERLAP = 120;
const SCORE_FLOOR = 0.12;

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_\-./]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

export function chunkTextHeadingAware(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const sections = normalized.split(/(?=^#{1,6}\s)/m);
  const chunks: string[] = [];

  for (const section of sections) {
    const cleanSection = section.trim();
    if (!cleanSection) continue;
    if (cleanSection.length <= CHUNK_SIZE) {
      chunks.push(cleanSection);
      continue;
    }

    let start = 0;
    while (start < cleanSection.length) {
      let end = Math.min(start + CHUNK_SIZE, cleanSection.length);
      if (end < cleanSection.length) {
        const newlineBreak = cleanSection.lastIndexOf('\n', end);
        const spaceBreak = cleanSection.lastIndexOf(' ', end);
        if (newlineBreak > start + CHUNK_SIZE * 0.5) {
          end = newlineBreak;
        } else if (spaceBreak > start + CHUNK_SIZE * 0.5) {
          end = spaceBreak;
        }
      }
      const piece = cleanSection.slice(start, end).trim();
      if (piece) chunks.push(piece);
      if (end >= cleanSection.length) break;
      start = Math.max(start + 1, end - CHUNK_OVERLAP);
    }
  }

  return chunks;
}

export function ingestKbDocument(filename: string, content: string): { docId: string; chunks: number } {
  const db = getDb();
  const docId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const chunks = chunkTextHeadingAware(content);
  const sizeBytes = Buffer.byteLength(content, 'utf8');

  db.prepare(
    'INSERT INTO kb_documents (id, filename, size_bytes, chunk_count, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(docId, filename, sizeBytes, chunks.length, createdAt);

  const insertChunk = db.prepare(
    'INSERT INTO kb_chunks (id, doc_id, filename, chunk_index, chunk_text, terms_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );

  chunks.forEach((chunkText, idx) => {
    const terms = tokenize(chunkText);
    insertChunk.run(crypto.randomUUID(), docId, filename, idx, chunkText, JSON.stringify(terms), createdAt);
  });

  return { docId, chunks: chunks.length };
}

export function listKbDocuments(): KbDocument[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, filename, size_bytes, chunk_count, created_at FROM kb_documents ORDER BY created_at DESC')
    .all() as Array<{
    id: string;
    filename: string;
    size_bytes: number;
    chunk_count: number;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    filename: r.filename,
    sizeBytes: r.size_bytes,
    chunkCount: r.chunk_count,
    createdAt: r.created_at,
  }));
}

export function deleteKbDocument(docId: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM kb_documents WHERE id = ?').run(docId);
  return res.changes > 0;
}

export function searchKb(query: string, topK = 4): KbSearchHit[] {
  const db = getDb();
  const qTerms = tokenize(query);
  if (qTerms.length === 0) return [];

  const rows = db
    .prepare('SELECT id, doc_id, filename, chunk_text, terms_json FROM kb_chunks')
    .all() as Array<{
    id: string;
    doc_id: string;
    filename: string;
    chunk_text: string;
    terms_json: string;
  }>;

  if (rows.length === 0) return [];

  // Compute document frequency for BM25-lite IDF
  const df = new Map<string, number>();
  const parsed = rows.map((r) => {
    const terms: string[] = JSON.parse(r.terms_json);
    const unique = new Set(terms);
    for (const t of unique) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
    return { ...r, terms };
  });

  const N = parsed.length;
  const avgLen = parsed.reduce((acc, r) => acc + r.terms.length, 0) / Math.max(1, N);
  const k1 = 1.2;
  const b = 0.75;

  const scored: KbSearchHit[] = [];
  const queryLower = query.toLowerCase().trim();

  for (const row of parsed) {
    const tfMap = new Map<string, number>();
    for (const t of row.terms) {
      tfMap.set(t, (tfMap.get(t) ?? 0) + 1);
    }

    let bm25 = 0;
    for (const qt of qTerms) {
      const tf = tfMap.get(qt) ?? 0;
      if (tf === 0) continue;
      const nq = df.get(qt) ?? 0;
      const idf = Math.log(1 + (N - nq + 0.5) / (nq + 0.5));
      const norm = tf + k1 * (1 - b + b * (row.terms.length / Math.max(1, avgLen)));
      bm25 += idf * ((tf * (k1 + 1)) / norm);
    }

    // Exact phrase boost
    const phraseBoost = row.chunk_text.toLowerCase().includes(queryLower) ? 0.5 : 0;
    // Normalize score to 0..1 range
    const rawScore = bm25 / Math.max(1, qTerms.length * 1.4) + phraseBoost;
    const score = Math.min(1, Number(rawScore.toFixed(4)));

    if (score >= SCORE_FLOOR) {
      scored.push({
        chunkId: row.id,
        docId: row.doc_id,
        filename: row.filename,
        chunkText: row.chunk_text,
        score,
      });
    }
  }

  scored.sort((a, bHit) => bHit.score - a.score);
  return scored.slice(0, topK);
}
