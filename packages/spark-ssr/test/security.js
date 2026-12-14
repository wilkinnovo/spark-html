/**
 * spark-ssr — the M3.3 security pass, exercised against real temp projects.
 * Runs under `bun` (Bun.serve / bun:sqlite are the product); the root
 * `npm test` chain invokes it through scripts/test-bun.mjs.
 *
 * Every test here is written to FAIL if its protection is removed — that is
 * the whole point of a security suite (check-by-reading proves nothing). The
 * checklist lives in packages/spark-ssr/SECURITY.md; each item maps to a test
 * below. `localPath` is unit-covered inline; the rest go end-to-end through
 * a running server, the way an attacker reaches them.
 */
import { strict as assert } from 'node:assert';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { serve } from '../src/index.js';
import { localPath } from '../src/request.js';

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log(`  ✅ ${name}`); }
  catch (e) { fail++; console.log(`  ❌ ${name}\n     ${e.stack || e.message}`); }
}

console.log('\nspark-ssr security (M3.3)');

// A project with auth + a scoped notes table and a page that reads {session}
// and posts a note through the no-JS form path (so _redirect is in play).
function makeAuthApp(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), 'spark-ssr-sec-'));
  writeFileSync(join(root, 'spark.json'), JSON.stringify({
    db: 'sqlite::memory:',
    auth: { table: 'users', identity: 'email', secret: 'sec-test-secret' },
    ...extra,
  }));
  mkdirSync(join(root, 'pages'), { recursive: true });
  writeFileSync(join(root, 'pages', 'index.html'),
    '<p id="who">{session ? session.email : \'anon\'}</p>\n'
    + '<spark-ssr table="notes" />\n'
    + '<template each="n in notes"><p class="note">{n.body}</p></template>\n'
    + '<form method="post" action="/api/notes">\n'
    + '  <input name="body" required>\n'
    + '  <input type="hidden" name="_redirect" value="/">\n'
    + '  <button>add</button>\n'
    + '</form>');
  return root;
}

async function signup(B, email = 'me@x.com', password = 'secret') {
  await fetch(`${B}/api/users`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
}
async function login(B, opts = {}) {
  const r = await fetch(`${B}/api/users?auth`, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html', ...(opts.headers || {}) },
    body: `email=me%40x.com&password=${opts.password ?? 'secret'}`,
  });
  return r;
}

// ── open redirect / header injection through _redirect (and ?next) ──────────
await test('localPath rejects protocol-relative, backslash, absolute-URL and CRLF targets', () => {
  assert.equal(localPath('/dashboard'), '/dashboard');
  assert.equal(localPath('/a?b=1&c=2'), '/a?b=1&c=2');
  for (const bad of ['//evil.com', '/\\evil.com', 'http://evil', 'evil', '', null, undefined, '/x\r\nSet-Cookie: y=1']) {
    assert.equal(localPath(bad), null, `must reject ${JSON.stringify(bad)}`);
  }
});

await test('no-JS form: a hostile _redirect can never send the browser off-origin', async () => {
  const root = makeAuthApp();
  const s = await serve({ root, port: 0, quiet: true });
  const B = `http://localhost:${s.port}`;
  try {
    await signup(B);
    const cookie = (await login(B)).headers.get('set-cookie').split(';')[0];
    const post = (redir) => fetch(`${B}/api/notes`, {
      method: 'POST', redirect: 'manual',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html', referer: `${B}/` },
      body: `body=hi&_redirect=${encodeURIComponent(redir)}`,
    });
    for (const target of ['//evil.com', '/\\evil.com', 'https://evil.com/x']) {
      const r = await post(target);
      assert.equal(r.status, 303, 'form still redirects');
      const loc = r.headers.get('location');
      // The whole point: the Location must stay on THIS origin — never the host
      // the attacker tried to smuggle in via a protocol-relative / absolute URL.
      assert.ok(!/evil\.com/.test(loc), `open redirect leaked: ${loc}`);
      assert.ok(loc.startsWith('/') && !loc.startsWith('//'), `not a safe local path: ${loc}`);
    }
    // A legitimate local target is honored.
    assert.equal((await post('/done')).headers.get('location'), '/done', 'valid local redirect preserved');
  } finally { await s.stop?.(); }
});

// ── Secure cookie flag on HTTPS (trusted X-Forwarded-Proto) ─────────────────
await test('session cookie gets Secure over HTTPS, and not over plain HTTP', async () => {
  const root = makeAuthApp();
  const s = await serve({ root, port: 0, quiet: true });
  const B = `http://localhost:${s.port}`;
  try {
    await signup(B);
    const plain = await login(B);
    const plainCookie = plain.headers.get('set-cookie') || '';
    assert.ok(plainCookie.includes('spark_session='), 'logged in over http');
    assert.ok(!/;\s*Secure/i.test(plainCookie), 'no Secure over plain http (would break the cookie)');

    const https = await login(B, { headers: { 'x-forwarded-proto': 'https' } });
    const httpsCookie = https.headers.get('set-cookie') || '';
    assert.ok(/;\s*Secure/i.test(httpsCookie), 'Secure set when the proxy reports https');
    assert.ok(/HttpOnly/i.test(httpsCookie) && /SameSite=Lax/i.test(httpsCookie), 'HttpOnly + SameSite intact');
  } finally { await s.stop?.(); }
});

// ── /login brute-force rate limiting ────────────────────────────────────────
await test('login is rate-limited per IP — a burst of bad attempts hits 429', async () => {
  const root = makeAuthApp();
  const s = await serve({ root, port: 0, quiet: true });
  const B = `http://localhost:${s.port}`;
  try {
    await signup(B);
    let saw429 = false, sawEarly401 = false;
    for (let i = 0; i < 25; i++) {
      const r = await login(B, { password: 'wrong' });
      if (i < 5 && r.status === 401) sawEarly401 = true;
      if (r.status === 429) { saw429 = true; break; }
    }
    assert.ok(sawEarly401, 'first attempts answer 401 (limiter not tripping immediately)');
    assert.ok(saw429, 'a sustained burst is eventually blocked with 429');
  } finally { await s.stop?.(); }
});

