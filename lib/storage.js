import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { attachDatabasePool } from '@vercel/functions';
import pg from 'pg';
import { sqliteDb } from './sqlite.js';

const scope = new AsyncLocalStorage();
const runtimePool = Symbol.for('poundsmarket.postgresPool');
let sqliteQueue = Promise.resolve();

export const postgresEnabled = () => Boolean(process.env.DATABASE_URL);

export function runtimeDatabaseUrl(connectionString) {
  const url = new URL(connectionString);
  if (url.hostname.endsWith('.pooler.supabase.com') && (!url.port || url.port === '5432')) {
    url.port = '6543';
  }
  return url.toString();
}

export function postgresPool(connectionString = process.env.DATABASE_URL, { max = 5, idleTimeoutMillis = 10000 } = {}) {
  const url = new URL(connectionString);
  const certificate = process.env.DATABASE_CA_FILE || url.searchParams.get('sslrootcert') ||
    (url.hostname.endsWith('.supabase.com') || url.hostname.endsWith('.supabase.co')
      ? join(process.cwd(), 'supabase', 'prod-ca-2021.crt') : null);
  for (const name of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) url.searchParams.delete(name);
  return new pg.Pool({
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true, ...(certificate && { ca: readFileSync(certificate, 'utf8') }) },
    max,
    idleTimeoutMillis,
    connectionTimeoutMillis: 8000,
    statement_timeout: 12000,
    application_name: 'poundsmarket',
    types: {
      getTypeParser(type, format) {
        if (type === 20 && format !== 'binary') return value => {
          const number = Number(value);
          if (!Number.isSafeInteger(number)) throw new Error('Database integer exceeds the supported range.');
          return number;
        };
        return pg.types.getTypeParser(type, format);
      },
    },
  });
}

async function usePostgres(work) {
  if (!globalThis[runtimePool]) {
    const pool = postgresPool(runtimeDatabaseUrl(process.env.DATABASE_URL), { max: 1, idleTimeoutMillis: 5000 });
    pool.on('error', error => console.error('PostgreSQL idle connection error', error.code));
    attachDatabasePool(pool);
    globalThis[runtimePool] = pool;
  }
  const client = await globalThis[runtimePool].connect();
  const connection = { client, postgres: true, discard: false };
  try {
    return await inTransaction(connection, work);
  } finally {
    client.release(connection.discard);
  }
}

function useSqlite(work) {
  const pending = sqliteQueue.then(() => work(sqliteDb()));
  sqliteQueue = pending.then(() => undefined, () => undefined);
  return pending;
}

function useDatabase(work, sqliteTransaction = false) {
  const active = scope.getStore();
  if (active) return work(active);
  if (postgresEnabled()) return usePostgres(work);
  return useSqlite(client => {
    const connection = { client, postgres: false };
    return sqliteTransaction ? inTransaction(connection, work) : work(connection);
  });
}

function execute(sql, params, write) {
  return useDatabase(async ({ client, postgres }) => {
    if (postgres) {
      let index = 0;
      const query = sql.replace(/\?/g, () => '$' + ++index);
      const result = await client.query(query, params);
      return write ? result.rowCount : result.rows;
    }
    const statement = client.prepare(sql);
    return write ? Number(statement.run(...params).changes) : statement.all(...params).map(row => ({ ...row }));
  });
}

export const all = (sql, ...params) => execute(sql, params, false);
export const one = async (sql, ...params) => (await all(sql, ...params))[0];
export const run = (sql, ...params) => execute(sql, params, true);
export const forUpdate = () => postgresEnabled() ? ' FOR UPDATE' : '';

async function inTransaction(connection, work) {
  const { client, postgres } = connection;
  const command = sql => postgres ? client.query(sql) : client.exec(sql);
  try {
    // Supavisor can change the backend between transactions.
    await command(postgres ? 'BEGIN; SET LOCAL search_path TO poundsmarket, pg_catalog' : 'BEGIN IMMEDIATE');
    const value = await scope.run(connection, () => work(connection));
    await command('COMMIT');
    return value;
  } catch (error) {
    try { await command('ROLLBACK'); }
    catch { connection.discard = true; }
    throw error;
  }
}

export const transaction = work => useDatabase(work, true);
