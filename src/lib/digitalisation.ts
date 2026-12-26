import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { getDb } from './db';
import { ingestKbDocument } from './rag';
import type { DigitalisedDoc, DigitalisedEntity, ExecutionBadge } from './types';

const execFileAsync = promisify(execFile);

export function detectMagicSignature(buf: Buffer, filename = ''): string {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'PNG image (89 50 4E 47)';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'JPEG image (FF D8 FF)';
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return 'WebP image (RIFF/WEBP)';
  }
  if (buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-') {
    return `PDF document (${buf.toString('ascii', 0, 8).replace(/[^\x20-\x7e]/g, '')})`;
  }
  if (buf.length >= 4 && buf.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))) {
    return 'ELF executable (7F 45 4C 46)';
  }
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05)) {
    return filename.endsWith('.docx') ? 'DOCX / OpenXML archive (PK)' : 'ZIP archive (50 4B)';
  }
  if (buf.length >= 16 && buf.toString('ascii', 0, 15) === 'SQLite format 3') {
    return 'SQLite 3 database';
  }
  const head = buf.subarray(0, Math.min(256, buf.length)).toString('utf8');
  if (head.trimStart().startsWith('<svg')) return 'SVG vector graphic';
  if (head.trimStart().startsWith('{') || head.trimStart().startsWith('[')) return 'JSON structured text';

  let printable = 0;
  const sampleLen = Math.min(buf.length, 512);
  for (let i = 0; i < sampleLen; i++) {
    const b = buf[i];
    if ((b >= 32 && b <= 126) || b === 9 || b === 10 || b === 13) printable++;
  }
  if (sampleLen > 0 && printable / sampleLen >= 0.85) {
    return 'UTF-8 / ASCII plain text';
  }
  return 'Binary artifact';
}

export function computeByteStats(buf: Buffer): { entropy: number; histogram: number[] } {
  if (buf.length === 0) {
    return { entropy: 0, histogram: new Array(16).fill(0) };
  }
  const counts = new Uint32Array(256);
  const bins = new Array<number>(16).fill(0);
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    counts[b]++;
    bins[b >> 4]++;
  }
  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    if (counts[i] === 0) continue;
    const p = counts[i] / buf.length;
    entropy -= p * Math.log2(p);
  }
  const maxBin = Math.max(...bins, 1);
  const histogram = bins.map((v) => Number((v / maxBin).toFixed(4)));
  return { entropy: Number(entropy.toFixed(4)), histogram };
}

export function parseImageDimensions(buf: Buffer): { width: number; height: number } | null {
  // PNG IHDR
  if (buf.length >= 24 && buf.toString('ascii', 12, 16) === 'IHDR') {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }
  // JPEG SOF0/SOF2
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker === 0xc0 || marker === 0xc2) {
        return {
          height: buf.readUInt16BE(i + 5),
          width: buf.readUInt16BE(i + 7),
        };
      }
      if (len < 2) break;
      i += 2 + len;
    }
  }
  return null;
}

export function extractEntities(text: string): DigitalisedEntity[] {
  const seen = new Set<string>();
  const out: DigitalisedEntity[] = [];

  const push = (kind: DigitalisedEntity['kind'], value: string) => {
    const clean = value.trim();
    if (!clean) return;
    const key = `${kind}:${clean.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ kind, value: clean });
  };

  for (const m of text.matchAll(/^#{1,4}\s+(.+)$/gm)) push('heading', m[1]);
  for (const m of text.matchAll(/\bhttps?:\/\/[^\s<>"')]+/gi)) push('url', m[0]);
  for (const m of text.matchAll(/\b(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?\b/g)) push('ip', m[0]);
  for (const m of text.matchAll(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g)) push('email', m[0]);
  for (const m of text.matchAll(/\bCVE-\d{4}-\d{4,}\b/gi)) push('cve', m[0].toUpperCase());
  for (const m of text.matchAll(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\b/gi)) {
    push('date', m[0]);
  }
  for (const m of text.matchAll(/(?:₹|Rs\.?|USD|\$)\s?[0-9][0-9,]*(?:\.\d{1,2})?/gi)) {
    push('amount', m[0]);
  }

  return out.slice(0, 60);
}

async function tryVisionGlm(buf: Buffer, mimeType: string, filename: string): Promise<string | null> {
  const apiKey = process.env.GLM_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.z.ai/api/paas/v4';
  const model = process.env.GLM_VISION_MODEL || 'glm-4.5v';

  try {
    const b64 = buf.toString('base64');
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: `Digitalise this image (${filename}): transcribe any visible text cleanly in Markdown and summarize key structured fields.`,
              },
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType};base64,${b64}` },
              },
            ],
          },
        ],
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return json.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