// ── request-body / upload size ceiling ──────────────────────────────────────
await test('an over-limit request body is rejected at the socket (413), under limit is fine', async () => {
  const root = makeAuthApp({ maxBodyMb: 0.01 }); // ~10 KB ceiling
  const s = await serve({ root, port: 0, quiet: true });
  const B = `http://localhost:${s.port}`;
  try {
    await signup(B);
    const cookie = (await login(B)).headers.get('set-cookie').split(';')[0];
    // Over the ceiling → rejected at the socket (413) before it ever buffers.
    const big = await fetch(`${B}/api/notes`, {
      method: 'POST', headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ body: 'x'.repeat(50_000) }),
    }).catch((e) => ({ status: 413, _err: String(e) }));
    assert.equal(big.status, 413, 'oversize body → 413');

    const small = await fetch(`${B}/api/notes`, {
      method: 'POST', headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ body: 'ok' }),
    });
    assert.ok(small.status < 400, `small body accepted (${small.status})`);
  } finally { await s.stop?.(); }
});

// ── production requires an explicit session secret ──────────────────────────
await test('production (watch:false) with auth but no secret fails hard at startup', async () => {
  const root = mkdtempSync(join(tmpdir(), 'spark-ssr-sec-'));
  writeFileSync(join(root, 'spark.json'),
    JSON.stringify({ db: 'sqlite::memory:', auth: { table: 'users', identity: 'email' } }));
  mkdirSync(join(root, 'pages'), { recursive: true });
  writeFileSync(join(root, 'pages', 'index.html'), '<h1>home</h1>');

  await assert.rejects(
    () => serve({ root, port: 0, quiet: true, watch: false }),
    /auth\.secret/,
    'must refuse to start a production auth server with an ephemeral key',
  );
  // With a secret it starts fine.
  const ok = await serve({ root, port: 0, quiet: true, watch: false, config: { auth: { table: 'users', identity: 'email', secret: 'x' } } });
  assert.ok(ok.port > 0, 'starts once a secret is supplied');
  await ok.stop?.();
});

// ── SQL identifier allowlist: ?sort can't inject ────────────────────────────
await test('?sort is allowlisted against real columns — injection is ignored, not executed', async () => {
  const root = makeAuthApp();
  const s = await serve({ root, port: 0, quiet: true });
  const B = `http://localhost:${s.port}`;
  try {
    await signup(B);
    const cookie = (await login(B)).headers.get('set-cookie').split(';')[0];
    // Seed a couple of scoped notes.
    for (const body of ['alpha', 'bravo']) {
      await fetch(`${B}/api/notes`, {
        method: 'POST', headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ body }),
      });
    }
    // A valid sort works…
    const sorted = await fetch(`${B}/api/notes?sort=body:desc`, { headers: { cookie } });
    assert.equal(sorted.status, 200);
    const rows = await sorted.json();
    assert.deepEqual(rows.map((r) => r.body), ['bravo', 'alpha'], 'valid sort applied');
    // …and an injection attempt is silently ignored (200, rows intact) rather
    // than reaching SQL (which would 500). If the allowlist were removed the
    // bogus identifier would raise a SQL error and this would not be 200.
    const evil = await fetch(`${B}/api/notes?sort=${encodeURIComponent('body; DROP TABLE notes;--')}`, { headers: { cookie } });
    assert.equal(evil.status, 200, 'injection did not reach SQL');
    assert.equal((await evil.json()).length, 2, 'notes table intact after the attempt');
  } finally { await s.stop?.(); }
});

// ── path traversal + server-dir exposure on static serving ──────────────────
await test('traversal out of the project root is refused (404, no file contents)', async () => {
  const root = makeAuthApp();
  mkdirSync(join(root, 'public'), { recursive: true });
  writeFileSync(join(root, 'public', 'ok.txt'), 'public-ok');
  // A secret OUTSIDE the project root — the real escape target. `..` is sent
  // percent-encoded so fetch() doesn't normalize it away before it hits us.
  writeFileSync(join(root, '..', 'sec-outside.txt'), 'TOP SECRET');
  const s = await serve({ root, port: 0, quiet: true });
  const B = `http://localhost:${s.port}`;
  try {
    assert.equal(await (await fetch(`${B}/ok.txt`)).text(), 'public-ok', 'real asset serves');
    for (const attack of [
      '/%2e%2e/sec-outside.txt',
      '/uploads/%2e%2e%2f%2e%2e%2fsec-outside.txt',
      '/public/%2e%2e%2f%2e%2e%2fsec-outside.txt',
    ]) {
      const r = await fetch(`${B}${attack}`);
      assert.ok(!(await r.text()).includes('TOP SECRET'), `traversal leaked a file via ${attack}`);
      assert.equal(r.status, 404, `traversal attempt should 404 (${attack})`);
    }
  } finally { await s.stop?.(); }
});

await test('server-only source trees (node_modules/, jobs/, lib/) are never served as static', async () => {
  const root = makeAuthApp();
  for (const [dir, file, body] of [
    ['node_modules/pkg', 'index.js', 'const KEY="nm-leak"'],
    ['jobs', 'notify.js', 'const S="job-leak"'],
    ['lib', 'mail.js', 'const APIKEY="mail-leak"'],
  ]) {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, file), body);
  }
  const s = await serve({ root, port: 0, quiet: true });
  const B = `http://localhost:${s.port}`;
  try {
    for (const [p, marker] of [
      ['/node_modules/pkg/index.js', 'nm-leak'],
      ['/jobs/notify.js', 'job-leak'],
      ['/lib/mail.js', 'mail-leak'],
    ]) {
      const r = await fetch(`${B}${p}`);
      assert.ok(!(await r.text()).includes(marker), `${p} leaked server-side source`);
      assert.equal(r.status, 404, `${p} should 404`);
    }
  } finally { await s.stop?.(); }
});

