import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dataDirectory, sqliteDb } from '../lib/sqlite.js';
import { postgresPool } from '../lib/storage.js';

const tables = {
  categories: ['id', 'slug', 'name', 'parent_id', 'image', 'description'],
  stores: ['id', 'slug', 'name', 'category_id', 'description'],
  products: ['id', 'slug', 'name', 'store_id', 'image', 'description', 'highlights', 'rating', 'reviews', 'featured', 'active'],
  variants: ['id', 'product_id', 'sku', 'name', 'price', 'compare_at', 'stock', 'image', 'active'],
  product_images: ['id', 'product_id', 'variant_id', 'position', 'alt', 'contents'],
  orders: ['id', 'request_id', 'name', 'email', 'address', 'city', 'postcode', 'status', 'subtotal', 'shipping', 'created_at',
    'payment_method', 'payment_status', 'payment_expires', 'stripe_session_id', 'coupon_code', 'discount'],
  order_items: ['id', 'order_id', 'variant_id', 'product_name', 'variant_name', 'sku', 'price', 'quantity'],
  shipments: ['order_id', 'carrier', 'service', 'tracking_number', 'tracking_url', 'untracked', 'version', 'shipped_at'],
  shipment_labels: ['order_id', 'filename', 'mime', 'contents'],
  order_activity: ['id', 'order_id', 'kind', 'title', 'detail', 'created_at'],
  promotions: ['id', 'code', 'name', 'kind', 'amount', 'minimum', 'starts_on', 'ends_on', 'active'],
  settings: ['key', 'value'],
  support_requests: ['id', 'name', 'email', 'topic', 'order_ref', 'message', 'status', 'created_at'],
};
const identities = ['categories', 'stores', 'products', 'variants', 'order_items', 'order_activity', 'promotions'];
const migration = new URL('../supabase/migrations/20261231115625_poundsmarket_core.sql', import.meta.url);
const updates = ['20261231122139_order_fulfilment.sql', '20261231122412_promotions.sql', '20270101130608_product_gallery.sql'];

async function migrateUpdates(client) {
  const applied = [];
  for (const filename of updates) {
    const marker = 'migration:' + filename.split('_')[0];
    const installed = await client.query('SELECT 1 FROM poundsmarket.settings WHERE key=$1', [marker]);
    if (installed.rowCount) continue;
    await client.query(readFileSync(new URL('../supabase/migrations/' + filename, import.meta.url), 'utf8'));
    await client.query('INSERT INTO poundsmarket.settings (key,value) VALUES ($1,$2)', [marker, '1']);
    applied.push(filename);
  }
  return applied;
}

async function migrate() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Set DATABASE_URL in .env.local first.');
  const pool = postgresPool(databaseUrl);
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(812614289)');
      const { rows: [schema] } = await client.query("SELECT to_regnamespace('poundsmarket') AS app_schema");
      if (schema.app_schema) {
        const { rows: [table] } = await client.query("SELECT to_regclass('poundsmarket.settings') AS settings");
        if (!table.settings) throw new Error('The target already has an unrelated poundsmarket schema.');
        const imported = await client.query("SELECT 1 FROM poundsmarket.settings WHERE key = 'sqlite_imported'");
        if (!imported.rowCount) throw new Error('The target schema exists without a completed import. Review it before writing.');
        const updated = await migrateUpdates(client);
        await client.query('COMMIT');
        console.log(updated.length ? `Supabase migrations applied: ${updated.join(', ')}` : 'Supabase is already up to date.');
        return;
      }
      mkdirSync(dataDirectory, { recursive: true });
      const path = join(dataDirectory, 'market.sqlite');
      if (!existsSync(path)) sqliteDb();
      const backupPath = join(dataDirectory, 'market-before-supabase.sqlite');
      if (!existsSync(backupPath)) {
        const local = new DatabaseSync(path, { readOnly: true });
        try { local.prepare('VACUUM INTO ?').run(backupPath); }
        finally { local.close(); }
      }
      await client.query(readFileSync(migration, 'utf8'));
      await migrateUpdates(client);
      const source = new DatabaseSync(backupPath, { readOnly: true });
      const totals = {};
      try {
        for (const [table, knownColumns] of Object.entries(tables)) {
          const present = source.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
          if (!present) continue;
          const available = new Set(source.prepare(`PRAGMA table_info(${table})`).all().map(column => column.name));
          const columns = knownColumns.filter(column => available.has(column));
          const fields = columns.join(',');
          const placeholders = columns.map((_, index) => '$' + (index + 1)).join(',');
          const rows = source.prepare(`SELECT ${fields} FROM ${table}`).iterate();
          totals[table] = 0;
          for (const row of rows) {
            if (table === 'settings' && (row.key === 'sqlite_imported' || row.key.startsWith('migration:'))) continue;
            await client.query(`INSERT INTO poundsmarket.${table} (${fields}) VALUES (${placeholders})`,
              columns.map(column => row[column] instanceof Uint8Array ? Buffer.from(row[column]) : row[column]));
            totals[table]++;
          }
        }
      } finally {
        source.close();
      }
      for (const table of identities) {
        await client.query(`SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE(MAX(id),1), COUNT(*) > 0) FROM poundsmarket.${table}`, ['poundsmarket.' + table]);
      }
      await client.query("INSERT INTO poundsmarket.settings (key,value) VALUES ('sqlite_imported','1')");
      await client.query('COMMIT');
      console.log('Supabase import complete:', totals);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

migrate().catch(error => {
  console.error('Database import failed:', error.code || error.message);
  process.exitCode = 1;
});
