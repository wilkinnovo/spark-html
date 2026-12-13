# Pinspire

A Pinterest-style app with boards, pins, photo upload, likes, saves,
comments, follows and search, built only with `spark-ssr` (with a database)
and the other Spark packages. There's no other framework and no hand-written
DOM code. Everything interactive is template directives (`bind:`,
`onclick={}`, `each`, `if`, `await`) and a page `<script>`'s own state.

## Run it

```bash
bun install   # from the repo root — this is a workspace package
cd examples/pinterest
bun spark-ssr
```

Then open `http://localhost:3000`. Seeded accounts (the password for all of
them is `password123`):

| Email | Username |
|---|---|
| ada@pinspire.dev | @ada |
| nova@pinspire.dev | @nova |
| kai@pinspire.dev | @kai |
| mira@pinspire.dev | @mira |

`bun spark-ssr db` shows the schema spark-ssr inferred, and
`bun spark-ssr build` makes a production build.

## What's here

- Auth: signup, login and logout (`pages/login.html`, `pages/signup.html`).
  The extra profile fields (`name`, `username`, `bio`, `avatar`) become real
  columns because they're in the signup form.
- Photo upload: `pages/create.html` is a plain `<input type="file">` in a
  multipart form. spark-ssr streams the file to `uploads/` and saves its URL
  like any other field.
- Boards: `pages/boards/new.html` uses the generated API, and every new user
  gets a default board from `jobs/createDefaultBoard.js`
  (`<spark-ssr job="…" on="insert:users" />`).
- Home feed: `pages/index.html` is a masonry grid made with CSS columns, with
  `?q=` search over title and description. It has no `<script>`, so in
  production it can be served from the response cache.
- Pin page: `pages/pin/[id].html` has likes, saving to a board (with "create
  a new board" right there, via `api/save.html`), comments (through
  `api_create`) and deleting your own pin. A pin that doesn't exist returns
  a 404.
- Boards and profiles: `pages/board/[id].html` shows a board's own pins plus
  pins saved to it from elsewhere (a `UNION`), and `pages/u/[username].html`
  has tabs for created pins and boards, follower and following counts, and a
  follow button (`api/follow.html`).

`bugs.md` lists the bugs and edge cases found while building this. Several
were real bugs in `spark-ssr` and `spark-html`, and most were fixed there,
with regression tests in each package.
