import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cookies } from 'next/headers';
import { dataDirectory, one, run } from './db.js';
import { normaliseAdminEmail, validAdminPasswordHash, verifyAdminPassword } from './admin-credentials.js';

const cookieName = 'pm_admin';
const lifetime = 60 * 60 * 12;
export const hostedAdmin = () => Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

function localAdminKey() {
  if (process.env.POUNDSMARKET_ADMIN_KEY) return process.env.POUNDSMARKET_ADMIN_KEY;
  mkdirSync(dataDirectory, { recursive: true });
  const path = join(dataDirectory, 'admin-key.txt');
  try { writeFileSync(path, randomBytes(20).toString('hex') + '\n', { flag: 'wx', mode: 0o600 }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  return readFileSync(path, 'utf8').trim();
}

function adminCredentials() {
  const email = normaliseAdminEmail(process.env.POUNDSMARKET_ADMIN_EMAIL);
  const passwordHash = process.env.POUNDSMARKET_ADMIN_PASSWORD_HASH;
  if (hostedAdmin() || email || passwordHash) {
    if (!email || !validAdminPasswordHash(passwordHash)) return null;
    const environment = hostedAdmin() ? process.env.VERCEL_ENV || 'hosted' : 'local';
    return { email, passwordHash, scope: `poundsmarket:${environment}:${email}` };
  }
  return { key: localAdminKey(), scope: 'poundsmarket:local:key' };
}

export function adminLoginMode() {
  const credentials = adminCredentials();
  if (!credentials) return 'unavailable';
  return credentials.email ? 'password' : 'key';
}

function sessionId(token, credentials) {
  return createHmac('sha256', credentials.passwordHash || credentials.key).update(credentials.scope + ':' + token).digest('hex');
}

export async function adminSession() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  const credentials = adminCredentials();
  return !!(credentials && await one('SELECT 1 FROM admin_sessions WHERE token = ? AND expires > ?', sessionId(token, credentials), Date.now()));
}

export async function startAdminSession(email, password) {
  const credentials = adminCredentials();
  if (!credentials || typeof password !== 'string' || password.length > 500) return false;
  if (credentials.email) {
    const passwordMatches = await verifyAdminPassword(password, credentials.passwordHash);
    if (!passwordMatches || normaliseAdminEmail(email) !== credentials.email) return false;
  } else {
    const expected = Buffer.from(credentials.key);
    const given = Buffer.from(password);
    if (expected.length !== given.length || !timingSafeEqual(given, expected)) return false;
  }
  const token = randomBytes(32).toString('hex');
  await run('DELETE FROM admin_sessions WHERE expires <= ?', Date.now());
  await run('INSERT INTO admin_sessions VALUES (?,?)', sessionId(token, credentials), Date.now() + lifetime * 1000);
  (await cookies()).set(cookieName, token, {
    httpOnly: true, sameSite: 'strict', secure: hostedAdmin() || process.env.POUNDSMARKET_SECURE_COOKIE === '1',
    path: '/', maxAge: lifetime,
  });
  return true;
}

export async function endAdminSession() {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  const credentials = token && adminCredentials();
  if (credentials) await run('DELETE FROM admin_sessions WHERE token = ?', sessionId(token, credentials));
  jar.delete(cookieName);
}
