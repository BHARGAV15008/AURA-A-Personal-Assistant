import crypto from 'node:crypto';
import { resolveUserFromRequest, updateUserTier } from '@/lib/auth';
import type { PlanTier } from '@/lib/types';

export const runtime = 'nodejs';

const PLANS = [
  { id: 'free', name: 'Free (Local Core)', priceInr: 0, interval: 'forever' },
  { id: 'plus', name: 'Plus (Cloud)', priceInr: 499, interval: 'month' },
  { id: 'pro', name: 'Pro (Agentic + Security)', priceInr: 1499, interval: 'month' },
  { id: 'homebox', name: 'Home Box Add-On', priceInr: 2499, interval: 'one-time' },
] as const;

export async function GET() {
  return Response.json({ currency: 'INR', provider: 'razorpay-contract', plans: PLANS });
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get('x-razorpay-signature');
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();

  let parsed: {
    event?: string;
    plan?: PlanTier;
    userId?: string;
    payload?: { payment?: { entity?: { notes?: { userId?: string; plan?: PlanTier } } } };
  } = {};

  try {
    parsed = JSON.parse(rawBody || '{}');
  } catch {
    return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  // Verify Razorpay webhook HMAC-SHA256 when signature header is provided.
  // Fail closed when no signing secret is configured (never use a default).
  if (signature) {
    if (!webhookSecret) {
      return Response.json({ error: 'Razorpay webhook verification is not configured.' }, { status: 503 });
    }
    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return Response.json({ error: 'Invalid Razorpay webhook signature.' }, { status: 401 });
    }
    const notes = parsed.payload?.payment?.entity?.notes;
    if (notes?.userId && notes?.plan && ['free', 'plus', 'pro'].includes(notes.plan)) {
      const updated = updateUserTier(notes.userId, notes.plan);
      return Response.json({ ok: true, webhookVerified: true, user: updated });
    }
    return Response.json({ ok: true, webhookVerified: true });
  }

  // Interactive checkout session creation for authenticated user
  const ctx = resolveUserFromRequest(req);
  const plan = parsed.plan;
  if (!plan || !['free', 'plus', 'pro'].includes(plan)) {
    return Response.json({ error: 'Valid plan (free, plus, pro) is required.' }, { status: 400 });
  }

  const chosen = PLANS.find((p) => p.id === plan)!;
  const orderId = `order_aura_${crypto.randomBytes(8).toString('hex')}`;

  if (ctx.authenticated && ctx.user) {
    updateUserTier(ctx.user.id, plan);
  }

  return Response.json({
    ok: true,
    orderId,
    amountPaise: chosen.priceInr * 100,
    currency: 'INR',
    plan: chosen,
    mode: process.env.RAZORPAY_KEY_ID ? 'live-gateway' : 'prototype-checkout-sim',
  });
}
