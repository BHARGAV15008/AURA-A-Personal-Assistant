import {
  deleteDigitalisedDoc,
  digitaliseArtifact,
  indexDigitalisedToKb,
  listDigitalisedDocs,
} from '@/lib/digitalisation';

export const runtime = 'nodejs';

export async function GET() {
  return Response.json({ docs: listDigitalisedDocs() });
}

export async function POST(req: Request) {
  const contentType = req.headers.get('content-type') || '';

  let filename = '';
  let mimeType = 'application/octet-stream';
  let buffer: Buffer | null = null;
  let indexToKb = false;

  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    const file = form.get('file');
    indexToKb = String(form.get('indexToKb') ?? 'false') === 'true';
    if (file instanceof File) {
      filename = file.name;
      mimeType = file.type || mimeType;
      buffer = Buffer.from(await file.arrayBuffer());
    }
  } else {
    const body = (await req.json().catch(() => ({}))) as {
      filename?: string;
      mimeType?: string;
      contentBase64?: string;
      text?: string;
      indexToKb?: boolean;
    };
    filename = String(body.filename ?? 'capture.png').trim();
    mimeType = body.mimeType || mimeType;
    indexToKb = Boolean(body.indexToKb);
    if (body.contentBase64) {
      const clean = body.contentBase64.replace(/^data:[^;]+;base64,/, '');
      buffer = Buffer.from(clean, 'base64');
    } else if (typeof body.text === 'string') {
      buffer = Buffer.from(body.text, 'utf8');
      if (mimeType === 'application/octet-stream') mimeType = 'text/plain';
    }
  }

  if (!filename || !buffer || buffer.length === 0) {
    return Response.json({ error: 'File or capture payload is required.' }, { status: 400 });
  }

  const doc = await digitaliseArtifact({ filename, mimeType, buffer, indexToKb });
  return Response.json({ doc }, { status: 201 });
}

export async function PATCH(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { id?: string };
  const id = String(body.id ?? '').trim();
  if (!id) {
    return Response.json({ error: 'Document id is required.' }, { status: 400 });
  }
  const indexed = indexDigitalisedToKb(id);
  if (!indexed) {
    return Response.json({ error: 'Digitalised document not found.' }, { status: 404 });
  }
  return Response.json({ ok: true, ...indexed });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) {
    return Response.json({ error: 'Document id is required.' }, { status: 400 });
  }
  const ok = deleteDigitalisedDoc(id);
  if (!ok) {
    return Response.json({ error: 'Digitalised document not found.' }, { status: 404 });
  }
  return Response.json({ ok: true });
}
