import { randomBytes } from 'node:crypto';
import { shipping, statuses } from './format.js';
import { promoCode, quotePromotion } from './promotions.js';
import { all, one, run, transaction, forUpdate, postgresEnabled } from './storage.js';
import { coverImageSql } from './product-images.js';

export { all, one, run } from './storage.js';
export { dataDirectory } from './sqlite.js';

export async function createSupportRequest({ name, email, topic, order, message }) {
  const id = 'HELP-' + randomBytes(6).toString('hex').toUpperCase();
  await run('INSERT INTO support_requests (id,name,email,topic,order_ref,message) VALUES (?,?,?,?,?,?)', id, name, email, topic, order, message);
  return id;
}

export function categoryTrail(id, categories) {
  const trail = [];
  const visited = new Set();
  const byId = new Map(categories.map(category => [category.id, category]));
  while (id && !visited.has(id)) {
    visited.add(id);
    const category = byId.get(id);
    if (!category) break;
    trail.unshift(category);
    id = category.parent_id;
  }
  return trail;
}

export const categoryPath = (category) => '/category/' + category.slug;
export const storePath = (store) => '/store/' + store.slug;
export const productPath = (product) => '/product/' + product.slug;

export function catalog({ category, store, query = '', deals = false, featured = false, sort, stock, min, max, rating = 0, limit = 250, offset = 0, slugs = null } = {}) {
  const sortFields = { price: 'v.price ASC, p.id', '-price': 'v.price DESC, p.id', newest: 'p.id DESC', rating: 'p.rating DESC, p.reviews DESC, p.id',
    popular: 'p.reviews DESC, p.rating DESC, p.id', discount: '(v.compare_at > v.price) DESC, 1.0 * (v.compare_at - v.price) / NULLIF(v.compare_at,0) DESC, p.id' };
  const orderBy = Object.hasOwn(sortFields, sort) ? sortFields[sort] : 'p.featured DESC, p.id';
  const words = JSON.stringify(query.trim().split(/\s+/).filter(Boolean).slice(0, 12));
  const selected = slugs === null ? null : JSON.stringify(slugs);
  return all(`
    WITH RECURSIVE tree(id) AS (
      SELECT id FROM categories WHERE id = ? UNION SELECT c.id FROM categories c JOIN tree t ON t.id = c.parent_id
    ),
    ranked AS (
      SELECT v.*, ROW_NUMBER() OVER(PARTITION BY product_id ORDER BY stock > 0 DESC, price, id) AS rank
      FROM variants v WHERE active = 1 AND (? = 0 OR v.compare_at > v.price)
        AND (? = 0 OR v.stock > 0) AND (CAST(? AS INTEGER) IS NULL OR v.price >= ?) AND (CAST(? AS INTEGER) IS NULL OR v.price <= ?)
    )
    SELECT p.*, s.name AS store_name, s.slug AS store_slug, v.id AS variant_id, v.name AS variant_name,
      v.price, v.compare_at, v.stock, v.image AS variant_image, ${coverImageSql} AS cover_image
    FROM products p JOIN stores s ON s.id = p.store_id JOIN ranked v ON v.product_id = p.id AND v.rank = 1
    WHERE p.active = 1 AND (CAST(? AS INTEGER) IS NULL OR s.category_id IN (SELECT id FROM tree))
      AND (CAST(? AS INTEGER) IS NULL OR p.store_id = ?) AND (? = 0 OR p.featured = 1) AND p.rating >= ?
      AND (CAST(? AS TEXT) IS NULL OR p.slug IN (SELECT value FROM json_each(CAST(? AS TEXT))))
      AND NOT EXISTS (
        SELECT 1 FROM json_each(CAST(? AS TEXT)) word
        WHERE instr(lower(p.name || ' ' || s.name || ' ' || p.description || ' ' ||
          COALESCE((WITH RECURSIVE lineage AS (
            SELECT id,parent_id,name FROM categories WHERE id=s.category_id
            UNION SELECT c.id,c.parent_id,c.name FROM categories c JOIN lineage l ON c.id=l.parent_id
          ) SELECT string_agg(name, ' ') FROM lineage), '') || ' ' ||
          COALESCE((SELECT string_agg(sku || ' ' || name, ' ') FROM variants WHERE product_id=p.id AND active=1), '')),
          lower(word.value)) = 0
      )
    ORDER BY ${orderBy}
    LIMIT ? OFFSET ?
  `, category ?? null, Number(deals), Number(!!stock), min ?? null, min ?? null, max ?? null, max ?? null,
  category ?? null, store ?? null, store ?? null, Number(featured), rating, selected, selected, words, limit, offset);
}