// ── response-cache: an authenticated request never gets an anonymous entry ───
await test('response cache is anon-only — a request with a session cookie bypasses it', async () => {
  const root = makeAuthApp();
  // Production so the response cache is live (dev always re-renders).
  const s = await serve({ root, port: 0, quiet: true, watch: false, config: { auth: { table: 'users', identity: 'email', secret: 'x' } } });
  const B = `http://localhost:${s.port}`;
  try {
    await signup(B);
    // Warm the cache with an anonymous view.
    const anon = await (await fetch(`${B}/`)).text();
    assert.ok(/id="who">anon</.test(anon), 'anon sees the logged-out view');
    const cookie = (await login(B)).headers.get('set-cookie').split(';')[0];
    // The authenticated request must NOT be served the cached anon HTML.
    const authed = await (await fetch(`${B}/`, { headers: { cookie } })).text();
    assert.ok(/id="who">me@x\.com</.test(authed), 'cookie request bypasses the anon cache');
  } finally { await s.stop?.(); }
});

// ── signup integrity: unique identity + server-side required fields ─────────
await test('signup rejects a duplicate identity (409) — no dead second account', async () => {
  const root = makeAuthApp();
  const s = await serve({ root, port: 0, quiet: true });
  const B = `http://localhost:${s.port}`;
  try {
    const first = await fetch(`${B}/api/users`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'dup@test.com', password: 'password123' }),
    });
    assert.equal(first.status, 201, 'first signup succeeds');
    const second = await fetch(`${B}/api/users`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'dup@test.com', password: 'different456' }),
    });
    assert.equal(second.status, 409, 'duplicate identity must be rejected');
    const j = await second.json();
    assert.ok(j.errors && /already registered/.test(j.errors.email), 'error names the problem');
    // The first account still logs in fine.
    const ok = await fetch(`${B}/api/users?auth`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'dup@test.com', password: 'password123' }),
    });
    assert.equal(ok.status, 200, 'original account unaffected');
  } finally { await s.stop?.(); }
});

await test('signup enforces required identity + password server-side (built-in screen is never file-scanned)', async () => {
  const root = makeAuthApp();
  const s = await serve({ root, port: 0, quiet: true });
  const B = `http://localhost:${s.port}`;
  try {
    for (const body of [{ email: 'nopass@test.com' }, { password: 'secret123' }, { email: '   ', password: 'x' }]) {
      const r = await fetch(`${B}/api/users`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(r.status, 422, `must reject ${JSON.stringify(body)} — a null-password row can never log in`);
    }
  } finally { await s.stop?.(); }
});

await test('PATCH cannot move an account onto another account\'s identity', async () => {
  const root = makeAuthApp();
  const s = await serve({ root, port: 0, quiet: true });
  const B = `http://localhost:${s.port}`;
  try {
    await signup(B); // me@x.com → id 1
    await signup(B, 'other@x.com', 'secret2');
    const cookie = (await login(B)).headers.get('set-cookie').split(';')[0];
    const r = await fetch(`${B}/api/users/1`, {
      method: 'PATCH', headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ email: 'other@x.com' }),
    });
    assert.equal(r.status, 409, 'identity collision via PATCH must be rejected');
  } finally { await s.stop?.(); }
});

await test('auth-table GET never enumerates accounts — anon 401, session own row only, admin all', async () => {
  const root = makeAuthApp();
  const s = await serve({ root, port: 0, quiet: true });
  const B = `http://localhost:${s.port}`;
  try {
    await signup(B, 'admin@x.com', 'secret1');  // will get is_admin below
    await signup(B, 'victim@x.com', 'secret2'); // the row that must not leak
    // Grant the role BEFORE any login: bun:sqlite caches prepared statements
    // per SQL string, so a `SELECT *` prepared pre-ALTER would not see the
    // new column (a harness artifact — real schemas exist before logins).
    await s.db.query('ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0');
    await s.db.query("UPDATE users SET is_admin = 1 WHERE email = 'admin@x.com'");
    // The leak this closes (bugs.md #7): GET /api/users used to answer 200
    // with every registered email to any unauthenticated caller.
    const anon = await fetch(`${B}/api/users`);
    assert.equal(anon.status, 401, 'unauthenticated GET must not enumerate accounts');
    // A logged-in non-admin reads exactly their own row, nobody else's.
    const asUser = async (email, password) => (await fetch(`${B}/api/users?auth`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })).headers.get('set-cookie').split(';')[0];
    const cookie = await asUser('victim@x.com', 'secret2');
    const rows = await (await fetch(`${B}/api/users`, { headers: { cookie } })).json();
    assert.deepEqual(rows.map((r) => r.email), ['victim@x.com'], 'a session reads only its own row');
    assert.ok(rows.every((r) => !('password' in r)), 'no hash even on the own row');
    // Admins still read the full table (the admin-screen use case).
    const adminCookie = await asUser('admin@x.com', 'secret1');
    const all = await (await fetch(`${B}/api/users`, { headers: { cookie: adminCookie } })).json();
    assert.deepEqual(all.map((r) => r.email).sort(), ['admin@x.com', 'victim@x.com'], 'admins read the full table');
    assert.ok(all.every((r) => !('password' in r)), 'no hashes on the admin read either');
  } finally { await s.stop?.(); }
});

