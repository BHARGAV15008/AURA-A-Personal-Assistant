import { deleteKbDocument, ingestKbDocument, listKbDocuments } from '@/lib/rag';

export const runtime = 'nodejs';

export async function GET() {
  return Response.json({ documents: listKbDocuments() });
}

export async function POST(req: Request) {
  const contentType = req.headers.get('content-type') || '';

  let filename = '';
  let content = '';

  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    const file = form.get('file');
    if (file instanceof File) {
      filename = file.name;
      content = await file.text();
    }
  } else {
    const body = (await req.json().catch(() => ({}))) as { filename?: string; content?: string };
    filename = String(body.filename ?? '').trim();
    content = String(body.content ?? '');
  }

  if (!filename || !content.trim()) {
    return Response.json({ error: 'Both filename (.md/.txt) and non-empty content are required.' }, { status: 400 });
  }

  const ext = filename.toLowerCase();
  if (!ext.endsWith('.md') && !ext.endsWith('.txt') && !ext.endsWith('.markdown')) {
    return Response.json({ error: 'Prototype KB ingestion accepts .md and .txt files.' }, { status: 400 });
  }

  const result = ingestKbDocument(filename, content);
  return Response.json(result, { status: 201 });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) {
    return Response.json({ error: 'Document id is required.' }, { status: 400 });
  }
  const ok = deleteKbDocument(id);
  if (!ok) {
    return Response.json({ error: 'Document not found.' }, { status: 404 });
  }
  return Response.json({ ok: true });
}
