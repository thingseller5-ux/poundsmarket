import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { sqliteDb } from './sqlite.js';

const scope = new AsyncLocalStorage();
const configuredClients = new WeakSet();
let pool;
let sqliteQueue = Promise.resolve();

export const postgresEnabled = () => Boolean(process.env.DATABASE_URL);

export function postgresPool(connectionString = process.env.DATABASE_URL) {
  const url = new URL(connectionString);
  const certificate = process.env.DATABASE_CA_FILE || url.searchParams.get('sslrootcert') ||
    (url.hostname.endsWith('.supabase.com') || url.hostname.endsWith('.supabase.co')
      ? join(process.cwd(), 'supabase', 'prod-ca-2021.crt') : null);
  for (const name of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) url.searchParams.delete(name);
  return new pg.Pool({
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true, ...(certificate && { ca: readFileSync(certificate, 'utf8') }) },
    max: 5,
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
  if (!pool) {
    pool = postgresPool();
    pool.on('error', error => console.error('PostgreSQL idle connection error', error.code));
  }
  const client = await pool.connect();
  try {
    if (!configuredClients.has(client)) {
      await client.query('SET search_path TO poundsmarket, pg_catalog');
      configuredClients.add(client);
    }
    return await work(client);
  } finally {
    client.release();
  }
}

function useSqlite(work) {
  const pending = sqliteQueue.then(() => work(sqliteDb()));
  sqliteQueue = pending.then(() => undefined, () => undefined);
  return pending;
}

function useDatabase(work) {
  const active = scope.getStore();
  if (active) return work(active);
  if (postgresEnabled()) return usePostgres(client => work({ client, postgres: true }));
  return useSqlite(client => work({ client, postgres: false }));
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

export function transaction(work) {
  return useDatabase(async connection => {
    const { client, postgres } = connection;
    const command = sql => postgres ? client.query(sql) : client.exec(sql);
    await command(postgres ? 'BEGIN' : 'BEGIN IMMEDIATE');
    try {
      const value = await scope.run(connection, work);
      await command('COMMIT');
      return value;
    } catch (error) {
      await command('ROLLBACK');
      throw error;
    }
  });
}
