import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeByteStats,
  deleteDigitalisedDoc,
  detectMagicSignature,
  digitaliseArtifact,
  extractEntities,
  indexDigitalisedToKb,
  listDigitalisedDocs,
  parseImageDimensions,
} from '../src/lib/digitalisation';
import { deleteKbDocument, searchKb } from '../src/lib/rag';

function makeMinimalPng(width: number, height: number): Buffer {
  const buf = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12);
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

describe('Digitalisation, Vision & Scanning Suite', () => {
  it('detects magic signatures, image dimensions, entropy, and structured entities', () => {
    const png = makeMinimalPng(1920, 1080);
    expect(detectMagicSignature(png, 'shot.png')).toContain('PNG image');
    expect(parseImageDimensions(png)).toEqual({ width: 1920, height: 1080 });

    const stats = computeByteStats(Buffer.from('aaaaaaaaaaaaaaaaaaaa', 'utf8'));
    expect(stats.entropy).toBe(0);
    expect(stats.histogram.length).toBe(16);

    const sample = '# Audit Memo\nDate: 2026-12-17\nHost: 10.10.1.5\nRef: CVE-2024-3094\nContact: sec@example.com\nAmount: ₹14,500\nLink: https://example.com/advisory';
    const ents = extractEntities(sample);
    expect(ents.some((e) => e.kind === 'heading')).toBe(true);
    expect(ents.some((e) => e.kind === 'cve' && e.value === 'CVE-2024-3094')).toBe(true);
    expect(ents.some((e) => e.kind === 'ip' && e.value === '10.10.1.5')).toBe(true);
    expect(ents.some((e) => e.kind === 'email' && e.value === 'sec@example.com')).toBe(true);
    expect(ents.some((e) => e.kind === 'url')).toBe(true);
    expect(ents.some((e) => e.kind === 'amount')).toBe(true);
  });

  it('digitalises PNG and CSV artifacts and indexes into Knowledge Base', async () => {
    const pngDoc = await digitaliseArtifact({
      filename: 'diagram-scan.png',
      mimeType: 'image/png',
      buffer: makeMinimalPng(800, 600),
    });
    expect(pngDoc.dimensions).toEqual({ width: 800, height: 600 });
    expect(pngDoc.badge).toBe('REAL');

    const csvDoc = await digitaliseArtifact({
      filename: 'ledger.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('client,invoice,amount\nStudio North,INV-901,Rs 45000\n', 'utf8'),
      indexToKb: true,
    });
    expect(csvDoc.indexedKbDocId).not.toBeNull();
    const hits = searchKb('INV-901 Studio North', 4);
    expect(hits.length).toBeGreaterThan(0);

    const reindex = indexDigitalisedToKb(pngDoc.id);
    expect(reindex).not.toBeNull();

    expect(listDigitalisedDocs().length).toBeGreaterThan(0);
    expect(deleteDigitalisedDoc(pngDoc.id)).toBe(true);
    expect(deleteDigitalisedDoc(csvDoc.id)).toBe(true);
    if (csvDoc.indexedKbDocId) deleteKbDocument(csvDoc.indexedKbDocId);
    if (reindex?.kbDocId) deleteKbDocument(reindex.kbDocId);
  });

  it('extracts real text and page count from workspace PDF when present', async () => {
    const pdfPath = path.join(process.cwd(), '01_AURA_Project_Proposal.pdf');
    if (!fs.existsSync(pdfPath)) return;
    const buf = fs.readFileSync(pdfPath);
    const pdfDoc = await digitaliseArtifact({
      filename: '01_AURA_Project_Proposal.pdf',
      mimeType: 'application/pdf',
      buffer: buf,
    });
    expect(pdfDoc.magicSignature).toContain('PDF document');
    expect(pdfDoc.extractedText).toContain('AURA');
    expect(deleteDigitalisedDoc(pdfDoc.id)).toBe(true);
  });
});
