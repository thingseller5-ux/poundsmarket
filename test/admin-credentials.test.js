import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashAdminPassword, normaliseAdminEmail, validAdminPasswordHash, verifyAdminPassword } from '../lib/admin-credentials.js';

test('admin password hashes are salted and verify only the exact password', async () => {
  const password = 'test-fixture-password-only';
  const first = await hashAdminPassword(password);
  const second = await hashAdminPassword(password);
  assert.ok(validAdminPasswordHash(first));
  assert.notEqual(first, second);
  assert.ok(!first.includes(password));
  assert.ok(await verifyAdminPassword(password, first));
  assert.ok(!await verifyAdminPassword(password.toUpperCase(), first));
  assert.ok(!await verifyAdminPassword(password, 'malformed'));
  assert.equal(normaliseAdminEmail(' Admin@Example.Test '), 'admin@example.test');
});
