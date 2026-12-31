import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cookies } from 'next/headers';
import { dataDirectory, one, run } from './db.js';

const cookieName = 'pm_admin';
const lifetime = 60 * 60 * 12;
export const hostedAdmin = () => Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

export function localAdminKey() {
  if (process.env.POUNDSMARKET_ADMIN_KEY) return process.env.POUNDSMARKET_ADMIN_KEY;
  if (hostedAdmin()) return null;
  mkdirSync(dataDirectory, { recursive: true });
  const path = join(dataDirectory, 'admin-key.txt');
  try { writeFileSync(path, randomBytes(20).toString('hex') + '\n', { flag: 'wx', mode: 0o600 }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  return readFileSync(path, 'utf8').trim();
}

export async function adminSession() {
  const token = (await cookies()).get(cookieName)?.value;
  return !!(token && await one('SELECT 1 FROM admin_sessions WHERE token = ? AND expires > ?', token, Date.now()));
}

export async function startAdminSession(key) {
  const adminKey = localAdminKey();
  if (!adminKey) return false;
  const expected = Buffer.from(adminKey);
  const given = Buffer.from(String(key || '').slice(0, 500));
  if (expected.length !== given.length || !timingSafeEqual(given, expected)) return false;
  const token = randomBytes(32).toString('hex');
  await run('DELETE FROM admin_sessions WHERE expires <= ?', Date.now());
  await run('INSERT INTO admin_sessions VALUES (?,?)', token, Date.now() + lifetime * 1000);
  (await cookies()).set(cookieName, token, {
    httpOnly: true, sameSite: 'strict', secure: hostedAdmin() || process.env.POUNDSMARKET_SECURE_COOKIE === '1',
    path: '/', maxAge: lifetime,
  });
  return true;
}

export async function endAdminSession() {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (token) await run('DELETE FROM admin_sessions WHERE token = ?', token);
  jar.delete(cookieName);
}