// ── Rate limiting (improve-spark-ssr §2) ────────────────────────────────────
// Each assertion fails if the limiter is removed or its resolution ladder breaks.

function makeRateApp(rateLimit, page) {
  const root = mkdtempSync(join(tmpdir(), 'spark-ssr-rl-'));
  writeFileSync(join(root, 'spark.json'), JSON.stringify({ db: 'sqlite::memory:', rateLimit }));
  mkdirSync(join(root, 'pages'), { recursive: true });
  writeFileSync(join(root, 'pages', 'index.html'), page || '<spark-ssr table="notes" />');
  return root;
}

await test('rate limit: over the window → 429 with Retry-After', async () => {
  const s = await serve({ root: makeRateApp({ window: '1m', max: 3, key: 'ip' }), port: 0, quiet: true, watch: false });
  const B = `http://localhost:${s.port}`;
  try {
    for (let i = 0; i < 3; i++) assert.equal((await fetch(`${B}/api/notes`)).status, 200, `req ${i + 1} allowed`);
    const over = await fetch(`${B}/api/notes`);
    assert.equal(over.status, 429, '4th request over max=3 is blocked');
    assert.ok(Number(over.headers.get('retry-after')) >= 1, 'Retry-After names the wait');
    assert.equal((await over.json()).status, 429, 'JSON body names the limit');
  } finally { await s.stop(true); }
});

await test('rate limit: default off — no config means no throttling', async () => {
  const s = await serve({ root: makeRateApp(null), port: 0, quiet: true, watch: false });
  const B = `http://localhost:${s.port}`;
  try {
    for (let i = 0; i < 10; i++) assert.equal((await fetch(`${B}/api/notes`)).status, 200, 'unthrottled by default');
  } finally { await s.stop(true); }
});

await test('rate limit: inline rate= attribute throttles its route', async () => {
  const s = await serve({ root: makeRateApp(true, '<spark-ssr table="notes" rate="2/1m" />'), port: 0, quiet: true, watch: false });
  const B = `http://localhost:${s.port}`;
  try {
    assert.equal((await fetch(`${B}/api/notes`)).status, 200, 'req 1');
    assert.equal((await fetch(`${B}/api/notes`)).status, 200, 'req 2');
    assert.equal((await fetch(`${B}/api/notes`)).status, 429, 'inline rate="2/1m" blocks the 3rd');
  } finally { await s.stop(true); }
});

await test('rate limit: config route override beats the coarser default', async () => {
  const s = await serve({
    root: makeRateApp({ window: '1m', max: 100, routes: { 'GET /api/notes': { max: 1 } } }),
    port: 0, quiet: true, watch: false,
  });
  const B = `http://localhost:${s.port}`;
  try {
    assert.equal((await fetch(`${B}/api/notes`)).status, 200, 'first allowed');
    assert.equal((await fetch(`${B}/api/notes`)).status, 429, 'exact-route max=1 wins over global max=100');
  } finally { await s.stop(true); }
});

// ═════════════════════════════════════════════════════════════════════════
// The 1.7.0 hardening pass. Same rule as above: every test fails when its
// protection is taken out.
// ═════════════════════════════════════════════════════════════════════════
import { signSession, readSession } from '../src/session.js';
import { inside } from '../src/static.js';

const SECRET = 'sec-test-secret';
const jsonPost = (url, body, headers = {}, method = 'POST') => fetch(url, {
  method, redirect: 'manual', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
});
const cookieFor = (session) => 'spark_session=' + signSession(session, SECRET);

// An app with an admin-only page whose data is NOT user-scoped: a named
// SELECT over the auth table, exactly what an admin dashboard writes.
function makeGuardApp(extra = {}, files = {}) {
  const root = makeAuthApp(extra);
  mkdirSync(join(root, 'seed'), { recursive: true });
  writeFileSync(join(root, 'seed', 'users.json'), JSON.stringify([
    { email: 'root@x.com', password: 'rootpw', is_admin: 1, role: 'admin' },
  ]));
  writeFileSync(join(root, 'pages', 'admin.html'),
    '<spark-ssr guard="session && session.is_admin" status="403" />\n'
    + '<spark-ssr table="users" seed="./seed/users.json" />\n'
    + '<spark-ssr>\n everyone = SELECT email FROM users\n</spark-ssr>\n'
    + '<template each="u in everyone"><p class="u">{u.email}</p></template>\n'
    + '<button onclick="refresh()">reload</button>');
  // A guard that reads a DECLARED SOURCE (not the session).
  writeFileSync(join(root, 'pages', 'owner.html'),
    '<spark-ssr guard="owner" status="403" />\n'
    + '<spark-ssr>\n owner = SELECT id FROM users WHERE id = :session.id AND is_admin = 1\n</spark-ssr>\n'
    + '<p id="in">OWNER-ONLY</p>');
  for (const [f, body] of Object.entries(files)) {
    mkdirSync(join(root, f, '..'), { recursive: true });
    writeFileSync(join(root, f), body);
  }
  return root;
}
async function withServer(root, fn, opts = {}) {
  const s = await serve({ root, port: 0, quiet: true, watch: false, ...opts });
  try { await fn(`http://localhost:${s.port}`, s); } finally { await s.stop(true); }
}

