import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { departments, sections, stores, products } from './seed.js';
import { shipping, statuses } from './format.js';

export const dataDirectory = process.env.POUNDSMARKET_DATA_DIR || join(process.cwd(), 'data');
let connection;

export function db() {
  if (connection) return connection;
  mkdirSync(dataDirectory, { recursive: true });
  const database = new DatabaseSync(join(dataDirectory, 'market.sqlite'));
  database.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      parent_id INTEGER REFERENCES categories(id), image TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT ''
    ) STRICT;
    CREATE TABLE IF NOT EXISTS stores (
      id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      category_id INTEGER NOT NULL REFERENCES categories(id), description TEXT NOT NULL DEFAULT ''
    ) STRICT;
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      store_id INTEGER NOT NULL REFERENCES stores(id), image TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL, highlights TEXT NOT NULL DEFAULT '',
      rating REAL NOT NULL DEFAULT 0, reviews INTEGER NOT NULL DEFAULT 0,
      featured INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
    ) STRICT;
    CREATE TABLE IF NOT EXISTS variants (
      id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id),
      sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, price INTEGER NOT NULL CHECK(price >= 0),
      compare_at INTEGER NOT NULL DEFAULT 0, stock INTEGER NOT NULL CHECK(stock >= 0),
      image TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1
    ) STRICT;
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, email TEXT NOT NULL,
      address TEXT NOT NULL, city TEXT NOT NULL, postcode TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Placed',
      subtotal INTEGER NOT NULL, shipping INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), variant_id INTEGER NOT NULL REFERENCES variants(id),
      product_name TEXT NOT NULL, variant_name TEXT NOT NULL, sku TEXT NOT NULL, price INTEGER NOT NULL, quantity INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS admin_sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS support_requests (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, topic TEXT NOT NULL, order_ref TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Open', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE INDEX IF NOT EXISTS categories_parent ON categories(parent_id);
    CREATE INDEX IF NOT EXISTS stores_category ON stores(category_id);
    CREATE INDEX IF NOT EXISTS products_store ON products(store_id, active);
    CREATE INDEX IF NOT EXISTS variants_product ON variants(product_id, active);
    CREATE INDEX IF NOT EXISTS order_items_order ON order_items(order_id);
  `);
  transaction(database, () => {
    if (database.prepare("SELECT 1 FROM settings WHERE key = 'seeded'").get()) return;
    const category = database.prepare('INSERT INTO categories (slug,name,parent_id,image,description) VALUES (?,?,?,?,?)');
    const ids = {};
    for (const [slug, name, image, description] of departments) {
      ids[slug] = Number(category.run(slug, name, null, picture(image), description).lastInsertRowid);
    }
    for (const [slug, name, parent, image] of sections) {
      ids[slug] = Number(category.run(slug, name, ids[parent], picture(image), '').lastInsertRowid);
    }
    const store = database.prepare('INSERT INTO stores (slug,name,category_id,description) VALUES (?,?,?,?)');
    for (const [slug, name, cat, description] of stores) {
      ids[slug] = Number(store.run(slug, name, ids[cat], description).lastInsertRowid);
    }
    const product = database.prepare('INSERT INTO products (slug,name,store_id,image,description,highlights,rating,reviews,featured) VALUES (?,?,?,?,?,?,?,?,?)');
    const variant = database.prepare('INSERT INTO variants (product_id,sku,name,price,compare_at,stock) VALUES (?,?,?,?,?,?)');
    products.forEach(([slug, name, seller, image, price, compare, rating, reviews, description, highlights, options], index) => {
      const id = Number(product.run(slug, name, ids[seller], picture(image), description, highlights.join('\n'), rating, reviews, Number(index < 5)).lastInsertRowid);
      options.forEach((option, i) => variant.run(id, `PM-${id}-${i + 1}`, option, price + (i > 0 && [3,4,5,7,8].includes(index) ? i * 500 : 0), compare, 9 + i * 7 + index));
    });
    database.prepare("INSERT INTO settings VALUES ('seeded','1')").run();
  });
  connection = database;
  return database;
}

const picture = (name) => `/market/${name}.webp`;
// SQLite returns null-prototype rows. React Server Components accept plain objects.
export const all = (sql, ...params) => db().prepare(sql).all(...params).map(row => ({ ...row }));
export const one = (sql, ...params) => {
  const row = db().prepare(sql).get(...params);
  return row && { ...row };
};
export const run = (sql, ...params) => db().prepare(sql).run(...params);

export function createSupportRequest({ name, email, topic, order, message }) {
  const id = 'HELP-' + randomBytes(6).toString('hex').toUpperCase();
  run('INSERT INTO support_requests (id,name,email,topic,order_ref,message) VALUES (?,?,?,?,?,?)', id, name, email, topic, order, message);
  return id;
}

function transaction(database, work) {
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    database.exec('COMMIT');
    return result;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

export function categoryTrail(id) {
  const trail = [];
  const visited = new Set();
  while (id && !visited.has(id)) {
    visited.add(id);
    const category = one('SELECT * FROM categories WHERE id = ?', id);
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
        AND (? = 0 OR v.stock > 0) AND (? IS NULL OR v.price >= ?) AND (? IS NULL OR v.price <= ?)
    )
    SELECT p.*, s.name AS store_name, s.slug AS store_slug, v.id AS variant_id, v.name AS variant_name,
      v.price, v.compare_at, v.stock, v.image AS variant_image
    FROM products p JOIN stores s ON s.id = p.store_id JOIN ranked v ON v.product_id = p.id AND v.rank = 1
    WHERE p.active = 1 AND (? IS NULL OR s.category_id IN (SELECT id FROM tree))
      AND (? IS NULL OR p.store_id = ?) AND (? = 0 OR p.featured = 1) AND p.rating >= ?
      AND (? IS NULL OR p.slug IN (SELECT value FROM json_each(?)))
      AND NOT EXISTS (
        SELECT 1 FROM json_each(?) word
        WHERE instr(lower(p.name || ' ' || s.name || ' ' || p.description || ' ' ||
          COALESCE((WITH RECURSIVE lineage AS (
            SELECT id,parent_id,name FROM categories WHERE id=s.category_id
            UNION SELECT c.id,c.parent_id,c.name FROM categories c JOIN lineage l ON c.id=l.parent_id
          ) SELECT group_concat(name, ' ') FROM lineage), '') || ' ' ||
          COALESCE((SELECT group_concat(sku || ' ' || name, ' ') FROM variants WHERE product_id=p.id AND active=1), '')),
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
    WHERE ? IS NULL OR s.category_id IN (SELECT id FROM tree) ORDER BY s.name`, category ?? null, category ?? null);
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

