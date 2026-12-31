import Stripe from 'stripe';
import { all, attachStripeSession, expireUnstartedOrder, one, OrderError, placeOrder, resolveStripeOrder } from './db.js';

let client;
export const stripeRequested = () => Boolean(process.env.STRIPE_SECRET_KEY);

export function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (!/^(sk|rk)_test_\S+$/.test(key)) throw new Error('A Stripe sandbox key is required.');
  if (!client) client = new Stripe(key, { maxNetworkRetries: 2, timeout: 8000 });
  return client;
}

const baseUrl = () => new URL(process.env.POUNDSMARKET_BASE_URL || 'http://127.0.0.1:3010').origin;
const now = () => Math.floor(Date.now() / 1000);
export const isSessionId = value => typeof value === 'string' && /^cs_test_[A-Za-z0-9]{15,150}$/.test(value);

export function stripeLineItems(lines, order) {
  let subtotal = 0;
  let allocated = 0;
  const items = lines.flatMap(line => {
    subtotal += line.price * line.quantity;
    // Apportion the order discount in pence without losing rounding pennies.
    const throughLine = order.discount ? Number(BigInt(order.discount) * BigInt(subtotal) / BigInt(order.subtotal)) : 0;
    const total = line.price * line.quantity - (throughLine - allocated);
    allocated = throughLine;
    const unit = Math.floor(total / line.quantity);
    const remainder = total % line.quantity;
    const name = `${line.product_name} · ${line.variant_name}`;
    const item = (quantity, amount) => ({ quantity, price_data: { currency: 'gbp', unit_amount: amount, product_data: { name } } });
    return remainder ? [item(line.quantity - remainder, unit), item(remainder, unit + 1)] : [item(line.quantity, unit)];
  });
  if (order.shipping) items.push({
    quantity: 1, price_data: { currency: 'gbp', unit_amount: order.shipping, product_data: { name: 'UK delivery' } },
  });
  return items;
}

export async function startStripeCheckout(input) {
  const stripe = stripeClient();
  const order = await placeOrder({ ...input, payment: 'stripe' });
  if (order.payment_status === 'Paid') return { id: order.id, paid: true };
  if (order.payment_status !== 'Pending' || order.payment_expires <= now()) {
    await expireUnstartedOrder(order.id);
    throw new OrderError('This checkout expired. Start a new checkout.');
  }
  if (order.stripe_session_id) {
    const session = await stripe.checkout.sessions.retrieve(order.stripe_session_id);
    const settled = await settleSession(session);
    if (settled?.payment_status === 'Paid') return { id: order.id, paid: true };
    if (!session.url || session.status !== 'open') throw new OrderError('This checkout is no longer available. Start a new checkout.');
    return { id: order.id, url: session.url };
  }

  const lines = await all('SELECT product_name,variant_name,price,quantity FROM order_items WHERE order_id=? ORDER BY id', order.id);
  const items = stripeLineItems(lines, order);
  if (items.length > 100 || order.payment_expires - now() < 30 * 60) throw new OrderError('Start a new checkout for this basket.');
  const origin = baseUrl();
  const cancellation = new URLSearchParams({ id: order.id, request: order.request_id });
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    ui_mode: 'hosted_page',
    allowed_payment_method_types: ['card'],
    adaptive_pricing: { enabled: false },
    customer_email: order.email,
    line_items: items,
    expires_at: order.payment_expires,
    client_reference_id: order.id,
    metadata: { order_id: order.id },
    success_url: origin + '/checkout/result?session_id={CHECKOUT_SESSION_ID}',
    cancel_url: origin + '/checkout/cancel?' + cancellation,
  }, { idempotencyKey: 'poundsmarket-checkout-' + order.request_id });
  if (!session.url || session.status !== 'open' || session.livemode || session.amount_total !== order.subtotal + order.shipping - order.discount) {
    throw new OrderError('This checkout is no longer available. Start a new checkout.');
  }
  try {
    await attachStripeSession(order.id, session.id);
  } catch (error) {
    // This checkout URL has not been issued. A confirmed stock conflict cannot be paid.
    if (error instanceof OrderError) {
      const recorded = await one('SELECT stripe_session_id FROM orders WHERE id=?', order.id);
      if (!recorded?.stripe_session_id) await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
    }
    throw error;
  }
  return { id: order.id, url: session.url };
}

export async function settleSession(session) {
  if (session.livemode || session.mode !== 'payment' || !isSessionId(session.id)) return null;
  const paid = session.status === 'complete' && ['paid', 'no_payment_required'].includes(session.payment_status);
  return resolveStripeOrder(session, { paid, expired: session.status === 'expired' });
}

export async function checkStripeSession(sessionId) {
  if (!isSessionId(sessionId) || !stripeRequested()) return null;
  const order = await one('SELECT * FROM orders WHERE stripe_session_id=?', sessionId);
  if (!order || order.payment_status !== 'Pending') return order;
  try {
    return await settleSession(await stripeClient().checkout.sessions.retrieve(sessionId));
  } catch (error) {
    console.error('Stripe payment check failed:', error.code || error.type || error.name);
    return order;
  }
}

export async function cancelStripeCheckout(id, requestId) {
  const order = await one('SELECT * FROM orders WHERE id=? AND request_id=? AND payment_method=?', id, requestId, 'stripe');
  if (!order?.stripe_session_id) return null;
  if (order.payment_status !== 'Pending') return order;
  const stripe = stripeClient();
  let session = await stripe.checkout.sessions.retrieve(order.stripe_session_id);
  if (session.status === 'open') {
    try { session = await stripe.checkout.sessions.expire(session.id); }
    catch (error) {
      if (error.type !== 'StripeInvalidRequestError') throw error;
      session = await stripe.checkout.sessions.retrieve(session.id);
    }
  }
  return await settleSession(session);
}

export async function reconcileStripeOrders() {
  const pending = await all(`SELECT id,stripe_session_id FROM orders WHERE payment_method='stripe' AND payment_status='Pending'
    AND (stripe_session_id IS NOT NULL OR payment_expires <= ?) ORDER BY payment_expires LIMIT 50`, now());
  for (const order of pending) {
    if (order.stripe_session_id) await checkStripeSession(order.stripe_session_id);
    else await expireUnstartedOrder(order.id);
  }
}
