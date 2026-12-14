# spark-ssr security posture (v1)

spark-ssr ships auth, sessions, a SQL layer, uploads, and file serving — it is
a security product with a framework attached. This file is the audited posture
as of the M3.3 pass and the 1.7.0 hardening pass (2026-12). Every item below is pinned by a test in
`test/security.js` that fails when the protection is removed; "verified by
reading the code" is not verification here.

## Sessions & cookies

- **Signed, stateless sessions.** A session is `base64url(payload).HMAC-SHA256`
  in an `HttpOnly; SameSite=Lax` cookie (`src/session.js`). Verification is
  `timingSafeEqual`; any malformed/forged value reads as `null`, never an
  exception on the request path.
- **`Secure` on HTTPS.** Session and flash cookies gain the `Secure` attribute
  when the request reached us over HTTPS — directly, or via a TLS-terminating
  reverse proxy that sets **`X-Forwarded-Proto: https`**. That is the one
  forwarded header we trust for this; terminate TLS at a proxy you control and
  strip/normalize it at the edge so a client can't spoof it. `req.secure`
  exposes the same signal to handlers.
- **Sessions expire.** Every session carries its issue time (`iat`) inside
  the signed payload and is refused once it is older than `auth.maxAge`
  (seconds, or `"7d"`; default 30 days). A signature alone never expired, so
  a cookie copied from a shared machine worked forever. A cookie issued
  before 1.7.0 has no `iat` and reads as signed out — one fresh login.
  Roles (`is_admin`, `role`) ride in the session, so a role change takes
  effect at the account's next login; shorten `maxAge` if that window matters.
- **Production requires an explicit secret.** A production server
  (`watch:false`, i.e. `spark-ssr start` / a compiled `dist/`) with `auth`
  configured but **no `auth.secret`** refuses to start — an ephemeral random
  key silently invalidates every session on restart and can't be shared across
  instances. Set `"auth": { …, "secret": "ENV.SESSION_SECRET" }`. Dev keeps an
  ephemeral key for zero-config convenience.

## CSRF

- **`SameSite=Lax` plus a same-origin check.** Browsers do not attach a
  `SameSite=Lax` cookie to a cross-site **POST/PUT/PATCH/DELETE**. On top of
  that, a write that carries the session cookie is refused with `403` unless
  it comes from this origin: its `Origin` header must name this host (or an
  origin listed in `"cors"`), and with no `Origin` the browser's
  `Sec-Fetch-Site` must not say `cross-site`. That also covers what
  `SameSite` does not — a sibling subdomain is same-*site* — and a browser
  that ignores `SameSite`. A request without the session cookie has nothing to
  forge and is not checked; neither is a non-browser client that sends no
  `Origin`. There is no token to thread through forms.
- **Behind a reverse proxy** the check compares against the `Host` header the
  proxy passes. If your proxy rewrites `Host`, set `"trustProxy": true` so
  `X-Forwarded-Host` names the origin. `"csrf": false` turns the check off.
- **`GET /logout`** signs the visitor out and is reachable cross-site (a
  nuisance, not a breach). `POST /api/logout` is the checked form.

## Redirects & headers

