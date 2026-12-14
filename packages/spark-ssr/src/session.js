/**
 * Sessions + flash — HMAC-signed, cookie-carried, stateless.
 *
 * A session is `base64url(JSON payload) + '.' + HMAC-SHA256(data, secret)`
 * in an HttpOnly spark_session cookie; a flash is the same signature scheme
 * over a bare string in a read-once spark_flash cookie. Verification uses
 * timingSafeEqual and any malformed/forged value reads as null — never an
 * exception on the request path.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

const b64 = (buf) => Buffer.from(buf).toString('base64url');

// Every session is stamped with its issue time (`iat`, seconds). The
// signature alone never expires, so a cookie copied off a shared machine
// would work forever; readSession() refuses one older than `maxAge`.
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // seconds — auth.maxAge overrides

export function signSession(payload, secret) {
  const data = b64(JSON.stringify({ iat: Math.floor(Date.now() / 1000), ...payload }));
  const mac = createHmac('sha256', secret).update(data).digest('base64url');
  return data + '.' + mac;
}

export function readSession(cookieHeader, secret, maxAge = SESSION_MAX_AGE) {
  const jar = {};
  for (const part of String(cookieHeader || '').split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0) jar[part.slice(0, i).trim()] = part.slice(i + 1);
  }
  const raw = jar.spark_session;
  if (!raw) return null;
  const [data, mac] = raw.split('.');
  if (!data || !mac) return null;
  const expect = createHmac('sha256', secret).update(data).digest('base64url');
  try {
    if (!timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return null;
    const session = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!session || typeof session !== 'object') return null;
    // Expired, post-dated, or issued before sessions carried `iat` → signed out.
    const age = Date.now() / 1000 - session.iat;
    if (!(age >= -60 && age <= maxAge)) return null;
    return session;
  } catch { return null; }
}

export const SESSION_COOKIE = (value, { clear = false, secure = false } = {}) =>
  `spark_session=${clear ? '' : value}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}${clear ? '; Max-Age=0' : ''}`;

// One-shot flash messages: a signed, read-once cookie. Set on a form's success
// 303 (flash="…") and exposed as ambient {flash} on the very next page, then
// cleared — the "Saved!" / "Signed out" toast every app needs, no state store.
export function signFlash(msg, secret) {
  const data = b64(String(msg));
  return data + '.' + createHmac('sha256', secret).update(data).digest('base64url');
}

export function readFlash(cookieHeader, secret) {
  const raw = String(cookieHeader || '').split(/;\s*/)
    .map((p) => p.split('=')).find((kv) => kv[0].trim() === 'spark_flash');
  if (!raw || !raw[1]) return null;
  const [data, mac] = raw[1].split('.');
  if (!data || !mac) return null;
  const expect = createHmac('sha256', secret).update(data).digest('base64url');
  try {
    if (!timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return null;
    return Buffer.from(data, 'base64url').toString('utf8');
  } catch { return null; }
}

export const FLASH_COOKIE = (value, { clear = false, secure = false } = {}) =>
  `spark_flash=${clear ? '' : value}; Path=/; SameSite=Lax${secure ? '; Secure' : ''}${clear ? '; Max-Age=0' : ''}`;

// A cookie we issue must carry `Secure` whenever the request reached us over
// HTTPS — directly (url is https) or through a TLS-terminating reverse proxy
// that sets X-Forwarded-Proto: https (the one forwarded header we trust; see
// SECURITY.md). Without it a session cookie would also ride a plaintext hop.
export const isHttps = (proto, xfProto) =>
  proto === 'https:' || String(xfProto || '').split(',')[0].trim() === 'https';

// Roles in one column: an is_admin (or role) column on the auth table
// unlocks guard="session.is_admin" and unscoped reads for admins.
export const isAdmin = (s) => !!s && (s.is_admin === 1 || s.is_admin === true || s.role === 'admin');
