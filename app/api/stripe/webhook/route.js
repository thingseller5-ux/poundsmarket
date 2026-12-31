import { settleSession, stripeClient } from '@/lib/payments';

export const runtime = 'nodejs';

export async function POST(request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret?.startsWith('whsec_')) return Response.json({ error: 'Stripe webhook is not configured.' }, { status: 503 });
  const signature = request.headers.get('stripe-signature');
  if (!signature) return Response.json({ error: 'Missing Stripe signature.' }, { status: 400 });
  let event;
  try {
    event = stripeClient().webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return Response.json({ error: 'Invalid Stripe signature.' }, { status: 400 });
  }
  if (!event.livemode && [
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded',
    'checkout.session.expired',
  ].includes(event.type)) {
    try { await settleSession(event.data.object); }
    catch (error) {
      console.error('Stripe webhook database error:', error.code || error.name);
      return Response.json({ error: 'Payment update unavailable.' }, { status: 500 });
    }
  }
  return Response.json({ received: true });
}
