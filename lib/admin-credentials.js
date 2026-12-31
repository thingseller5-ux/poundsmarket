import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const format = /^scrypt:([a-f0-9]{32}):([a-f0-9]{64})$/;

export const normaliseAdminEmail = email => String(email || '').trim().toLowerCase();
export const validAdminPasswordHash = hash => typeof hash === 'string' && format.test(hash);

export async function hashAdminPassword(password) {
  const salt = randomBytes(16);
  const hash = await deriveKey(password, salt, 32);
  return `scrypt:${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function verifyAdminPassword(password, value) {
  const parts = typeof value === 'string' ? format.exec(value) : null;
  if (!parts || typeof password !== 'string' || password.length > 500) return false;
  const [, salt, storedHash] = parts;
  const given = await deriveKey(password, Buffer.from(salt, 'hex'), 32);
  return timingSafeEqual(given, Buffer.from(storedHash, 'hex'));
}
