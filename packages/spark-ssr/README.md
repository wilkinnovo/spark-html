# spark-ssr

Server rendering for Spark on Bun, with no config and no build step.

spark-ssr reads your HTML templates and works out the backend from them:

```html
<!-- index.html -->
<h1>Tasks</h1>

<template await="todos">
  <input bind:value="draft" placeholder="New task">
  <button onclick={add}>Add</button>
  <template each="todo in todos">
    <li>
      <input type="checkbox" bind:checked="todo.done" onchange={patch}>
      {todo.title}
      <button onclick={remove}>✕</button>
    </li>
  </template>
</template>

<spark-ssr table="todos" live />
```

```bash
bun spark-ssr
```

That's all you need. The `todos` table is created from what the template
uses, the REST API is there, the page is rendered on the server and becomes
interactive in the browser, and `live` keeps every open tab in sync.

| The template has                                | spark-ssr concludes                          |
| ----------------------------------------------- | -------------------------------------------- |
| `<template each="todo in todos">`               | You need data called `todos`                 |
| `table="todos"`                                 | It's backed by the `todos` table             |
| `{todo.title}` interpolation                    | `title` is a TEXT column                     |
| `bind:checked="todo.done"`                      | `done` is a boolean column                   |
| `onclick={add}` (outside the loop)              | `POST /api/todos` inserts a row              |
| `bind:checked` + `onchange={patch}` (in loop)   | `PATCH /api/todos/:id` updates `done`        |
| `onclick={remove}` (inside the loop)            | `DELETE /api/todos/:id` removes the row      |
| `bind:value="draft"`                            | Local state variable `draft`                 |
| `user_id` column in the table                   | Rows are per user: `WHERE user_id = :session.id` |
| `required maxlength="120"` on a form input      | The server validates the same rules          |

You didn't write a `<script>`, SQL, a server file, a setup script or a build
config.

## Config (spark.json)

```json
{
  "db": "postgres://localhost:5432/myapp",
  "auth": { "table": "users", "identity": "email", "secret": "ENV.SESSION_SECRET" },
  "cors": true,
  "fonts": [{ "family": "Inter", "google": true, "weights": [400, 700] }]
}
```

`sqlite://./dev.db` works too (Bun includes both drivers). `ENV.*` values are
read from the environment at startup. `cors: true` allows every origin on
`/api/*`, and an array allows only the ones listed. `fonts` adds
spark-html-font's tags to every page (preloads, `@font-face` with a fallback
sized to avoid layout shift, and a `--font-<slug>` variable), in the same
format as its build step. `mail` sets up sending for jobs and handlers (see
below). `maxBodyMb` limits the size of any request body (default 10). A
bigger upload is rejected with `413` before it's read into memory.

If there's no spark.json at all, `db` defaults to `sqlite://./dev.db`, so
`bun spark-ssr` works on a folder with just an `index.html`. (A spark.json
that exists but has no `db` means no database, which is how the markdown blog
works.)

## Routing

Files are routes. `pages/index.html` is `/` and `pages/blog/[slug].html` is
`/blog/:slug` (`:slug` can be used in queries). Without a `pages/` folder,
the `*.html` files in the project root are served the same way.

## Layouts

`pages/_layout.html` wraps every page in its folder, and layouts in
subfolders nest inside it. A layout is a component, and `<slot>` is where the
page goes:

```html
<!-- pages/_layout.html -->
<link rel="stylesheet" href="/style.css">
<script type="module" src="/app.js"></script>
<div import="/components/nav" blog="{author.name}"></div>
<slot></slot>
<footer>© {author.name}</footer>

<spark-ssr>
  author = SELECT id, name, bio FROM users LIMIT 1
</spark-ssr>
```

Variables from the layout's `<spark-ssr>` blocks can be used in every page it
wraps. Head tags are taken from both the layout and the page, and the page's
tags win when they conflict.

### Keep the layout on screen between pages

Say your site has a radio player. Put the player in `pages/_layout.html`
and add `navigate` to the slot. You can open the schedule without cutting
off the song.

```html
<audio controls src="/radio.mp3"></audio>
<nav>
  <a href="/">Now playing</a>
  <a href="/schedule">Schedule</a>
</nav>
<main><slot navigate></slot></main>
```

The links are ordinary links. Open one in a new tab and the server sends
the whole page. Follow it in the same tab after hydration and Spark asks
the server for the new page's data and markup. The player stays right
where it is. Back and Forward work the same way.

