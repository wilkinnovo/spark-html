/**
 * spark.json — the whole config. Values prefixed "ENV." resolve from
 * process.env at load time, so secrets never live in the file.
 *
 *   { "db": "sqlite://./dev.db",
 *     "auth": { "table": "users", "identity": "email", "secret": "ENV.SESSION_SECRET" },
 *     "cors": true }
 */
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';

function resolveEnv(v) {
  if (typeof v === 'string' && v.startsWith('ENV.')) {
    const key = v.slice(4);
    const val = process.env[key];
    if (val === undefined) {
      throw new Error(`spark.json references ${v} but ${key} is not set in the environment`);
    }
    return val;
  }
  if (Array.isArray(v)) return v.map(resolveEnv);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, val] of Object.entries(v)) out[k] = resolveEnv(val);
    return out;
  }
  return v;
}

export function loadConfig(root) {
  const file = join(root, 'spark.json');
  const exists = existsSync(file);
  const raw = exists ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const cfg = resolveEnv(raw);
  return {
    // Config-less start (Tier 4.9): with NO spark.json at all, `db` defaults to
    // a local SQLite file, so `bun spark-ssr` runs on a folder holding one
    // index.html — zero files to begin. A spark.json that exists but omits `db`
    // stays deliberately database-free (the markdown-blog templates rely on it).
    db: cfg.db || (exists ? null : 'sqlite://./dev.db'),
    auth: cfg.auth || null,
    // API-only mode: declare the API in HTML, but don't serve the HTML. A page
    // GET returns its bound data as JSON instead of a rendered document. Also
    // set per-page with a bare `api` attribute on a <spark-ssr> block, or at
    // the CLI with --api (options.api). `"api": "hybrid"` (or html:true) serves
    // pages AND the JSON API. Per-page `render` re-enables one page's HTML.
    api: cfg.api ?? false,
    html: cfg.html ?? false,
    // Declarative rate limiting (off by default → only the built-in login
    // limiter runs). `true` = a sane default; an object tunes window/max/key
    // and per method/table/role/route tiers (src/ratelimit.js).
    rateLimit: cfg.rateLimit ?? null,
    // true → every origin; an array → those origins. `{ "origin": … }` (one
    // origin or a list) is the same allowlist, spelled the long way.
    cors: cfg.cors && typeof cfg.cors === 'object' && !Array.isArray(cfg.cors)
      ? [].concat(cfg.cors.origin || [])
      : cfg.cors ?? false,
    // Security posture (SECURITY.md). All default to the safe value.
    //   headers     extra response headers on everything we serve, merged over
    //               the built-in set (nosniff, frame, referrer); a null value
    //               removes one. The place for a Content-Security-Policy.
    //   trustProxy  true when a reverse proxy YOU control fronts the app: the
    //               client address is then the last X-Forwarded-For hop (the
    //               one your proxy appended) and X-Forwarded-Host names the
    //               origin. Off, forwarded headers never decide who a caller is.
    //   openapi     false stops serving /__spark/openapi.json + client.ts.
    //   csrf        false turns off the same-origin check on cookie-carrying
    //               writes (only for an app that needs cross-site form posts).
    headers: cfg.headers || null,
    trustProxy: cfg.trustProxy === true,
    openapi: cfg.openapi !== false,
    csrf: cfg.csrf !== false,
    uploads: cfg.uploads || 'uploads',
    // Cap on any single request body (uploads + JSON), enforced at the socket
    // by Bun before the body is buffered — an over-limit request gets 413 and
    // never reaches a handler. Default 10 MB; `maxBodyMb` in spark.json tunes it.
    maxBodyMb: typeof cfg.maxBodyMb === 'number' ? cfg.maxBodyMb : 10,
    // Declarative mail (Tier 3.8): a module path ("./lib/mail.js" — default
    // export (msg) => …), a { url, from, headers } webhook, or null for the
    // dev logger. Jobs and handlers call mail() the same way regardless.
    mail: cfg.mail || null,
    // Companion-package config, same shapes their build-pipeline steps take:
    // "fonts" → spark-html-font tags in every <head>; "images" → options for
    // the spark-html-image pass `spark-ssr build` runs when it's installed.
    fonts: cfg.fonts || null,
    images: cfg.images || null,
  };
}
