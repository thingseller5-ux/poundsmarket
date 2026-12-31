import { NextResponse } from 'next/server';
import { all, cartLines, catalog, createSupportRequest, one, placeOrder, readItems } from '@/lib/db';

const reply = (data, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const field = (value, max) => typeof value === 'string' ? value.trim().slice(0, max + 1) : '';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(request, { params }) {
  if ((await params).action !== 'suggest') return reply({ error: 'Unknown endpoint.' }, 404);
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
  if (q.length < 2) return reply({ products: [], departments: [] });
  const slug = (url.searchParams.get('department') || '').slice(0, 100);
  const category = slug ? one('SELECT id FROM categories WHERE slug = ?', slug) : null;
  const products = catalog({ query: q, category: category?.id, limit: 6 }).map(product => ({
    name: product.name, slug: product.slug, store: product.store_name, price: product.price, image: product.variant_image || product.image,
  }));
  const departments = category ? [] : all('SELECT name,slug FROM categories WHERE instr(lower(name),lower(?)) > 0 ORDER BY parent_id IS NOT NULL, name LIMIT 4', q);
  return reply({ products, departments });
}

export async function POST(request, { params }) {
  const { action } = await params;
  if (!['basket', 'checkout', 'orders', 'saved', 'support'].includes(action)) return reply({ error: 'Unknown endpoint.' }, 404);
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) return reply({ error: 'Expected JSON.' }, 415);
  let body;
  try { body = await request.json(); }
  catch { return reply({ error: 'Invalid JSON.' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ error: 'Invalid request.' }, 400);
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
    return reply({ id: createSupportRequest(fields) }, 201);
  }
  if (action === 'saved') {
    if (!Array.isArray(body.slugs) || body.slugs.length > 100 || body.slugs.some(slug => typeof slug !== 'string' || !/^[a-z0-9-]{1,100}$/.test(slug))) {
      return reply({ error: 'Invalid saved products.' }, 400);
    }
    return reply({ products: catalog({ slugs: body.slugs, limit: 100 }) });
  }
  if (action === 'orders') {
    const id = field(body.id, 25).toUpperCase();
    const email = field(body.email, 200).toLowerCase();
    const order = one('SELECT id,status,subtotal,shipping FROM orders WHERE id = ? AND email = ?', id, email);
    if (!order) return reply({ error: 'No order matched that number and email.' }, 404);
    return reply({ ...order, items: all('SELECT id,product_name,variant_name,quantity FROM order_items WHERE order_id = ? ORDER BY id', id) });
  }
  let items;
  try { items = readItems(body.items); }
  catch (error) { return reply({ error: error.message }, 400); }
  if (action === 'basket') return reply({ items: cartLines(items) });
  const limits = { name: 100, email: 200, address: 240, city: 100, postcode: 12 };
  const customer = Object.fromEntries(Object.entries(limits).map(([key, max]) => [key, field(body.customer?.[key], max)]));
  customer.email = customer.email.toLowerCase();
  customer.postcode = customer.postcode.toUpperCase();
  if (Object.entries(limits).some(([key, max]) => !customer[key] || customer[key].length > max) || !emailPattern.test(customer.email)) {
    return reply({ error: 'Enter a valid name, email and delivery address.' }, 400);
  }
  const requestId = field(body.requestId, 50);
  if (!/^[a-f0-9-]{36}$/i.test(requestId)) return reply({ error: 'Invalid checkout reference.' }, 400);
  try { return reply({ id: placeOrder({ requestId, customer, items }) }, 201); }
  catch (error) {
    if (!error.code) return reply({ error: error.message }, 409);
    console.error('Checkout database error:', error);
    return reply({ error: 'Could not place your order. Please retry.' }, 500);
  }
}