export function storesInCategory(category) {
  return all(`WITH RECURSIVE tree(id) AS (
    SELECT id FROM categories WHERE id = ? UNION SELECT c.id FROM categories c JOIN tree t ON c.parent_id = t.id
  ) SELECT s.*, c.name AS category_name, c.slug AS category_slug,
    (SELECT COUNT(*) FROM products p WHERE p.store_id=s.id AND p.active=1
      AND EXISTS (SELECT 1 FROM variants v WHERE v.product_id=p.id AND v.active=1)) AS product_count
    FROM stores s JOIN categories c ON c.id=s.category_id
    WHERE CAST(? AS INTEGER) IS NULL OR s.category_id IN (SELECT id FROM tree) ORDER BY s.name`, category ?? null, category ?? null);
}

export const heroDefaults = {
  eyebrow: 'The tech edit',
  headline: 'Big finds.\nBetter prices.',
  description: 'Upgrade your everyday with standout tech, home essentials and more from stores you’ll love.',
  image: '/market/hero.webp',
  primary_label: 'Shop today’s deals',
  primary_link: '/deals',
  secondary_label: 'Explore electronics',
  secondary_link: '',
};

export async function storefrontSettings() {
  const record = await one("SELECT value FROM settings WHERE key = 'storefront'");
  return record ? { ...heroDefaults, ...JSON.parse(record.value) } : heroDefaults;
}

export function productBySlug(slug) {
  return one(`SELECT p.*, s.name AS store_name, s.slug AS store_slug, s.category_id
    FROM products p JOIN stores s ON p.store_id = s.id WHERE p.slug = ? AND p.active = 1`, slug);
}

export async function cartLines(items) {
  if (!items.length) return [];
  const variants = await all(`SELECT v.id, v.name AS variant, v.price, v.stock, v.sku, p.name, p.slug,
    COALESCE((SELECT '/api/media/' || i.id FROM product_images i WHERE i.product_id=p.id AND i.variant_id=v.id ORDER BY i.position,i.id LIMIT 1),
      ${coverImageSql},NULLIF(v.image,''),p.image) AS image FROM variants v JOIN products p ON p.id = v.product_id
    WHERE v.id IN (SELECT CAST(value AS INTEGER) FROM json_each(CAST(? AS TEXT))) AND v.active = 1 AND p.active = 1`, JSON.stringify(items.map(item => item.id)));
  const byId = new Map(variants.map(variant => [variant.id, variant]));
  return items.map(({ id, quantity }) => {
    const variant = byId.get(id);
    return variant ? { ...variant, quantity } : { id, quantity, unavailable: true };
  });
}

export function readItems(value) {
  if (!Array.isArray(value) || value.length > 100) throw new Error('Invalid basket.');
  const items = new Map();
  for (const item of value) {
    const id = item?.id;
    const quantity = item?.quantity;
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99 || items.has(id)) {
      throw new Error('Invalid basket item or quantity.');
    }
    items.set(id, quantity);
  }
  return [...items].map(([id, quantity]) => ({ id, quantity }));
}

export class OrderError extends Error {}