export function storefrontSettings() {
  const record = one("SELECT value FROM settings WHERE key = 'storefront'");
  return record ? { ...heroDefaults, ...JSON.parse(record.value) } : heroDefaults;
}

export function productBySlug(slug) {
  return one(`SELECT p.*, s.name AS store_name, s.slug AS store_slug, s.category_id
    FROM products p JOIN stores s ON p.store_id = s.id WHERE p.slug = ? AND p.active = 1`, slug);
}

export function cartLines(items) {
  const lookup = db().prepare(`SELECT v.id, v.name AS variant, v.price, v.stock, v.sku, p.name, p.slug,
    COALESCE(NULLIF(v.image,''),p.image) AS image FROM variants v JOIN products p ON p.id = v.product_id
    WHERE v.id = ? AND v.active = 1 AND p.active = 1`);
  return items.map(({ id, quantity }) => {
    const variant = lookup.get(id);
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

export function placeOrder({ requestId, customer, items }) {
  return transaction(db(), () => {
    const existing = one('SELECT id,email FROM orders WHERE request_id = ?', requestId);
    if (existing) {
      if (existing.email !== customer.email) throw new Error('Checkout reference already used.');
      return existing.id;
    }
    const lines = cartLines(items);
    if (!lines.length) throw new Error('Your basket is empty.');
    if (lines.some(line => line.unavailable || line.quantity > line.stock)) throw new Error('Stock has changed. Review your basket and try again.');
    const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
    const id = 'PM-' + randomBytes(8).toString('hex').toUpperCase();
    run('INSERT INTO orders (id,request_id,name,email,address,city,postcode,subtotal,shipping) VALUES (?,?,?,?,?,?,?,?,?)',
      id, requestId, customer.name, customer.email, customer.address, customer.city, customer.postcode, subtotal, shipping(subtotal));
    for (const line of lines) {
      run('UPDATE variants SET stock = stock - ? WHERE id = ?', line.quantity, line.id);
      run('INSERT INTO order_items (order_id,variant_id,product_name,variant_name,sku,price,quantity) VALUES (?,?,?,?,?,?,?)',
        id, line.id, line.name, line.variant, line.sku, line.price, line.quantity);
    }
    return id;
  });
}

export function updateOrder(id, status) {
  return transaction(db(), () => {
    const order = one('SELECT status FROM orders WHERE id = ?', id);
    if (!order || !statuses.includes(status)) throw new Error('Invalid order or status.');
    if (order.status === status) return;
    if (['Delivered', 'Cancelled'].includes(order.status) || (status === 'Cancelled' && order.status === 'Shipped') ||
      (status !== 'Cancelled' && statuses.indexOf(status) !== statuses.indexOf(order.status) + 1)) {
      throw new Error('This order cannot move to that status.');
    }
    if (status === 'Cancelled') {
      for (const line of all('SELECT variant_id,quantity FROM order_items WHERE order_id = ?', id)) {
        run('UPDATE variants SET stock = stock + ? WHERE id = ?', line.quantity, line.variant_id);
      }
    }
    run('UPDATE orders SET status = ? WHERE id = ?', status, id);
  });
}