async function extractPdfReal(buf: Buffer): Promise<{ text: string; pageCount: number | null; engine: string }> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aura-pdf-'));
  const pdfPath = path.join(tmpDir, 'doc.pdf');
  try {
    await fs.writeFile(pdfPath, buf);
    let pageCount: number | null = null;
    try {
      const { stdout: infoOut } = await execFileAsync('pdfinfo', [pdfPath], { timeout: 6000 });
      const m = infoOut.match(/Pages:\s+(\d+)/i);
      if (m?.[1]) pageCount = Number(m[1]);
    } catch {
      // pdfinfo optional
    }

    try {
      const { stdout: txtOut } = await execFileAsync('pdftotext', ['-layout', pdfPath, '-'], {
        timeout: 10000,
        maxBuffer: 4 * 1024 * 1024,
      });
      return {
        text: txtOut.trim() || '(PDF parsed cleanly, no embedded text layer found — scanned image PDF)',
        pageCount,
        engine: 'pdftotext + pdfinfo',
      };
    } catch {
      // Fallback: extract printable ASCII segments from PDF stream
      const raw = buf.toString('latin1');
      const matches = [...raw.matchAll(/\(([^()]{3,120})\)/g)].map((m) => m[1]).slice(0, 120);
      return {
        text: matches.join('\n') || 'Binary PDF stream (install pdftotext for full extraction).',
        pageCount,
        engine: 'js-pdf-stream-fallback',
      };
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function digitaliseArtifact(input: {
  filename: string;
  mimeType: string;
  buffer: Buffer;
  indexToKb?: boolean;
}): Promise<DigitalisedDoc> {
  const { filename, mimeType, buffer } = input;
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const magicSignature = detectMagicSignature(buffer, filename);
  const { entropy, histogram } = computeByteStats(buffer);
  const dimensions = parseImageDimensions(buffer);

  let pageCount: number | null = null;
  let extractedText = '';
  let engine = 'aura-digitaliser';
  const badge: ExecutionBadge = 'REAL';

  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf') || magicSignature.startsWith('PDF')) {
    const pdf = await extractPdfReal(buffer);
    extractedText = pdf.text;
    pageCount = pdf.pageCount;
    engine = pdf.engine;
  } else if (
    mimeType.startsWith('image/') ||
    magicSignature.includes('image')
  ) {
    const visionText = await tryVisionGlm(buffer, mimeType || 'image/png', filename);
    if (visionText) {
      extractedText = visionText;
      engine = process.env.GLM_VISION_MODEL || 'glm-4.5v';
    } else {
      // Extract real image binary metadata + embedded PNG text chunks / printable strings
      const asciiChunks = [...buffer.toString('latin1').matchAll(/[A-Za-z0-9_.:/@-]{5,80}/g)]
        .map((m) => m[0])
        .filter((s) => !/^(IHDR|IDAT|IEND|sRGB|gAMA|pHYs)$/.test(s))
        .slice(0, 40);
      extractedText = [
        `# Visual Artifact Scan: ${filename}`,
        `- Signature: ${magicSignature}`,
        dimensions ? `- Dimensions: ${dimensions.width} x ${dimensions.height} px` : '- Dimensions: unknown',
        `- SHA-256: ${sha256}`,
        `- Shannon Entropy: ${entropy} bits/byte`,
        asciiChunks.length > 0 ? `- Embedded strings/metadata: ${asciiChunks.join(', ')}` : '- No embedded ASCII metadata strings.',
        '- OCR / Vision Note: Set GLM_API_KEY (GLM-4.5V) for full semantic OCR transcription.',
      ].join('\n');
      engine = 'binary-image-inspector';
    }
  } else if (
    magicSignature.includes('text') ||
    magicSignature.includes('JSON') ||
    magicSignature.includes('SVG') ||
    lower.endsWith('.md') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.csv') ||
    lower.endsWith('.json') ||
    lower.endsWith('.log')
  ) {
    const rawText = buffer.toString('utf8').trim();
    if (lower.endsWith('.csv')) {
      const lines = rawText.split(/\r?\n/).filter(Boolean);
      const headers = lines[0]?.split(',').map((h) => h.trim()) || [];
      extractedText = [
        `# Digitalised CSV: ${filename} (${Math.max(0, lines.length - 1)} row(s))`,
        headers.length > 0 ? `Columns: ${headers.join(' | ')}` : '',
        '',
        ...lines.slice(0, 80),
      ]
        .filter(Boolean)
        .join('\n');
      engine = 'csv-structured-parser';
    } else {
      extractedText = rawText;
      engine = 'utf8-text-parser';
    }
  } else {
    const asciiStrings = [...buffer.toString('latin1').matchAll(/[\x20-\x7e]{5,120}/g)]
      .map((m) => m[0])
      .slice(0, 80);
    extractedText = [
      `# Binary Artifact Inspection: ${filename}`,
      `- Magic: ${magicSignature}`,
      `- SHA-256: ${sha256}`,
      `- Shannon Entropy: ${entropy} bits/byte`,
      '',
      '## Printable Strings (top 80)',
      ...asciiStrings,
    ].join('\n');
    engine = 'binary-strings-inspector';
  }

  const entities = extractEntities(extractedText);
  let indexedKbDocId: string | null = null;

  if (input.indexToKb && extractedText.trim()) {
    const kbName = lower.endsWith('.md') || lower.endsWith('.txt') ? filename : `${filename}.digitalised.md`;
    const kbRes = ingestKbDocument(kbName, extractedText);
    indexedKbDocId = kbRes.docId;
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const db = getDb();
  db.prepare(
    `INSERT INTO digitalised_docs
      (id, filename, mime_type, size_bytes, sha256, magic_signature, entropy, histogram_json, dimensions_json, page_count, extracted_text, entities_json, badge, engine, indexed_kb_doc_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    filename,
    mimeType || 'application/octet-stream',
    buffer.length,
    sha256,
    magicSignature,
    entropy,
    JSON.stringify(histogram),
    dimensions ? JSON.stringify(dimensions) : null,
    pageCount,
    extractedText.slice(0, 120_000),
    JSON.stringify(entities),
    badge,
    engine,
    indexedKbDocId,
    createdAt
  );

  return {
    id,
    filename,
    mimeType: mimeType || 'application/octet-stream',
    sizeBytes: buffer.length,
    sha256,
    magicSignature,
    entropy,
    histogram,
    dimensions,
    pageCount,
    extractedText: extractedText.slice(0, 120_000),
    entities,
    badge,
    engine,
    indexedKbDocId,
    createdAt,
  };
}

function mapDocRow(r: {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  magic_signature: string;
  entropy: number;
  histogram_json: string;
  dimensions_json: string | null;
  page_count: number | null;
  extracted_text: string;
  entities_json: string;
  badge: ExecutionBadge;
  engine: string;
  indexed_kb_doc_id: string | null;
  created_at: string;
}): DigitalisedDoc {
  return {
    id: r.id,
    filename: r.filename,
    mimeType: r.mime_type,
    sizeBytes: r.size_bytes,
    sha256: r.sha256,
    magicSignature: r.magic_signature,
    entropy: r.entropy,
    histogram: JSON.parse(r.histogram_json),
    dimensions: r.dimensions_json ? JSON.parse(r.dimensions_json) : null,
    pageCount: r.page_count,
    extractedText: r.extracted_text,
    entities: JSON.parse(r.entities_json),
    badge: r.badge,
    engine: r.engine,
    indexedKbDocId: r.indexed_kb_doc_id,
    createdAt: r.created_at,
  };
}

export function listDigitalisedDocs(): DigitalisedDoc[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM digitalised_docs ORDER BY created_at DESC LIMIT 40').all() as Array<
    Parameters<typeof mapDocRow>[0]
  >;
  return rows.map(mapDocRow);
}

export function getDigitalisedDoc(id: string): DigitalisedDoc | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM digitalised_docs WHERE id = ?').get(id) as
    | Parameters<typeof mapDocRow>[0]
    | undefined;
  return row ? mapDocRow(row) : null;
}

export function indexDigitalisedToKb(id: string): { kbDocId: string; chunks: number } | null {
  const doc = getDigitalisedDoc(id);
  if (!doc) return null;
  const lower = doc.filename.toLowerCase();
  const kbName = lower.endsWith('.md') || lower.endsWith('.txt') ? doc.filename : `${doc.filename}.digitalised.md`;
  const res = ingestKbDocument(kbName, doc.extractedText);
  const db = getDb();
  db.prepare('UPDATE digitalised_docs SET indexed_kb_doc_id = ? WHERE id = ?').run(res.docId, id);
  return { kbDocId: res.docId, chunks: res.chunks };
}

export function deleteDigitalisedDoc(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM digitalised_docs WHERE id = ?').run(id);
  return res.changes > 0;
}
