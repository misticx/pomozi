import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { list, put } from '@vercel/blob';

export const CATEGORIES = ['hrana', 'garderoba', 'smestaj', 'prevoz', 'higijena', 'lekovi', 'alat', 'ostalo'];
export const MAX_PIN_FAILS = 10;

export const newId = () => Date.now().toString(36) + randomBytes(4).toString('hex');
export const newToken = () => randomBytes(24).toString('base64url');
export const hash = (s) => createHash('sha256').update(String(s)).digest('hex');
export const validId = (id) => typeof id === 'string' && /^[a-z0-9]{8,32}$/.test(id);

export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function hashPin(pin, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(String(pin), salt, 32).toString('hex') };
}
export const checkPin = (pin, salt, expected) => safeEqual(hashPin(pin, salt).hash, expected);

export function isAdmin(key) {
  const admin = process.env.ADMIN_KEY;
  return Boolean(admin && key && safeEqual(key, admin));
}

export function clean(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

export async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

// Only images uploaded to our own Blob store may be attached to a listing.
export function isOwnBlobUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname.endsWith('.public.blob.vercel-storage.com') && u.pathname.startsWith('/slike/');
  } catch {
    return false;
  }
}

export async function listAll(prefix) {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

// Append-only marker blobs (one per event) so counts come from list(), which is never CDN-cached.
export const addMarker = (prefix) =>
  put(`${prefix}${newId()}`, '1', { access: 'public', addRandomSuffix: true, contentType: 'text/plain' });