export function placeOrder({ requestId, customer, items, payment = 'local', coupon = '' }) {
  return transaction(async () => {
    if (postgresEnabled()) await run('SELECT pg_advisory_xact_lock(hashtextextended(CAST(? AS TEXT),0))', requestId);
    const existing = await one('SELECT * FROM orders WHERE request_id = ?' + forUpdate(), requestId);
    if (existing) {
      const stored = await all('SELECT variant_id AS id,quantity FROM order_items WHERE order_id=? ORDER BY variant_id', existing.id);
      if (Object.entries(customer).some(([key, value]) => existing[key] !== value) || existing.payment_method !== payment || existing.coupon_code !== promoCode(coupon) ||
        JSON.stringify(stored) !== JSON.stringify([...items].sort((a, b) => a.id - b.id))) throw new OrderError('Checkout reference already used.');
      return existing;
    }
    const lines = await cartLines(items);
    if (!lines.length) throw new OrderError('Your basket is empty.');
    if (lines.some(line => line.unavailable || line.quantity > line.stock)) throw new OrderError('Stock has changed. Review your basket and try again.');
    const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
    const promotion = await quotePromotion(coupon, subtotal);
    if (promotion.error) throw new OrderError(promotion.error);
    const id = 'PM-' + randomBytes(8).toString('hex').toUpperCase();
    const paymentStatus = payment === 'stripe' ? 'Pending' : 'Test order';
    // Stable expiry keeps Checkout Session creation retries idempotent.
    const expires = payment === 'stripe' ? Math.floor(Date.now() / 1000) + 45 * 60 : 0;
    const order = await one(`INSERT INTO orders (id,request_id,name,email,address,city,postcode,status,subtotal,shipping,payment_method,payment_status,payment_expires,coupon_code,discount)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`,
      id, requestId, customer.name, customer.email, customer.address, customer.city, customer.postcode,
      payment === 'stripe' ? 'Awaiting payment' : 'Placed', subtotal, shipping(subtotal), payment, paymentStatus, expires, promotion.code, promotion.discount);
    for (const line of lines.sort((a, b) => a.id - b.id)) {
      if (payment === 'local') await reserveStock(line.id, line.quantity, line.price);
      await run('INSERT INTO order_items (order_id,variant_id,product_name,variant_name,sku,price,quantity) VALUES (?,?,?,?,?,?,?)',
        id, line.id, line.name, line.variant, line.sku, line.price, line.quantity);
    }
    await addActivity(id, 'created', 'Order created', order.status);
    return order;
  });
}

async function reserveStock(variant, quantity, price) {
  const updated = await run(`UPDATE variants SET stock = stock - ? WHERE id = ? AND stock >= ? AND active = 1 AND price = ?
    AND EXISTS (SELECT 1 FROM products p WHERE p.id = variants.product_id AND p.active = 1)`, quantity, variant, quantity, price);
  if (!updated) throw new OrderError('Price or stock has changed. Review your basket and try again.');
}

export function attachStripeSession(id, sessionId) {
  return transaction(async () => {
    const order = await one('SELECT * FROM orders WHERE id = ? AND payment_method = ?' + forUpdate(), id, 'stripe');
    if (!order || order.payment_status !== 'Pending' || (order.stripe_session_id && order.stripe_session_id !== sessionId)) {
      throw new OrderError('This checkout is no longer available. Start a new checkout.');
    }
    if (order.stripe_session_id === sessionId) return;
    for (const line of await all('SELECT variant_id,quantity,price FROM order_items WHERE order_id = ? ORDER BY variant_id', id)) {
      await reserveStock(line.variant_id, line.quantity, line.price);
    }
    await run('UPDATE orders SET stripe_session_id=? WHERE id=?', sessionId, id);
  });
}

const lockOrder = id => one('SELECT id,status,payment_method,payment_status FROM orders WHERE id = ?' + forUpdate(), id);
const addActivity = (id, kind, title, detail = '') =>
  run('INSERT INTO order_activity (order_id,kind,title,detail) VALUES (?,?,?,?)', id, kind, title, detail);

async function transitionOrder(order, status) {
  if (!order || !statuses.includes(status)) throw new OrderError('Invalid order or status.');
  if (order.status === status) return;
  if (order.payment_method === 'stripe' && (order.payment_status !== 'Paid' || status === 'Cancelled')) {
    throw new OrderError('Stripe orders must be paid before fulfilment. Handle paid cancellations through Stripe.');
  }
  if (status === 'Cancelled' ? !['Placed', 'Processing'].includes(order.status) :
    statuses.indexOf(order.status) < 0 || statuses.indexOf(status) !== statuses.indexOf(order.status) + 1) {
    throw new OrderError('This order cannot move to that status.');
  }
  if (status === 'Shipped') {
    const shippedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const updated = await run('UPDATE shipments SET shipped_at=COALESCE(shipped_at,?) WHERE order_id=?', shippedAt, order.id);
    if (!updated) throw new OrderError('Save a tracked or untracked shipment before marking the order as shipped.');
  }
  if (status === 'Cancelled') await restoreStock(order.id);
  await run('UPDATE orders SET status=? WHERE id=?', status, order.id);
  await addActivity(order.id, 'status', `Marked as ${status.toLowerCase()}`, `${order.status} → ${status}`);
}

export function updateOrder(id, status) {
  return transaction(async () => transitionOrder(await lockOrder(id), status));
}