Put the title, canonical link, description, robots, Open Graph and Twitter
tags in the page that owns them. Spark uses the same values on a direct
visit and a click. If a page leaves out a tag, the layout's default comes
back. With no default, the tag goes away.

With `navigate`, the layout and the page have separate script scopes.
Use a store for client state they share. When you leave a page, Spark
runs its `onMount` cleanup and switches the live tables it listens to.
The layout stays mounted. Links that change just the query string can
still use `navigate(event)`.

A different layout or build, a separate page CSS file, a server-only
script or an explicit template status calls for a full page load. If
the request fails, the browser tries the link normally. Leave off
`navigate` to keep the default behavior.

## Named data

```html
<spark-ssr>
  posts  = SELECT * FROM posts WHERE published = 1 ORDER BY created_at DESC
  author = SELECT id, name, bio FROM users LIMIT 1
</spark-ssr>
```

`var = SELECT …` gives the page its data without creating an endpoint, which
is what most pages need. Write `GET /api/posts → posts = SELECT …` if you
also want a public endpoint. `table="…"` blocks and unnamed blocks still
match by name, singular form or fallback, as before.

`:` params are filled in for you: path params (`:slug`), the query string
(`:q`), the form or JSON body (`:body.title`), the session (`:session.id`),
headers (`:header.x-forwarded-for`) and uploads (`:file.url`).

## Sources other than SQL

```html
<spark-ssr>
  repo    = https://api.github.com/repos/wilkinnovo/spark-html
  posts   = ./content/posts/*.md
  weather = ./lib/weather.js
</spark-ssr>
```

- URL: fetched on the server and parsed as JSON. Params like `:slug` are
  filled in.
- Glob: each file is a row. Front matter becomes columns, the body is
  `.body` and the file name is `.slug`. That's a blog without a database.
  (`{post.body}` renders as text; turning markdown into HTML is up to you or
  another package.)
- Module: the default export is `(req, db) => value`, for anything the other
  sources can't do.

## Status, redirect, and guard

```html
<!-- blog/[slug].html -->
<template if="post"> … </template>
<template else status="404"><h1>Not found</h1></template>

<!-- admin/index.html -->
<spark-ssr guard="session" redirect="/login" />
```

`status="…"` on a branch sets the response status, so search engines don't
index a "not found" page served with a 200. With `guard="expr"`, when the
expression is false, `redirect="…"` sends a 303, `status="401"` sets that
code, and the default is 403. An `is_admin` (or `role`) column on the auth
table is copied into the session, so `guard="session.is_admin"` works, and
admins can read per-user tables in full.

Usually you don't need to write the 404 yourself. A `[param]` page whose
single-row lookup finds nothing returns a 404 automatically. The
`<template else status="404">` above is only for a custom message. Every
error status also has a styled default page. Add `pages/404.html` (or
`500.html`, or any `<status>.html`) to replace it. With `auth` set up, a
bare `guard="session"` redirects to `/login` by default.

## Forms without JavaScript

The generated endpoints answer a plain browser form the way a browser
expects:

```html
<form action="/api/posts" method="post" redirect="/admin">
  <input name="title" required maxlength="120">
  <textarea name="body"></textarea>
  <button>Save draft</button>
</form>
```