// ── a guard covers every door into the page's data ──────────────────────────
await test('guard: the hydration data, the page component and api-mode JSON refuse what the page refuses', async () => {
  await withServer(makeGuardApp(), async (B) => {
    assert.equal((await fetch(`${B}/admin`, { redirect: 'manual' })).status, 403, 'the page itself is guarded');
    for (const door of ['/__spark/data/admin.json', '/__spark/data/admin.js', '/__spark/page/admin']) {
      const r = await fetch(B + door);
      const body = await r.text();
      assert.equal(r.status, 403, `${door} must refuse an anonymous caller`);
      assert.ok(!body.includes('root@x.com') && !body.includes('everyone'), `${door} must not leak rows or markup`);
    }
    // A signed-in non-admin is refused too…
    const user = cookieFor({ id: 99, email: 'u@x.com' });
    assert.equal((await fetch(`${B}/__spark/data/admin.json`, { headers: { cookie: user } })).status, 403);
    // …and the admin still gets the data (the guard is a guard, not a wall).
    const admin = cookieFor({ id: 1, email: 'root@x.com', is_admin: 1 });
    const ok = await fetch(`${B}/__spark/data/admin.json`, { headers: { cookie: admin } });
    assert.equal(ok.status, 200);
    assert.ok((await ok.text()).includes('root@x.com'), 'the admin reads the page data');
    assert.equal((await fetch(`${B}/__spark/page/admin`, { headers: { cookie: admin } })).status, 200);
  });
  // api mode: the page GET answers JSON — same guard.
  await withServer(makeGuardApp({ api: true }), async (B) => {
    const r = await fetch(`${B}/admin`);
    assert.equal(r.status, 403, 'api-mode page JSON is guarded');
    assert.ok(!(await r.text()).includes('root@x.com'));
  });
});

// ── request input can never stand in for a source, a guard or an ambient ────
await test('scope: a query key cannot satisfy a guard, shadow a source, or forge an ambient', async () => {
  await withServer(makeGuardApp(), async (B) => {
    assert.equal((await fetch(`${B}/owner`)).status, 403, 'anonymous is refused');
    const r = await fetch(`${B}/owner?owner=1`);
    assert.equal(r.status, 403, '?owner=1 must not stand in for the `owner` query');
    assert.ok(!(await r.text()).includes('OWNER-ONLY'));
    // ?session= / ?flash= / ?path= are ambients, never caller-supplied.
    const html = await (await fetch(`${B}/?session=x&flash=PWNED-FLASH&path=/evil&notes=zzz`)).text();
    assert.ok(html.includes('anon'), '?session= does not sign anyone in');
    assert.ok(!html.includes('PWNED-FLASH'), '?flash= is not a flash message');
  });
});

// ── mass assignment: roles are not a signup field ───────────────────────────
await test('auth table: signup and self-PATCH cannot set is_admin / role; an admin can', async () => {
  await withServer(makeGuardApp(), async (B) => {
    const r = await jsonPost(`${B}/api/users`, { email: 'evil@x.com', password: 'p', is_admin: 1, role: 'admin' });
    assert.equal(r.status, 201, 'the signup itself still works');
    const made = await r.json();
    assert.ok(!made.is_admin && made.role !== 'admin', 'role columns in a signup body are dropped');
    const login = await jsonPost(`${B}/api/users?auth`, { email: 'evil@x.com', password: 'p' });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const session = readSession(cookie, SECRET);
    assert.ok(!session.is_admin && session.role !== 'admin', 'the new account is not an admin');
    // Self-PATCH: the name changes, the role does not.
    const p = await jsonPost(`${B}/api/users/${made.id}`, { is_admin: 1, role: 'admin', email: 'evil2@x.com' }, { cookie }, 'PATCH');
    const patched = await p.json();
    assert.equal(patched.email, 'evil2@x.com', 'ordinary columns still update');
    assert.ok(!patched.is_admin && patched.role !== 'admin', 'a self-PATCH cannot promote');
    // The account still cannot list the user table.
    const relog = await jsonPost(`${B}/api/users?auth`, { email: 'evil2@x.com', password: 'p' });
    const list = await (await fetch(`${B}/api/users`, { headers: { cookie: relog.headers.get('set-cookie').split(';')[0] } })).json();
    assert.equal(list.length, 1, 'still sees only its own row');
    // An admin session may write roles (its own row — PATCH is own-account).
    const adminLogin = await jsonPost(`${B}/api/users?auth`, { email: 'root@x.com', password: 'rootpw' });
    const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];
    const ap = await (await jsonPost(`${B}/api/users/1`, { role: 'owner' }, { cookie: adminCookie }, 'PATCH')).json();
    assert.equal(ap.role, 'owner', 'an admin session writes role columns');
  });
});

// ── password hashes never leave the auth table ──────────────────────────────
await test('auth table as a page source: rows reach the page and its data endpoint without the password', async () => {
  const root = makeGuardApp();
  writeFileSync(join(root, 'pages', 'profile.html'),
    '<spark-ssr table="users" />\n<template each="u in users"><p>{u.email}|{u.password}|</p></template>\n<button onclick="refresh()">r</button>');
  await withServer(root, async (B) => {
    const admin = cookieFor({ id: 1, email: 'root@x.com', is_admin: 1 });
    for (const path of ['/profile', '/__spark/data/profile.json']) {
      const body = await (await fetch(B + path, { headers: { cookie: admin } })).text();
      assert.ok(body.includes('root@x.com'), `${path} carries the row`);
      assert.ok(!/\$argon2|\$2[aby]\$|rootpw/.test(body), `${path} must not carry a password hash`);
    }
  });
});