- **No open redirect / header injection.** Every user-supplied redirect target
  (`_redirect` on no-JS forms, `?next` on the built-in auth screens) passes
  through `localPath()` (`src/request.js`): it must be an absolute path that is
  not protocol-relative (`//host`, `/\host`), not an absolute URL, and free of
  control characters (so a `\r\n` can't inject a second header). Anything else
  falls back to a known-good local path.

- **The referer is input too.** A no-JS form with no `_redirect` returns to
  the referring page; that path goes through `localPath()` as well, so a
  referer of `https://app//evil.example` cannot become `Location: //evil.example`.

## Headers

- **Every response carries a base set**: `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy:
  strict-origin-when-cross-origin`, and `Strict-Transport-Security` once the
  request arrived over HTTPS. A handler or `middleware.html` that sets one of
  these wins. `"headers"` in spark.json adds to the set, overrides it, or
  removes an entry with `null`:
  `"headers": { "content-security-policy": "frame-ancestors 'none'" }`.
- **Content-Security-Policy is yours to write.** spark-html evaluates
  `{expr}` with `new Function`, so a policy for a hydrating page needs
  `script-src 'self' 'unsafe-inline' 'unsafe-eval'`; a tighter `script-src`
  works only on pages that ship no client runtime. `frame-ancestors`,
  `form-action`, `base-uri`, `img-src` and `connect-src` have no such limit.

## Guards

- **One guard, every door.** `<spark-ssr guard="…">` covers the rendered
  page, its hydration data (`/__spark/data/<page>`), its client component
  (`/__spark/page/<page>`) and its api-mode JSON. Before 1.7.0 only the HTML
  was guarded: an anonymous caller could read an admin page's rows from the
  data endpoint.
- **A guard cannot be typed into the URL.** Query-string names are the
  weakest names in a page's scope: they never shadow `session`, `flash`,
  `path`, a route param, a page `<script>` value or a declared source, and a
  guard is evaluated without them. `?owner=1` does not satisfy
  `guard="owner"`. A guard that depends on a query value reads it through a
  source (`ok = SELECT 1 FROM invites WHERE token = :token`).

- **A source cannot replace an ambient.** `session`, `flash`, `path` and the
  route params are never set by a data source, even when the page's plan
  holds a fallback source under the same name. (1.7.0 let one through: a page
  declaring the auth table planned `session` from it, a signed-out `session`
  became an empty list, and `guard="session"` passed. Fixed in 1.7.1, pinned
  by the scaffolded-template test.)

## Output

- **Text and attribute values are escaped** by the renderer. There is no
  raw-HTML binding.
- **A bound URL attribute never carries script.** `href="{user.site}"`,
  `:src`, `action` and `formaction` render empty when the value is a
  `javascript:` URL (leading control characters, spaces and letter case
  ignored, as a browser does). The client runtime applies the same rule
  (spark-html ≥ 1.10.2), so the hydrated page agrees. A literal
  `href="javascript:…"` in your own markup is your code and is not touched.
- **Still the author's job:** a user-supplied value used as an `import=` path,
  inside an inline event handler, or inside `style=` is code or a resource
  location, not text. Validate it first.

## SQL

- **All values are parameterized.** `:token` params (`?id`, `:session.id`,
  `:body.*`, `:header.*`) become bound `?` placeholders (`rewriteParams`);
  values never reach SQL as text.
- **Identifiers are allowlisted, not interpolated from input.** Table and
  column names come from schema inference / the parsed template (word chars
  only). The one input-driven identifier — `?sort=col:dir` on list pages — is
  matched against the table's real columns before it can reach `ORDER BY`; an
  unknown/injecting value is ignored, not executed.
- **`?q` search** binds `LIKE ?` over an allowlisted subset of the block's
  `search="…"` columns.

## File serving

- **No traversal.** A `..` anywhere in the decoded path is refused (404), and
  every resolved candidate must be the project root or a path under it — a
  sibling directory that merely shares the prefix (`/srv/app-secrets` next to
  `/srv/app`) is outside (`inside()` in `src/static.js`).
- **The root fallback is an allowlist.** Outside `public/`, only the file
  types a page links to are served: stylesheets, scripts, images, fonts,
  audio/video, wasm, pdf, webmanifest. A `schema.sql`, a data export, notes,
  an `.env.example` next to your pages get a 404. Anything else the browser
  should fetch goes in `public/`, which serves every type.
- **Server-only modules are never served**, wherever they live: a module data
  source (`weather = ./weather.js`), `auth.plugin` and the `mail` module.
- **public/ is the asset root.** The root fallback (co-located assets like
  `pages/x.css`, `/img/*`) never serves project internals: dotfiles, config
  (`spark.json`), lockfiles, databases, seed data, or the **server-only source
  trees** `node_modules/`, `jobs/`, `lib/`, `api/`, `dist/` (`SERVER_DIRS` in
  `src/static.js`) — those hold code and API keys and are reachable to the
  runtime, never to the browser. Keep anything secret out of `public/`.

## Uploads & request size

- **Body ceiling.** Any single request body (uploads + JSON) is capped at
  `maxBodyMb` (default 10 MB), enforced at the socket by Bun — an over-limit
  request gets `413` before it is buffered. Uploaded files are written under
  `uploads/` with a `randomUUID()` name and a word-char-only extension (no
  caller-controlled path).
- **An upload is a stranger's file on your origin.** Only passive media
  (raster images, audio, video, pdf, plain text) is served as itself.
  Anything a browser could run as a document — `.html`, `.svg`, `.xml`,
  `.js`, an unknown type — is served with `Content-Disposition: attachment`
  and `Content-Security-Policy: default-src 'none'; sandbox`, so opening it
  runs no script in your origin. An `.svg` still displays inside `<img>`.
  Every response is `nosniff`.
- **Accepted limit:** uploads are not type-checked or virus-scanned, and
  `/uploads/<uuid>` is readable by anyone who has the URL. Gate uploads that
  must be private behind your own endpoint.

## Rate limiting

- **Built-in login is limited.** Because spark-ssr ships the login endpoint, it
  ships an in-memory sliding-window limiter (`src/crud.js`): 10 attempts /
  60 s per client address **and** per account, → `429`. The per-account
  window means a stuffing run spread over many addresses still gets ten tries
  a minute at any one account (and, accepted, that someone can hold a known
  account at the limit for as long as they keep trying). Custom `auth.plugin`
  login endpoints own their own limiting.
- **Failed logins cost the same.** An unknown identity verifies against a
  throwaway hash, so response time does not say whether the account exists.
  A seeded plaintext password is compared in constant time.
- **The client address.** `req.ip` is the socket's address. `X-Forwarded-For`
  is whatever the sender typed, so it counts only with `"trustProxy": true`,
  and then it is the *last* hop (the one your proxy appended). Behind a proxy
  without `trustProxy`, every visitor shares the proxy's address and one
  rate-limit bucket.

## Account integrity

- **Roles are not a signup field.** `isAdmin()` reads the auth table's
  `is_admin` / `role` columns, so they are server-owned like `id` and
  `user_id`: a signup or a self-`PATCH` that names them has them dropped.
  Only an admin session writes them; the first admin comes from a seed file
  or the database. Before 1.7.0, `POST /api/users {"is_admin":1}` created an
  administrator.
- **Password hashes stay in the table.** Auto-CRUD responses, a page that
  reads the auth table as a source, and that page's hydration data all omit
  `password`. A hand-written `SELECT password …` is yours to avoid.
- **The user list is not enumerable.** The auth table's auto-CRUD `GET` is
  own-account only: anonymous callers get `401`, a session reads exactly its
  own row, and only admins (`is_admin`/`role`) read the full table — the same
  posture PATCH/DELETE have (`src/crud.js`). Before this guard, `GET
  /api/<auth table>` answered every registered identity (usually email) to
  any unauthenticated caller. Public author data belongs in a named `SELECT`
  that picks its public columns.
- **Identity is unique.** The auth-table CREATE endpoint (built-in `/signup`'s
  real form target) refuses a duplicate identity with a friendly `409` before
  inserting — a duplicate row could never log in (login matches the first
  row), so it would be a silent dead account. PATCH refuses moving an account
  onto another account's identity the same way (`src/crud.js`).
- **Required fields are enforced server-side.** The synthesized `/signup`
  screen is never scanned by the form-validation pass, so the auth CREATE
  hard-codes its own floor: non-blank identity and non-empty password
  (`422 {errors}`) — a `password: null` row, which could never verify, is
  impossible through the API.

## Response cache

- **Anonymous-only.** The full-page cache stores only anonymous GETs whose
  output is a pure function of (path, query): no per-request server `<script>`,
  no module sources, no SQL reading `:header`/`:body`. A request carrying any
  `spark_` cookie bypasses the cache entirely, and a response that sets a cookie
  is never stored — so one visitor's page can't be served to another. Pinned by
  the cache-poisoning test.

## Rate limiting

- **Declarative, off by default.** With no `rateLimit` config only the built-in
  login limiter runs. `"rateLimit": true` applies 120 req/min/IP; an object tunes
  `window`/`max`/`key` and per-method/table/role/route tiers (`src/ratelimit.js`),
  resolving narrowest-wins. A block's inline `rate="100/1m"` throttles just its
  route. Over the window → `429` + `Retry-After`, body naming the wait. Pinned by
  the rate-limit tests in `test/security.js` (each fails if the limiter is
  removed or the ladder breaks).
- **In-memory, per-process (accepted limit).** Counters live in this process;
  behind multiple instances the limit applies *per instance*. A distributed
  limiter is a `middleware.html` hook, not core (identity: no new dependency
  domain). Keyed on `req.ip` — see "The client address" above.

## API-only mode

- **`api` withholds HTML, never routes.** `"api": true` (or a per-page `api`
  block attribute, or `--api`) stops serving rendered pages — a page GET returns
  its bound data as JSON — but does not create or remove any `/api/*` route; the
  JSON surface is exactly what `table=`/`route=` already infer. `render`/
  `"html": true`/`"api": "hybrid"` re-enable HTML. Purely additive: a project
  with none of these signals renders and routes identically to before (pinned by
  the non-conflict test in `test/ssr.js`).

## Known / accepted

- **No CSRF token** — `SameSite=Lax` plus the same-origin check; see CSRF above.
- **Signup is open** whenever `auth` is configured (`POST /api/<auth table>`).
  A single-account app turns it off in `middleware.html`. A duplicate
  identity answers `409`, which tells a caller that the account exists.
- **A table without `user_id` is public CRUD.** `<spark-ssr table="…">`
  generates GET/POST/PATCH/DELETE; rows are private to their owner only when
  auth is configured and the table has a `user_id` column (inferred for you).
  Guard shared tables in `middleware.html`.
- **The OpenAPI document names every table, column and route.** It is served
  after `middleware.html` (so middleware can require a session for it) and
  `"openapi": false` removes it.
- **`/__spark/live` is open.** The live channel carries table *names* on
  write (never rows) and any client may listen.
- **Dev mode is for your machine.** `bun spark-ssr` (watch mode) shows stack
  traces and `/__spark/plan`, and listens on every interface. Run `start` on
  anything reachable by others.
- **Response cache is blind to out-of-band DB writes until TTL** — inherent to a
  TTL cache; writes *through the server* invalidate by table.
- **Forwarded headers** — `X-Forwarded-Proto` only ever *adds* `Secure` and
  HSTS, so it is read without configuration. `X-Forwarded-For` and
  `X-Forwarded-Host` decide who a caller is and are read only with
  `"trustProxy": true`; front the app with a proxy that sets them
  authoritatively.