When a plain form post succeeds, the server redirects back with a 303 (to the
page it came from, or to the form's `redirect="…"`), and the page renders
with the new data. The app works with JavaScript turned off. `redirect` and
`flash` also work on pages that hydrate (since 1.4.1; before that, a
hydrated form lost both). Login and logout are forms too:

```html
<form action="/api/users?auth" method="post">
  <input type="email" name="email" required>
  <input type="password" name="password" required>
  <button>Sign in</button>
</form>
<form action="/api/logout" method="post"><button>Sign out</button></form>
```

### Validation comes from the form

The validation attributes you already wrote for the browser (`required`,
`maxlength`, `min` and `max`, `type="email"`, `pattern`) are checked again on
the server before the write. A failure returns `422` with
`{ errors: { title: "…" } }` for JSON, or renders the page again with
`{errors.title}` and `{values.title}` available for a form post.

## Tables from templates

```bash
bun spark-ssr db        # show inferred schema vs live DB (a diff)
bun spark-ssr db diff   # the pending plan, spelled out (alias of the above)
bun spark-ssr db push   # apply additive changes (create tables, add columns)
bun spark-ssr db push --force   # …and destructive ones (retype, drop columns)
```

Column types are inferred: `{todo.title}` is TEXT, `bind:checked` is a
boolean, `type="number"` inputs are numeric, `id` and `created_at` are always
there, and `user_id` is added when auth is set up and the page reads the
session. Seed rows make the types more precise:

```html
<spark-ssr table="todos" seed="./seed/todos.json" live />
```

Seeds are applied once, and only to an empty table (passwords in the auth
table are hashed as they go in). `serve` does the safe part on its own: at
startup it creates missing tables and applies seeds, so a fresh clone runs
with just `bun spark-ssr`. Changes that only add things (new tables, new
columns) are applied freely. Changes that remove or alter data, like
dropping a column the templates no longer use or changing a column's type,
are shown by `db diff` and need `db push --force`. On SQLite, a forced type
change rebuilds the table and copies the rows over, so no data is dropped
without you asking. Seed files are never served to the browser.

## `live`

```html
<spark-ssr table="todos" live />
```

Every write that goes through the server sends the table name to
`/__spark/live` (Server-Sent Events). Pages that have hydrated fetch their
data again with their own session, so every open tab updates and each user
still only sees their own rows. You don't write any socket or pub/sub code.
For your own protocols there's spark-html-websocket; `live` covers the usual
case without config.

## Lists: `?page`, `?sort`, `?q`

```html
<spark-ssr table="recipes" limit="20" search="title,ingredients" />
```

- `?page=2` becomes `LIMIT`/`OFFSET`, and you get `{recipes.total}` and
  `{recipes.pages}`.
- `?sort=created_at:desc` is checked against the real columns and becomes
  `ORDER BY`.
- `?q=…` becomes a `LIKE` search over the block's `search="…"` columns.

`cache="60"` on any block caches that source for 60 seconds. The cache is
cleared when a table it reads changes.

## Background jobs and mail

```html
<spark-ssr job="digest"  every="1d" />              <!-- jobs/digest.js on a schedule -->
<spark-ssr job="onOrder" on="insert:orders" />      <!-- …after every matching write -->
```

A job is a module at `jobs/<name>.js` with the same shape as a data source:
`export default (req, db) => …`. `every="…"` (`ms`, `s`, `m`, `h`, `d`) runs
it on a schedule, and `on="insert:orders"` (or `update:`, `delete:`, `*:`)
runs it after a write, with the row on `req.row`.

For mail, set `"mail"` in spark.json to a module (`"./lib/mail.js"`, whose
default export is `(msg, ctx)`) or to a webhook `{ url, from, headers }`.
`mail()` is available in every page, api and middleware `<script>`, and as
`req.mail` in jobs. If nothing is set up, it logs the message, so calls
never fail.

```js
// jobs/onOrder.js
export default async (req, db) => {
  await req.mail({ to: 'ops@shop.co', subject: `Order ${req.row.id}`, text: '…' });
};
```

## API-only mode

The file you write for a page already declares a JSON backend. API-only mode
keeps the backend and stops serving the HTML: a `GET` for a page returns its
data as JSON.

| Where | How | Scope |
|---|---|---|
| Per page | `<spark-ssr table="todos" api />` | that page; no spark.json needed |
| CLI | `bun spark-ssr start --api` | the whole app, for one run |
| Config | `"api": true` in spark.json | the whole app |

`"html": true` (or `"api": "hybrid"`, or `--api --html`) serves the pages and
the JSON API together, and `<spark-ssr render />` on one page turns that
page's HTML back on. `api` only decides whether HTML is served; it never adds
or removes a route. In API mode `GET /api/health` is added, and `GET /`
returns an index when no page owns it.

## Rate limits

Off by default; only the built-in login limit runs.

```html
<spark-ssr table="comments" rate="10/1m" rate-key="ip" />
```

`rate="<max>/<window>"` (windows: `s`, `m`, `h`, `d`) limits the routes of
that block and needs nothing in spark.json. `rate-key` is `ip` (the default),
`session`, `ip+path` or `header:X-Api-Key`.

For the whole app, `"rateLimit": true` in spark.json is 120 requests a minute
per IP. An object tunes it:

```json
{ "rateLimit": {
    "window": "1m", "max": 120, "key": "ip",
    "methods": { "POST": { "max": 30 } },
    "tables":  { "uploads": { "methods": { "POST": { "max": 3 } } } },
    "roles":   { "anon": { "max": 60 }, "admin": false },
    "routes":  { "POST /api/login": { "max": 5, "window": "5m" } }
} }
```

The most specific setting wins: exact `routes`, then an inline `rate=`, then
`tables[t].methods[m]`, `tables[t]`, `roles[role]`, `methods[m]` and the
global default. `false` lifts the limit at that level. Going over returns
`429` with a `Retry-After` header. Counts are kept in memory per process, so
several instances each keep their own; for a shared limiter, use
`middleware.html`.

## OpenAPI and a typed client

- `/__spark/openapi.json` is an OpenAPI 3.1 description of every endpoint
  your templates create. Each table becomes two schemas under `components`:
  the stored row (`Todo`) and what a write accepts (`TodoInput`). A list
  returns `Todo[]`, and an insert takes `TodoInput` and answers `201`.
- `/__spark/client.ts` is a typed `createClient()` with one method per
  route. It exports the same types, and each method returns the `fetch`
  response with a typed `json()`.

```ts
import { createClient, type Todo } from './client'; // saved from /__spark/client.ts

const api = createClient('https://api.myapp.com');
const todos: Todo[] = await (await api.getApiTodos()).json();
```

Both are generated from the current routes and are available in production
too. Column types come from the template, and every column may be `null`.
Endpoints you write in `api/` are listed with open shapes. The schemas were
added in 1.5.0; this surface is experimental.

## Dev tools

- Error overlay: when a query fails or a page script throws, you see the real
  error and stack on the page instead of a bare 500.
- Missing-variable banner: for example, "this page reads `{posts}` but no
  source provides it; nearest source: `published`". A page that would
  silently render blank tells you why.
- `/__spark/plan`: every route, table and endpoint, and which source feeds
  each variable on each page. It shows you the backend spark-ssr inferred.
- Live reload: any change (pages, layouts, components, queries, middleware,
  CSS, markdown) refreshes the browser over SSE.

These are only in dev. `start` and compiled builds don't include them.

## Each page sets its own head

`<title>`, `<meta>` and `<link>` tags at the top of a page are moved into the
document head, with `{expr}` filled in from the page's data (the `/ssr`
module of spark-html-head does this):

