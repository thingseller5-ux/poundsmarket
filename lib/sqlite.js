import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { departments, sections, stores, products } from './seed.js';

export const dataDirectory = process.env.POUNDSMARKET_DATA_DIR || join(process.cwd(), 'data');
let connection;

export function sqliteDb() {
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
    CREATE TABLE IF NOT EXISTS shipments (
      order_id TEXT PRIMARY KEY REFERENCES orders(id),
      carrier TEXT NOT NULL DEFAULT '', service TEXT NOT NULL DEFAULT '',
      tracking_number TEXT NOT NULL DEFAULT '', tracking_url TEXT NOT NULL DEFAULT '',
      untracked INTEGER NOT NULL CHECK (untracked IN (0,1)),
      version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0), shipped_at TEXT,
      CHECK ((untracked=1 AND tracking_number='' AND tracking_url='') OR (untracked=0 AND carrier<>'' AND tracking_number<>''))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS shipment_labels (
      order_id TEXT PRIMARY KEY REFERENCES shipments(order_id), filename TEXT NOT NULL,
      mime TEXT NOT NULL CHECK (mime IN ('application/pdf','image/png','image/jpeg')),
      contents BLOB NOT NULL CHECK (length(contents) BETWEEN 1 AND 2097152)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS order_activity (
      id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id),
      kind TEXT NOT NULL CHECK (kind IN ('created','payment','status','shipment','label','note')),
      title TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE TABLE IF NOT EXISTS promotions (
      id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('percent','fixed')),
      amount INTEGER NOT NULL CHECK (amount > 0 AND (kind <> 'percent' OR amount <= 100)),
      minimum INTEGER NOT NULL DEFAULT 0 CHECK (minimum >= 0), starts_on TEXT NOT NULL DEFAULT '',
      ends_on TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
      CHECK (starts_on='' OR ends_on='' OR starts_on<=ends_on)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS admin_sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS support_requests (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, topic TEXT NOT NULL, order_ref TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Open', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE INDEX IF NOT EXISTS categories_parent ON categories(parent_id);
    CREATE INDEX IF NOT EXISTS stores_category ON stores(category_id);
    CREATE TABLE IF NOT EXISTS product_images (
      id TEXT PRIMARY KEY,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant_id INTEGER REFERENCES variants(id) ON DELETE SET NULL,
      position INTEGER NOT NULL CHECK (position >= 0),
      alt TEXT NOT NULL DEFAULT '' CHECK (length(alt) <= 160),
      contents BLOB NOT NULL CHECK (length(contents) BETWEEN 1 AND 2097152)
    );
    CREATE INDEX IF NOT EXISTS product_images_order ON product_images(product_id, position, id);
    CREATE INDEX IF NOT EXISTS products_store ON products(store_id, active);
    CREATE INDEX IF NOT EXISTS variants_product ON variants(product_id, active);
    CREATE INDEX IF NOT EXISTS order_items_order ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS shipments_tracking ON shipments(tracking_number) WHERE tracking_number <> '';
    CREATE INDEX IF NOT EXISTS order_activity_order ON order_activity(order_id, id DESC);
  `);
  const orderColumns = new Set(database.prepare('PRAGMA table_info(orders)').all().map(column => column.name));
  for (const [name, type] of [
    ['payment_method', "TEXT NOT NULL DEFAULT 'local'"],
    ['payment_status', "TEXT NOT NULL DEFAULT 'Test order'"],
    ['payment_expires', 'INTEGER NOT NULL DEFAULT 0'],
    ['stripe_session_id', 'TEXT'],
    ['coupon_code', "TEXT NOT NULL DEFAULT ''"],
    ['discount', 'INTEGER NOT NULL DEFAULT 0 CHECK (discount BETWEEN 0 AND subtotal)'],
  ]) {
    if (!orderColumns.has(name)) database.exec(`ALTER TABLE orders ADD COLUMN ${name} ${type}`);
  }
  database.exec('CREATE UNIQUE INDEX IF NOT EXISTS orders_stripe_session ON orders(stripe_session_id)');
  database.exec("CREATE INDEX IF NOT EXISTS orders_coupon ON orders(coupon_code) WHERE coupon_code<>''");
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

const picture = (name) => `/market/${name}.webp`;
