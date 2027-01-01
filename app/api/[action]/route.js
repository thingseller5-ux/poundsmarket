import { NextResponse } from 'next/server';
import { all, cartLines, catalog, createSupportRequest, one, OrderError, placeOrder, readItems } from '@/lib/db';
import { cancelStripeCheckout, checkStripeSession, startStripeCheckout, stripeRequested } from '@/lib/payments';
import { shipping } from '@/lib/format';
import { quotePromotion } from '@/lib/promotions';

const reply = (data, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const field = (value, max) => typeof value === 'string' ? value.trim().slice(0, max + 1) : '';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const checkoutReference = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function GET(request, { params }) {
  if ((await params).action !== 'suggest') return reply({ error: 'Unknown endpoint.' }, 404);
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
  if (q.length < 2) return reply({ products: [], departments: [] });
  const slug = (url.searchParams.get('department') || '').slice(0, 100);
  const category = slug ? await one('SELECT id FROM categories WHERE slug = ?', slug) : null;
  const products = (await catalog({ query: q, category: category?.id, limit: 6 })).map(product => ({
    name: product.name, slug: product.slug, store: product.store_name, price: product.price, image: product.cover_image || product.variant_image || product.image,
  }));
  const departments = category ? [] : await all('SELECT name,slug FROM categories WHERE instr(lower(name),lower(?)) > 0 ORDER BY parent_id IS NOT NULL, name LIMIT 4', q);
  return reply({ products, departments });
}

export async function POST(request, { params }) {
  const { action } = await params;
  if (!['basket', 'checkout', 'checkout-cancel', 'orders', 'saved', 'support'].includes(action)) return reply({ error: 'Unknown endpoint.' }, 404);
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) return reply({ error: 'Expected JSON.' }, 415);
  let body;
  try { body = await request.json(); }
  catch { return reply({ error: 'Invalid JSON.' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ error: 'Invalid request.' }, 400);
  if (action === 'checkout-cancel') {
    const id = field(body.id, 25);
    const requestId = field(body.requestId, 36);
    if (!/^PM-[A-F0-9]{16}$/.test(id) || !checkoutReference.test(requestId)) return reply({ error: 'Invalid checkout reference.' }, 400);
    try {
      const order = await cancelStripeCheckout(id, requestId);
      if (!order) return reply({ error: 'Checkout could not be found.' }, 404);
      if (order.payment_status === 'Pending') return reply({ error: 'This payment is still being processed. Check your order status.' }, 409);
      return reply({ id: order.id, paid: order.payment_status === 'Paid' });
    } catch (error) {
      console.error('Stripe cancellation error:', error.code || error.type || error.name);
      return reply({ error: 'Could not cancel checkout. Please retry.' }, 502);
    }
  }
  if (action === 'support') {
    const limits = { name: 100, email: 200, topic: 30, order: 25, message: 2000 };
    const fields = Object.fromEntries(Object.entries(limits).map(([key, max]) => [key, field(body[key], max)]));
    fields.email = fields.email.toLowerCase();
    fields.order = fields.order.toUpperCase();
    if (!fields.name || !emailPattern.test(fields.email) || fields.message.length < 10 ||
      !['Order help', 'Delivery', 'Cancellation', 'Product question', 'Accessibility', 'Other'].includes(fields.topic) ||
      (fields.order && !/^PM-[A-F0-9]{16}$/.test(fields.order)) ||
      Object.entries(limits).some(([key, max]) => fields[key].length > max)) {
      return reply({ error: 'Check your contact details, topic, message and optional order reference.' }, 400);
    }
    return reply({ id: await createSupportRequest(fields) }, 201);
  }
  if (action === 'saved') {
    if (!Array.isArray(body.slugs) || body.slugs.length > 100 || body.slugs.some(slug => typeof slug !== 'string' || !/^[a-z0-9-]{1,100}$/.test(slug))) {
      return reply({ error: 'Invalid saved products.' }, 400);
    }
    return reply({ products: await catalog({ slugs: body.slugs, limit: 100 }) });
  }
  if (action === 'orders') {
    const id = field(body.id, 25).toUpperCase();
    const email = field(body.email, 200).toLowerCase();
    let order = await one('SELECT id,status,subtotal,shipping,discount,coupon_code,payment_status,stripe_session_id FROM orders WHERE id = ? AND email = ?', id, email);
    if (!order) return reply({ error: 'No order matched that number and email.' }, 404);
    if (order.payment_status === 'Pending' && order.stripe_session_id) order = await checkStripeSession(order.stripe_session_id) || order;
    const shipment = ['Shipped', 'Delivered'].includes(order.status) ?
      await one('SELECT carrier,service,tracking_number,tracking_url,untracked,shipped_at FROM shipments WHERE order_id=?', id) : null;
    return reply({ id, status: order.status, subtotal: order.subtotal, shipping: order.shipping, discount: order.discount,
      coupon_code: order.coupon_code, payment_status: order.payment_status,
      shipment, items: await all('SELECT id,product_name,variant_name,quantity FROM order_items WHERE order_id = ? ORDER BY id', id) });
  }
  let items;
  try { items = readItems(body.items); }
  catch (error) { return reply({ error: error.message }, 400); }
  const coupon = field(body.coupon, 40);
  if (action === 'basket') {
    const lines = await cartLines(items);
    const subtotal = lines.filter(line => !line.unavailable).reduce((total, line) => total + line.price * line.quantity, 0);
    return reply({ items: lines, subtotal, shipping: shipping(subtotal), promotion: await quotePromotion(coupon, subtotal) });
  }
  const limits = { name: 100, email: 200, address: 240, city: 100, postcode: 12 };
  const customer = Object.fromEntries(Object.entries(limits).map(([key, max]) => [key, field(body.customer?.[key], max)]));
  customer.email = customer.email.toLowerCase();
  customer.postcode = customer.postcode.toUpperCase();
  if (Object.entries(limits).some(([key, max]) => !customer[key] || customer[key].length > max) || !emailPattern.test(customer.email)) {
    return reply({ error: 'Enter a valid name, email and delivery address.' }, 400);
  }
  const requestId = field(body.requestId, 50);
  if (!checkoutReference.test(requestId)) return reply({ error: 'Invalid checkout reference.' }, 400);
  try {
    if (stripeRequested()) return reply(await startStripeCheckout({ requestId, customer, items, coupon }), 201);
    const order = await placeOrder({ requestId, customer, items, coupon });
    return reply({ id: order.id }, 201);
  }
  catch (error) {
    if (error instanceof OrderError) return reply({ error: error.message }, 409);
    console.error('Checkout error:', error.code || error.type || error.name);
    return reply({ error: 'Could not place your order. Please retry.' }, 500);
  }
}