```html
<title>{post.title} · My Blog</title>
<meta name="description" content="{post.excerpt}">
```

`og:title` and `og:description` are taken from those unless you set them.
`/sitemap.xml` is generated from your pages, and `[param]` routes list every
row of their query. `/robots.txt` respects
`<meta name="robots" content="noindex">` and guards. Put your own files in
`public/` to replace any of these.

## Client scripts and other Spark packages

A page's plain `<script>` runs on the server, unless the page is interactive
(it has handlers or `bind:`s). Then it becomes the script of the page's
client component: the four helpers below are available,
your state is filled from the page's data, any handler the template uses that
you didn't write is generated, and then your code runs. `<script type="module">`
and `<script src>` always run in the browser. They're moved into `<head>` after
a generated import map, so bare imports of Spark packages work without a
build:

```js
// public/app.js
import { theme } from 'spark-html-theme';
theme();
```

Every `spark-html-*` package in your dependencies is added to the import map
and served at `/@modules/<name>/…`. If you depend on spark-html-theme, the
script that prevents a theme flash is added to every head. If you depend on
spark-html-image, `spark-ssr build` runs its webp and srcset pass over
`dist/`, and uploads get a webp copy when they're saved (`:file.url` points
to it, `:file.original` to the uploaded file).

## Page scripts and the built-in helpers

On an interactive page (handlers or `bind:`s) that declares data, the
`<script>` becomes the client component. One thing to know: on such a page
the script runs only in the browser. The server renders from the data
sources and never runs it. So compute display values (formatted dates,
counts, derived text) in the data source (an SQL expression or a module
source), not in the page script, or they won't be in the first server
render. Four helpers are always available, without
imports or `fetch()` code:

| Helper | Does |
|---|---|
| `api_create(body)` | POST to the page's table, returns the row |
| `api_update(id, body)` | PATCH a row by id |
| `api_delete(id)` | DELETE a row by id |
| `refresh()` | Run every source again (table, SQL, URL, glob, module) and reassign the page's variables |