// ── uploads are a stranger's file on our origin ─────────────────────────────
await test('uploads: active content downloads in a sandbox; passive media is served as itself', async () => {
  const root = makeAuthApp();
  writeFileSync(join(root, 'pages', 'up.html'),
    '<spark-ssr table="notes" />\n<form method="post" action="/api/notes" enctype="multipart/form-data">'
    + '<input name="body"><input type="file" name="file"><button>add</button></form>'
    + '<template each="n in notes"><img src="{n.file}"></template>');
  await withServer(root, async (B) => {
    await signup(B);
    const cookie = (await login(B)).headers.get('set-cookie').split(';')[0];
    const put = async (name, type, body) => {
      const fd = new FormData();
      fd.set('body', 'x');
      fd.set('file', new File([body], name, { type }));
      const made = await (await fetch(`${B}/api/notes`, { method: 'POST', body: fd, headers: { cookie } })).json();
      return fetch(B + made.file);
    };
    for (const [name, type] of [['x.html', 'text/html'], ['x.SVG', 'image/svg+xml'], ['x.xhtml', 'application/xhtml+xml'], ['x.js', 'text/javascript'], ['x', 'application/octet-stream']]) {
      const r = await put(name, type, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(document.domain)</script></svg>');
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('content-disposition'), 'attachment', `${name} must download, not render`);
      assert.match(r.headers.get('content-security-policy') || '', /sandbox/, `${name} must be sandboxed`);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    }
    const png = await put('p.png', 'image/png', 'not-really-a-png');
    assert.equal(png.headers.get('content-disposition'), null, 'an image is shown in place');
    assert.equal(png.headers.get('x-content-type-options'), 'nosniff', 'and cannot be sniffed into something else');
  });
});

// ── the root fallback is an allowlist ───────────────────────────────────────
await test('static: the project root serves page assets only — never data, notes, or server-only modules', async () => {
  const root = makeGuardApp({ auth: { table: 'users', identity: 'email', secret: SECRET }, mail: './mailer.js' }, {
    'schema.sql': 'CREATE TABLE secret(x);',
    'export.json': '{"rows":[]}',
    'NOTES.md': '# internal',
    'dump.csv': 'a,b',
    'deploy.sh': 'echo hi',
    'env.example': 'KEY=1',
    'mailer.js': 'export default () => {}; export const KEY = "sk_live";',
    'weather.js': 'export default () => ({ key: "sk_live" });',
    'pages/index.css': 'p{color:red}',
    'pages/helper.js': 'export const x = 1;',
    'img/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'public/data.json': '{"public":true}',
    'public/robots.txt': 'User-agent: *',
  });
  writeFileSync(join(root, 'pages', 'w.html'), '<spark-ssr>\n weather = ./weather.js\n</spark-ssr>\n<p>{weather.key}</p>');
  await withServer(root, async (B) => {
    for (const f of ['schema.sql', 'export.json', 'NOTES.md', 'dump.csv', 'deploy.sh', 'env.example', 'mailer.js', 'weather.js', 'spark.json', 'seed/users.json']) {
      const r = await fetch(`${B}/${f}`);
      assert.equal(r.status, 404, `/${f} must not be served`);
      assert.ok(!(await r.text()).includes('sk_live'));
    }
    for (const f of ['index.css', 'helper.js', 'img/logo.svg', 'data.json', 'robots.txt']) {
      assert.equal((await fetch(`${B}/${f}`)).status, 200, `/${f} is a page asset (or in public/) and still serves`);
    }
  });
});

await test('inside(): a sibling directory sharing the prefix is outside', () => {
  assert.equal(inside('/srv/app', '/srv/app/pages/x.css'), true);
  assert.equal(inside('/srv/app', '/srv/app'), true);
  assert.equal(inside('/srv/app', '/srv/app-secrets/key.pem'), false);
  assert.equal(inside('/srv/app', '/srv/ap'), false);
});

// ── cross-origin writes ─────────────────────────────────────────────────────
await test('csrf: a cookie-carrying write from another origin is refused; same-origin, listed and cookie-less ones pass', async () => {
  const cookie = cookieFor({ id: 1, email: 'me@x.com' });
  const write = (B, headers) => jsonPost(`${B}/api/notes`, { body: 'hi' }, headers);
  await withServer(makeAuthApp({ cors: ['https://partner.example'] }), async (B) => {
    const r = await write(B, { cookie, origin: 'https://evil.example' });
    assert.equal(r.status, 403, 'cross-origin + session cookie → refused');
    assert.match((await r.json()).message, /trustProxy|cors/, 'the refusal names the fix');
    assert.equal((await write(B, { cookie, origin: 'null' })).status, 403, 'an opaque origin is not ours');
    assert.equal((await write(B, { cookie, 'sec-fetch-site': 'cross-site' })).status, 403, 'no Origin, but the browser says cross-site');
    assert.equal((await write(B, { cookie, origin: B })).status, 201, 'same origin passes');
    assert.equal((await write(B, { cookie })).status, 201, 'a non-browser client (no Origin) passes');
    assert.equal((await write(B, { cookie, origin: 'https://partner.example' })).status, 201, 'a "cors"-listed origin passes');
    assert.equal((await write(B, { origin: 'https://evil.example' })).status, 401, 'no cookie → nothing to forge; the normal 401');
    // X-Forwarded-Host is caller-typed unless a proxy is declared.
    assert.equal((await write(B, { cookie, origin: 'https://evil.example', 'x-forwarded-host': 'evil.example' })).status, 403);
    // A GET is never a write.
    assert.equal((await fetch(`${B}/api/notes`, { headers: { cookie, origin: 'https://evil.example' } })).status, 200);
  });
  await withServer(makeAuthApp({ trustProxy: true }), async (B) => {
    assert.equal((await write(B, { cookie, origin: 'https://app.example', 'x-forwarded-host': 'app.example' })).status, 201,
      'behind a declared proxy the forwarded host is the origin');
    assert.equal((await write(B, { cookie, origin: 'https://evil.example', 'x-forwarded-host': 'app.example' })).status, 403);
  });
  await withServer(makeAuthApp({ csrf: false }), async (B) => {
    assert.equal((await write(B, { cookie, origin: 'https://evil.example' })).status, 201, '"csrf": false opts out');
  });
});

