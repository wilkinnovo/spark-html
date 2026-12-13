# spark chat: a WhatsApp-style app on spark-ssr

One-to-one messages in real time, sign-in, profiles with a photo, and a chat
screen with a contact list and a conversation. It's all rendered on the
server, updates live, and is made from a few `.html` files and one SQLite
database. There's no build step, setup script, client-side router or socket
code.

## Run it

```bash
bun install
bun run dev     # creates + seeds the DB from the templates, serves on :3000
```

Sign in at [/login](http://localhost:3000/login) with `milo@spark-html.com`
and the password `spark` (every seeded user has the same password), or
[create an account](http://localhost:3000/signup). Open two tabs signed in as
different users to see `live` deliver messages between them.

## Where to find each feature

| Feature | Where |
|---|---|
| Auth (login, signup, logout) | `"auth"` in `spark.json` gives sessions; `pages/login.html` and `pages/signup.html` are plain forms and work without JS |
| Chat screen | `pages/index.html`: contact list (`aside.sidebar`) and conversation, chosen with `?with=<id>` |
| Real-time messages | `<spark-ssr table="messages" … live />`: each message notifies every open tab, which reloads its data with its own session |
| Profile and settings | `pages/profile.html`: name and bio with `api_update`, avatar upload, theme toggle, sign out |
| Profile photo upload | `pages/profile.html` sends a multipart form to `api/avatar.html`, a custom endpoint using `req` and `db` (`api_update` only sends JSON, so it can't send a file) |
| User list | the `contacts` query in `pages/index.html`: every other user, clickable |
| Sample data | `seed/users.json` (6 users) and `seed/messages.json` (a first conversation), applied once on the first run |
| Per-user reads | the `thread` query filters by `:session.id` and `:with`, so you only see your own conversations |
| Guards | every page except the login pages: `<spark-ssr guard="session" redirect="/login" />` |
| Forms without JS | login, signup, avatar upload and logout are plain forms that redirect back with a 303 |
| Reusable component | `components/avatar.html`: shows initials on a color picked from a hash when there's no photo; used on every page |
| Same look as spark-html.dev | JetBrains Mono, the `--spark` gold accent (`#ffd24a`), dark by default with spark-html-theme |

## How it fits together

- `pages/_layout.html` wraps every page. Here it only adds the stylesheet and
  the `app.js` script, because the chat and login screens each have their
  own layout (a contact list makes no sense on `/login`).
- `pages/index.html`'s `<script>` is a client component, because the page has
  binds, handlers and a data source. That gives it `api_create` and
  `refresh()`, so there's no hand-written `fetch()`.
- `components/avatar.html`'s `<script>` runs in the browser like any Spark
  component. It only computes the initials and color. All updates go through
  Spark's directives (`bind:`, `onclick`, `each`, `if`, stores), not manual
  DOM code.
- `<spark-ssr>` declares data. `table="messages" … live` gives you the
  table, sample data, a per-user REST API and updates across tabs. The
  second `<spark-ssr>` block on the page runs named `SELECT`s that are
  limited to the signed-in user (`me`, `contacts`, `peer`, `thread`) and
  don't create an endpoint.
- `middleware.html` is empty on purpose. spark chat lets anyone sign up,
  unlike the single-author blog template it started from.

## Deploy

```bash
bun run build            # dist/ + compiled binary
bun spark-ssr build --docker   # …plus a Dockerfile
PORT=3000 ./dist/app
```

Set a fixed session secret in production so people stay signed in across
restarts: `"auth": { …, "secret": "ENV.SESSION_SECRET" }` in spark.json. To
use Postgres instead of SQLite, change one line: `"db": "postgres://…"`.