Your state is filled from the page's data, so don't declare it again. Any
handler the template uses that you don't write is generated for you, so an
admin page can contain only the parts that are special to it:

```html
<input bind:value="title"><button onclick={create}>Save</button>
<template each="p in posts">
  <button onclick={toggle(p)}>{p.published ? 'Unpublish' : 'Publish'}</button>
  <button onclick={remove(p)}>Delete</button>   <!-- synthesized -->
</template>
<script>
  async function create() {
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await api_create({ slug, title });
    title = ''; refresh();
  }
  async function toggle(p) { await api_update(p.id, { published: p.published ? 0 : 1 }); refresh(); }
</script>
<spark-ssr table="posts" />
```

`<spark-ssr auto="create,remove">` limits which handlers are generated, and
`auto="none"` keeps only the helpers. With several tables on one page, name
the table: `api_create('posts', {…})`, `api_update('todos', id, {…})`. If
you want none of this, write your own `fetch()` calls and leave out
`table=`.

Any source can hydrate: a markdown glob, a JS module (with any ORM) or a
URL. They all hydrate and `refresh()` the same way, with or without a
database.

### A page with no handlers: the same script, on the server

A page with no handlers and no `bind:`s doesn't hydrate, so its `<script>`
runs on the server, once per request, and its top-level names reach the
template. It is the same code a hydrating page would run in the browser
(since 1.6.0), so one script works either way:

```html
<script>
  import { t } from '/i18n.js';            // public/i18n.js, or a package
  const lang = useStore('lang');           // an empty object on the server
  const title = t(req.headers['accept-language'], 'welcome');
</script>
<h1>{title}</h1>
```

- A static `import` works. `/x.js` is the file the browser would fetch
  (`public/x.js`, then the project root), `./x.js` is relative to `pages/`,
  and anything else is a package.
- `useStore(name)` returns an empty object. Stores are browser state, so
  there is nothing in them on the server; read what you need from `req`.
- `onMount(fn)` never runs.
- `req`, `db`, `fetch` and `mail` are available here and only here.

A layout's script is joined to the script of every page it wraps, so the
same holds for layouts. If the script throws, the page still renders and the
error is logged; if it doesn't compile, the answer is a 500 that says so.

## Custom endpoints: api/

`api/stats.html` is served as `GET /api/stats`:

```html
<spark-ssr>
  GET → SELECT COUNT(*) AS videos FROM videos
</spark-ssr>
```

Or use a `<script>`, which runs on the server with `req`, `res`, `db` and
`fetch` available. Whatever it returns is sent as JSON.

## Everything else

- Components: `<div import="/components/card" title="{post.title}">` is
  rendered into the page on the server. Components only handle UI.
- Auth: email and password sessions are built in (`POST /api/users?auth`
  logs in, and passwords are hashed when saved). For OAuth or magic links,
  use a plugin (`auth.plugin` in spark.json). The plugin works out who the
  person is, and spark-ssr still handles sessions and cookies. Setting up
  `auth` also gives you working `/login`, `/signup` and `/logout` pages.
  Add `pages/login.html` (and so on) to replace them.
- Relations: `<template each="c in post.comments">` declares a `comments`
  table with a `post_id` foreign key and loads the comments with the post.
  You get nested data without writing a join.
- Flash messages: `flash="Saved"` on a form sets a message that shows once,
  after the redirect. Show it with `{flash}` or the default `<spark-flash>`
  toast. `{session}` and `{path}` are available in server-rendered template
  expressions and in server-side `<script>`s, but not in the client script of
  a hydrating page. There, get the user's id from a data source you declare
  (for example `me.id`).
- List controls: `<spark-pager for="posts"/>` and `<spark-search/>` add
  `?page`, `?sort` and `?q` controls that work without JavaScript.
- Middleware: `middleware.html` runs on every request with `req`, `res`,
  `rateLimit` and `state` available. Return `{ status, body }` to answer
  early.
- Uploads: multipart bodies are streamed to `uploads/`, and `:file.url` puts
  the saved file's URL into your INSERT.
- Error pages: every status has a styled default. Replace it with
  `pages/404.html`, `500.html` or any `<status>.html`, in `pages/` or the
  project root.
- Static files: `public/` and files next to your pages are served as they
  are. Project files (spark.json, package.json, `*.db`, seeds, dotfiles) are
  never served.