export function saveShipment(id, { carrier, service, trackingNumber, trackingUrl, untracked, version, label, shipNow }) {
  return transaction(async () => {
    const order = await lockOrder(id);
    if (!order || !['Placed', 'Processing', 'Shipped', 'Delivered'].includes(order.status) ||
      (order.payment_method === 'stripe' && order.payment_status !== 'Paid')) {
      throw new OrderError('Shipment details are available for orders ready for fulfilment.');
    }
    const previous = await one('SELECT * FROM shipments WHERE order_id=?', id);
    const fields = { carrier, service, tracking_number: trackingNumber, tracking_url: trackingUrl, untracked: Number(untracked) };
    const changed = !previous || Object.entries(fields).some(([key, value]) => previous[key] !== value);
    if ((previous?.version || 0) !== version && (changed || label)) {
      throw new OrderError('Shipment details changed while you were editing. Review them and try again.');
    }
    if (changed || label) {
      await run(`INSERT INTO shipments (order_id,carrier,service,tracking_number,tracking_url,untracked) VALUES (?,?,?,?,?,?)
        ON CONFLICT(order_id) DO UPDATE SET carrier=excluded.carrier, service=excluded.service,
        tracking_number=excluded.tracking_number, tracking_url=excluded.tracking_url, untracked=excluded.untracked, version=shipments.version+1`,
      id, carrier, service, trackingNumber, trackingUrl, Number(untracked));
    }
    if (changed) {
      await addActivity(id, 'shipment', previous ? 'Shipment details updated' : 'Shipment details added',
        [carrier, service, untracked ? 'Untracked delivery' : trackingNumber].filter(Boolean).join(' · '));
    }
    if (label) {
      await run(`INSERT INTO shipment_labels (order_id,filename,mime,contents) VALUES (?,?,?,?)
        ON CONFLICT(order_id) DO UPDATE SET filename=excluded.filename, mime=excluded.mime, contents=excluded.contents`,
      id, label.filename, label.mime, label.contents);
      await addActivity(id, 'label', 'Shipping label uploaded', label.filename);
    }
    if (shipNow) await transitionOrder(order, 'Shipped');
  });
}

export function addOrderNote(id, note) {
  return transaction(async () => {
    if (!await lockOrder(id)) throw new OrderError('Order not found.');
    await addActivity(id, 'note', 'Internal note', note);
  });
}

async function restoreStock(id) {
  for (const line of await all('SELECT variant_id,quantity FROM order_items WHERE order_id = ? ORDER BY variant_id', id)) {
    await run('UPDATE variants SET stock = stock + ? WHERE id = ?', line.quantity, line.variant_id);
  }
}

export function resolveStripeOrder(session, { paid = false, expired = false } = {}) {
  return transaction(async () => {
    const id = session.metadata?.order_id;
    if (!id) return null;
    const order = await one('SELECT * FROM orders WHERE id = ? AND payment_method = ?' + forUpdate(), id, 'stripe');
    if (!order || order.stripe_session_id !== session.id || session.client_reference_id !== id ||
      session.currency !== 'gbp' || session.amount_total !== order.subtotal + order.shipping - order.discount) return null;
    if (order.payment_status === 'Pending' && paid) {
      await run("UPDATE orders SET stripe_session_id=?, payment_status='Paid', status='Placed' WHERE id=?", session.id, id);
      await addActivity(id, 'payment', 'Stripe test payment confirmed');
      return { ...order, payment_status: 'Paid', status: 'Placed' };
    }
    if (order.payment_status === 'Pending' && expired) {
      await restoreStock(id);
      await run("UPDATE orders SET stripe_session_id=?, payment_status='Expired', status='Cancelled' WHERE id=?", session.id, id);
      await addActivity(id, 'payment', 'Stripe checkout expired', 'Reserved stock was released.');
      return { ...order, payment_status: 'Expired', status: 'Cancelled' };
    }
    return order;
  });
}

export function expireUnstartedOrder(id) {
  return transaction(async () => {
    const order = await one('SELECT * FROM orders WHERE id=? AND payment_method=?' + forUpdate(), id, 'stripe');
    if (!order || order.payment_status !== 'Pending' || order.stripe_session_id || order.payment_expires > Math.floor(Date.now() / 1000)) return;
    await run("UPDATE orders SET payment_status='Expired', status='Cancelled' WHERE id=?", id);
    await addActivity(id, 'payment', 'Stripe checkout expired');
  });
}
