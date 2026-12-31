import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runtimeDatabaseUrl } from '../lib/storage.js';

test('runtime uses transaction mode for the Supabase shared pooler', () => {
  const connection = 'postgresql://postgres.example:sample%40pass@aws-0-us-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full';
  const target = new URL(runtimeDatabaseUrl(connection));
  const source = new URL(connection);
  assert.equal(target.port, '6543');
  assert.equal(target.hostname, source.hostname);
  assert.equal(target.username, source.username);
  assert.equal(target.password, source.password);
  assert.equal(target.search, source.search);
  assert.equal(runtimeDatabaseUrl(target.toString()), target.toString());
  const standardPort = new URL('postgresql://example@aws-0-us-east-1.pooler.supabase.com/postgres');
  assert.equal(new URL(runtimeDatabaseUrl(standardPort.toString())).port, '6543');
  const direct = 'postgresql://postgres@db.example.supabase.co:5432/postgres';
  assert.equal(runtimeDatabaseUrl(direct), direct);
});