- Hydration: interactive pages (with any data source) are sent as rendered
  HTML plus a generated client component. `mount()` from spark-html takes
  over, and your page `<script>` runs with the helpers above.
- The auth table: its generated API never returns password hashes, and GET,
  PATCH and DELETE only work on your own account (admins can read the whole
  table; GET without a session is a 401, so nobody can list registered
  emails). If authors need a public profile, select the public columns in a
  named `SELECT`. Setting up `auth` registers the table (with login and
  signup endpoints) even if no page uses it. If the app is invite-only,
  turn off public signup in `middleware.html`.

## Performance

Nothing to configure. A request allocates very little:

- Templates are compiled ahead of time. Each page and component is parsed
  once (and again only when the file changes) into a flat render function. A
  request runs a loop that writes strings. No DOM is built and no HTML is
  parsed or serialized per request. A 1,000-row table renders about 6× faster
  than the 0.6 renderer did, and memory stays flat under load.
- Whole pages are cached. In production, a signed-out GET of a page whose
  output depends only on the path and query is served from memory. spark-ssr
  detects which pages qualify (no per-request `<script>`, no module sources,
  no SQL that reads headers or the body; a request with a session or flash
  cookie always skips the cache). The cache is cleared by the same writes
  that drive `live`. In spark.json, `"responseCache"` set to a number changes
  the 60-second lifetime, and `false` turns it off.
- Large list pages stream. In production, the `<head>` is sent right away and
  rows are sent as they render.
- Relations are batched. `each="c in post.comments"` over 50 posts is one
  `WHERE post_id IN (…)` query, not 50.
- Caches have limits. `cache="…"` entries are kept in an LRU indexed by table,
  so a write clears only the affected entries. Glob sources only read files
  that changed, page and handler scripts are compiled once, and column
  information is cached per table.

`test/bench.js` measures all of this (p50 and p99 latency, memory). Run it
before and after any change to rendering.

## Security

spark-ssr handles auth, sessions, SQL, uploads and file serving, so security
matters as much as features here. The details are in
[`SECURITY.md`](SECURITY.md), and each protection has a test in
`test/security.js` that fails if it's removed:

- Sessions are HMAC-signed, `HttpOnly; SameSite=Lax`, checked with
  `timingSafeEqual`, and expire (`auth.maxAge`, default 30 days). `Secure` is
  added over HTTPS. In production, the server won't start if `auth` is set up
  without `auth.secret`.
- A `guard` covers the page, its hydration data and its api-mode JSON, and
  can't be satisfied from the query string.
- Roles (`is_admin`, `role`) can't be set by a signup or a self-edit, and
  password hashes never leave the auth table.
- Cross-origin writes that carry the session cookie are refused (`403`).
- Every response is `nosniff`, `X-Frame-Options: SAMEORIGIN`, with a
  referrer policy, and HSTS over HTTPS. `"headers"` in spark.json adds a CSP.
- No open redirects or header injection: `_redirect`, `?next` and the
  referer must stay on the same origin (no `//host`, no CRLF).
- A bound `href`/`src`/`action` never renders a `javascript:` URL.
- SQL: every value is a parameter. `?sort` is checked against the real
  columns and never inserted from input.
- Files: no `..` traversal. Outside `public/`, only page assets (css, js,
  images, fonts, media) are served — never data files, server-only modules,
  or the server-only folders (`node_modules/`, `jobs/`, `lib/`, `api/`,
  `dist/`).
- Uploads: bodies are limited by `maxBodyMb` (413); an uploaded `.html` or
  `.svg` downloads in a sandbox instead of running on your origin.
- Login has a rate limit per address and per account (429).

spark.json settings for this: `"trustProxy": true` when a reverse proxy you
control fronts the app (then `X-Forwarded-For` / `X-Forwarded-Host` count),
`"headers": { … }`, `"openapi": false`, `"csrf": false`, and
`"auth": { "maxAge": "7d" }`.

**Upgrading to 1.7.0:** everyone signs in once more (older session cookies
carry no issue time). A non-asset file your pages fetch from the project
root (`/data.json`, `/notes.md`) moves to `public/`. Behind a proxy that
rewrites `Host`, set `"trustProxy": true`.

## Deploy

```bash
bun spark-ssr build            # dist/ with a compiled single binary
bun spark-ssr build --docker   # …plus a Dockerfile: copy, run
bun spark-ssr start            # run in production (watch + live reload off)
```

MIT
