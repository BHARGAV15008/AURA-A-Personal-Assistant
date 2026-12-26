import { searchKb } from '@/lib/rag';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { query?: string; topK?: number };
  const query = String(body.query ?? '').trim();
  const topK = typeof body.topK === 'number' ? Math.max(1, Math.min(10, body.topK)) : 4;
  if (!query) {
    return Response.json({ error: 'Query is required.' }, { status: 400 });
  }

  const hits = searchKb(query, topK);
  return Response.json({
    query,
    hits,
    grounded: hits.length > 0,
    fallbackMessage: hits.length === 0 ? 'Not in your notes above the confidence floor.' : null,
  });
}