// ── sessions expire ─────────────────────────────────────────────────────────
await test('session: a signature does not live forever — expired, undated and post-dated sessions read as signed out', async () => {
  const now = Math.floor(Date.now() / 1000);
  const raw = (payload) => {
    const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const { createHmac } = require('node:crypto');
    return 'spark_session=' + data + '.' + createHmac('sha256', SECRET).update(data).digest('base64url');
  };
  assert.equal(readSession(cookieFor({ id: 1 }), SECRET).id, 1, 'a fresh session reads');
  assert.equal(readSession(raw({ id: 1, iat: now - 31 * 86400 }), SECRET), null, 'older than 30 days → null');
  assert.equal(readSession(raw({ id: 1 }), SECRET), null, 'no iat (pre-1.7 cookie) → null');
  assert.equal(readSession(raw({ id: 1, iat: now + 3600 }), SECRET), null, 'issued in the future → null');
  assert.equal(readSession(raw({ id: 1, iat: now - 120 }), SECRET, 60), null, 'maxAge is honored');
  assert.equal(readSession(raw({ id: 1, iat: now - 30 }), SECRET, 60).id, 1);
  // End to end, with auth.maxAge from spark.json.
  await withServer(makeAuthApp({ auth: { table: 'users', identity: 'email', secret: SECRET, maxAge: '1h' } }), async (B) => {
    const who = async (c) => (await (await fetch(`${B}/`, { headers: { cookie: c } })).text()).match(/id="who">([^<]*)/)[1];
    assert.equal(await who(raw({ id: 1, email: 'me@x.com', iat: now - 60 })), 'me@x.com');
    assert.equal(await who(raw({ id: 1, email: 'me@x.com', iat: now - 2 * 3600 })), 'anon', 'past auth.maxAge → signed out');
  });
});

// ── response headers ────────────────────────────────────────────────────────
await test('headers: every answer carries the base set; spark.json "headers" adds, overrides and removes', async () => {
  await withServer(makeAuthApp(), async (B) => {
    for (const path of ['/', '/api/notes', '/nope', '/__spark/openapi.json', '/login']) {
      const r = await fetch(B + path);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff', `${path}: nosniff`);
      assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN', `${path}: frame`);
      assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin', `${path}: referrer`);
      assert.equal(r.headers.get('strict-transport-security'), null, 'no HSTS over plain http');
    }
    const tls = await fetch(`${B}/`, { headers: { 'x-forwarded-proto': 'https' } });
    assert.match(tls.headers.get('strict-transport-security') || '', /max-age=\d+/, 'HSTS once the request is https');
  });
  await withServer(makeAuthApp({ headers: { 'content-security-policy': "frame-ancestors 'none'", 'x-frame-options': 'DENY', 'referrer-policy': null } }), async (B) => {
    const r = await fetch(`${B}/`);
    assert.equal(r.headers.get('content-security-policy'), "frame-ancestors 'none'");
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('referrer-policy'), null);
  });
});

// ── the API contract is not public by force ─────────────────────────────────
await test('openapi: middleware.html can gate it and "openapi": false removes it', async () => {
  const gated = makeAuthApp();
  writeFileSync(join(gated, 'middleware.html'),
    '<script>\nif (req.path.startsWith("/__spark/") && !req.session) return { status: 401, body: "no" };\n</script>');
  await withServer(gated, async (B) => {
    assert.equal((await fetch(`${B}/__spark/openapi.json`)).status, 401, 'middleware runs before the contract');
    assert.equal((await fetch(`${B}/__spark/client.ts`)).status, 401);
    assert.equal((await fetch(`${B}/__spark/openapi.json`, { headers: { cookie: cookieFor({ id: 1 }) } })).status, 200);
  });
  await withServer(makeAuthApp({ openapi: false }), async (B) => {
    assert.equal((await fetch(`${B}/__spark/openapi.json`)).status, 404);
    assert.equal((await fetch(`${B}/__spark/client.ts`)).status, 404);
  });
});

// ── the referer is caller-typed too ─────────────────────────────────────────
await test('no-JS form: a referer whose PATH is //host cannot become the redirect target', async () => {
  await withServer(makeAuthApp(), async (B) => {
    await signup(B);
    const cookie = (await login(B)).headers.get('set-cookie').split(';')[0];
    const r = await fetch(`${B}/api/notes`, {
      method: 'POST', redirect: 'manual',
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html', referer: `${B}//evil.example/x` },
      body: 'body=hi',
    });
    assert.equal(r.status, 303);
    assert.equal(r.headers.get('location'), '/', 'falls back to a local path');
  });
});

// ── a bound URL attribute never carries script ──────────────────────────────
await test('render: a stored javascript: URL renders empty in bound href/src/action — same rule as the client runtime', async () => {
  const root = makeAuthApp({ auth: undefined });
  mkdirSync(join(root, 'seed'), { recursive: true });
  writeFileSync(join(root, 'seed', 'links.json'), JSON.stringify([
    { label: 'evil', url: 'javascript:alert(document.cookie)' },
    { label: 'sneaky', url: ' \tJaVa\nScRiPt:alert(1)' },
    { label: 'fine', url: 'https://ok.example/?q=javascript:1' },
  ]));
  writeFileSync(join(root, 'pages', 'links.html'),
    '<spark-ssr table="links" seed="./seed/links.json" />\n'
    + '<template each="l in links"><a class="l" href="{l.url}" title="{l.url}">{l.label}</a>'
    + '<img :src="l.url"><form action="{l.url}"></form></template>\n'
    + '<a id="own" href="javascript:void(0)">author</a>');
  await withServer(root, async (B) => {
    const html = await (await fetch(`${B}/links`)).text();
    const urls = [...html.matchAll(/\b(?:href|src|action)="([^"]*)"/g)].map((m) => m[1]).filter((u) => !u.startsWith('/'));
    assert.ok(urls.includes('https://ok.example/?q=javascript:1'), 'a real URL is untouched');
    assert.ok(urls.includes('javascript:void(0)'), "the author's literal href is untouched");
    assert.equal(urls.filter((u) => /script:alert/i.test(u.replace(/\s/g, ''))).length, 0, 'no bound URL attribute carries script');
    assert.ok(html.includes('title="javascript:alert(document.cookie)"'), 'a non-URL attribute still shows the text');
  });
});

