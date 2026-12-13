# Spark Blog: a full app on spark-ssr

A blog with public posts (each with its own title and meta tags), dynamic
routes, an about page, an admin area behind a login where the author manages
posts, and a private todo list that updates live. It's a few `.html` files
and one SQLite database. There's no build step, no setup script, and you
don't write `fetch` calls for the basic operations.

## Run it

```bash
bun install
bun run dev     # creates + seeds the DB from the templates, serves on :3000
```

Sign in at [/login](http://localhost:3000/login) with `me@spark-html.com` and
the password `spark`. It's a plain form, so it works with JavaScript turned
off.

## Where to find each feature

| Feature | Where |
|---|---|
| Layouts | `pages/_layout.html`: the nav, styles, `app.js` and the `author` query, shared by every page |
| Filesystem routing | `pages/index.html` → `/`, `pages/about.html` → `/about` |
| Dynamic routes | `pages/blog/[slug].html` → `/blog/:slug`; `:slug` is used in the SQL |
| Named page data | `posts = SELECT …` names the variable in the block and doesn't create an endpoint |
| Real 404s | `<template else status="404">` on the missing-post branch |
| Guards | `/admin`: `<spark-ssr guard="session" redirect="/login" />` |
| Forms without JS | `pages/login.html` and the logout button are plain forms that redirect back with a 303 |
| Form validation | the login form's `required` and `type="email"` are also checked on the server |
| Tables from templates | `seed/*.json` + `<spark-ssr table="…" seed="…">` create and fill the tables at startup; `bun run db` shows the changes |
| Live updates | `<spark-ssr table="todos" … live />`; open /admin in two tabs to see it |
| `<title>` and `<meta>` per page | plain tags at the top of each page, with `{expr}` values |
| SEO | og:title and og:description come from the head; `/sitemap.xml` lists every `/blog/:slug` from its query; `/robots.txt` respects the admin page's `noindex` |
| Props from the server | `index.html` passes each `post` row to `post-card.html` |
| Built-in CRUD helpers | the `/admin` page `<script>` gets `api_create`, `api_update`, `api_delete` and `refresh()`, so you don't write `fetch()` calls |
| Auth | `"auth"` in `spark.json` gives you sessions, login with `POST /api/users?auth` and hashed passwords |
| Per-user data | `posts` and `todos` have a `user_id` column, so their APIs only return the signed-in user's rows (401 when signed out) |
| Drafts | the `[slug]` query uses `published = 1 OR :session.id IS NOT NULL`, so a signed-in author can preview drafts |
| Middleware | `middleware.html` disables public signups (single-author blog) |
| Background jobs | `<spark-ssr job="notify-author" on="insert:posts" />` runs `jobs/notify-author.js` after every new post |
| Mail | `"mail": "./lib/mail.js"` in `spark.json`; call `req.mail(…)` from a job or handler. The default just logs, so swap in your provider |
| OpenAPI and a typed client | `/__spark/openapi.json` and `/__spark/client.ts`, generated from the backend |
| Schema changes | `bun run db` shows and applies changes that add things; changing a column type or dropping one needs `bun spark-ssr db push --force` |
| Aggregates | the `COUNT(*)` in `about.html` gives an object, used as `{stats.n}` |
| Dark/light theme | spark-html-theme: one line in `app.js` and `theme-toggle.html`; the script that prevents a flash is added for you |
| Fonts | `"fonts"` in spark.json adds spark-html-font's tags to every `<head>` |
| Images | `bun run build` runs spark-html-image over `dist/` (webp and srcset) |

## How it fits together

- `pages/_layout.html` wraps every page in its folder, and `<slot>` is where
  the page goes. Variables from its `<spark-ssr>` blocks can be used in every
  page it wraps.
- A page's plain `<script>` runs on the server, unless the page is
  interactive and has data (handlers or binds plus a `<spark-ssr>` source).
  In that case it becomes the script of a client component: the framework
  adds `api_create`, `api_update`, `api_delete` and `refresh()`, fills your
  state from the data, writes any handler you leave out, and then adds your
  code. `/admin` is an example: the whole posts and todos UI is a few
  handlers. `<script type="module">` and `src` scripts are always sent to the
  browser unchanged.
- A component's `<script>` runs in the browser. Otherwise components only
  render the props they get.
- Any data source can be interactive: a table, a `SELECT`, a URL, a markdown
  glob or a JS module. You don't need a database for it (the no-database
  template filters its markdown posts in the browser).
- `<spark-ssr>` declares data. `var = SELECT …` names page data,
  `table="…"` gives you a REST API for the table (with `seed`, `live`,
  `limit` and `search`), and `guard="…"` protects the page.
- Plain forms that post to `/api/*` work without JavaScript. On success they
  redirect back with a 303, and the validation attributes in the markup are
  checked on the server.
- `job="…"` on a `<spark-ssr>` runs `jobs/<name>.js` on a schedule
  (`every="1d"`) or after a write (`on="insert:posts"`). `mail()` uses the
  sender set in `"mail"` in `spark.json`. Other programs can use the
  generated [`/__spark/openapi.json`](http://localhost:3000/__spark/openapi.json)
  and the typed `/__spark/client.ts`.
- Pages, layouts, components, queries and middleware all reload when you save
  them, and in dev errors are shown on the page instead of a bare 500. Open
  [/__spark/plan](http://localhost:3000/__spark/plan) to see the backend
  spark-ssr worked out from your templates.

## Performance

In production (`bun run start` or the built binary) these are on without any
config:

- Each page and component is compiled once into a function that writes a
  string. A request doesn't build a DOM or parse HTML again.
- Pages for signed-out visitors whose output only depends on the URL are
  served from memory. The cache is cleared by the same writes that drive
  `live`. Set `"responseCache": <seconds>` in spark.json to change it
  (default 60, `false` turns it off).
- Large list pages send their `<head>` right away and stream the rows.
- Loops over relations (`each="c in post.comments"`) are loaded with one
  `IN (…)` query, and sources with `cache="…"` are kept in a size-limited
  cache.

## Deploy

```bash
bun run build            # dist/ + compiled binary; images optimized
bun spark-ssr build --docker   # …plus a Dockerfile
PORT=3000 ./dist/app
```

Set a fixed session secret in production so people stay signed in across
restarts: `"auth": { …, "secret": "ENV.SESSION_SECRET" }` in spark.json.

To use Postgres instead of SQLite, change one line in spark.json:
`"db": "postgres://…"`.