// ── the scaffolded database blog, end to end ───────────────────────────────
// 1.7.0 shipped a regression this pins: the template's admin page declares
// table="users" and reads {session.email}, so the data plan holds a fallback
// source named `session`. Letting a source replace the ambient turned a
// signed-out session (null) into an empty row list — truthy — and
// guard="session" let every visitor into /admin ("Signed in as" nobody,
// with sign-out and posting dead). An ambient is never a source's to set.
await test('template: the database blog guards /admin, signs in, posts, and signs out', async () => {
  const { cpSync } = require('node:fs');
  const root = mkdtempSync(join(tmpdir(), 'spark-ssr-tpl-'));
  cpSync(join(import.meta.dir, '../../create-spark-html-app/template-ssr'), root, { recursive: true });
  await withServer(root, async (B) => {
    // Signed out — and with a stale/foreign cookie — /admin is the login page.
    for (const headers of [{}, { cookie: 'spark_session=stale.cookie' }]) {
      const anon = await fetch(`${B}/admin`, { redirect: 'manual', headers });
      assert.equal(anon.status, 303, 'signed out → redirected, never rendered');
      assert.equal(anon.headers.get('location'), '/login');
    }
    assert.equal((await fetch(`${B}/__spark/data/admin/index.json`)).status, 401, "the admin page's data is guarded too");
    // Sign in the way the template's form does (a browser form post).
    const form = (path, body, cookie) => fetch(B + path, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html', origin: B, referer: `${B}/login`, ...(cookie ? { cookie } : {}) },
      body,
    });
    const bad = await form('/api/users?auth', 'email=me%40spark-html.com&password=nope');
    assert.equal(bad.headers.get('set-cookie'), null, 'a wrong password signs nobody in');
    const ok = await form('/api/users?auth', 'email=me%40spark-html.com&password=spark&_redirect=%2Fadmin');
    assert.equal(ok.status, 303);
    assert.equal(ok.headers.get('location'), '/admin');
    const cookie = ok.headers.get('set-cookie').split(';')[0];
    // The admin page knows who is signed in, on the server and for hydration.
    const admin = await fetch(`${B}/admin`, { headers: { cookie } });
    assert.equal(admin.status, 200);
    assert.match(await admin.text(), /Signed in as <strong>me@spark-html\.com<\/strong>/);
    const data = await (await fetch(`${B}/__spark/data/admin/index.json`, { headers: { cookie } })).json();
    assert.equal(data.session.email, 'me@spark-html.com', 'the hydrated page gets the real session');
    assert.ok(data.posts.length >= 1, 'and its own posts');
    // Post an article the way api_create() does.
    const made = await jsonPost(`${B}/api/posts`, { slug: 'new-one', title: 'New one', excerpt: '', body: 'x' }, { cookie, origin: B });
    assert.equal(made.status, 201, 'a signed-in author can post');
    const after = await (await fetch(`${B}/__spark/data/admin/index.json`, { headers: { cookie } })).json();
    assert.ok(after.posts.some((p) => p.title === 'New one'), 'the new post is in the list');
    // Sign out (the template's plain form), then /admin is closed again.
    const out = await form('/api/logout', '_redirect=%2F', cookie);
    assert.equal(out.status, 303);
    assert.match(out.headers.get('set-cookie'), /spark_session=;.*Max-Age=0/);
    assert.equal((await fetch(`${B}/admin`, { redirect: 'manual' })).status, 303);
  }, { watch: true });
});

// A source can never replace an ambient or a route param, whatever the plan holds.
await test('scope: session / flash / path and route params are never replaced by a planned source', async () => {
  const root = makeAuthApp();
  writeFileSync(join(root, 'pages', 'me.html'),
    '<spark-ssr guard="session" status="403" />\n<spark-ssr table="users" />\n<p id="e">[{session.email}]</p>');
  await withServer(root, async (B) => {
    assert.equal((await fetch(`${B}/me`)).status, 403, 'signed out: `session` stays null, the guard refuses');
    const html = await (await fetch(`${B}/me`, { headers: { cookie: cookieFor({ id: 1, email: 'me@x.com' }) } })).text();
    assert.ok(html.includes('[me@x.com]'), 'signed in: `session` is the session, not a table row list');
  });
});

// ── login limiter ───────────────────────────────────────────────────────────
await test('login: changing address does not reset the limit for an account; X-Forwarded-For counts only behind a declared proxy', async () => {
  const attempt = (B, ip, email = 'me@x.com') => jsonPost(`${B}/api/users?auth`, { email, password: 'wrong' }, { 'x-forwarded-for': ip });
  await withServer(makeAuthApp({ trustProxy: true }), async (B) => {
    let last;
    for (let i = 0; i < 11; i++) last = await attempt(B, `203.0.113.${i}`);
    assert.equal(last.status, 429, 'the 11th try at ONE account is limited even from 11 addresses');
    // Each address is its own bucket (the forwarded hop is the client)…
    assert.equal((await attempt(B, '198.51.100.7', 'other@x.com')).status, 401, 'another account from a fresh address is not limited');
  });
  await withServer(makeAuthApp(), async (B) => {
    // …but with no declared proxy the header is noise: 11 different
    // accounts from "11 addresses" are still one socket → limited.
    let last;
    for (let i = 0; i < 11; i++) last = await attempt(B, `203.0.113.${i}`, `u${i}@x.com`);
    assert.equal(last.status, 429, 'a spoofed X-Forwarded-For does not dodge the per-IP limit');
  });
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
