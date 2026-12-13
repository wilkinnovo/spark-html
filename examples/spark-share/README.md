# sparkShare

A file-sharing app like Dropbox, built only with `spark-ssr`. No build step,
no external storage and no client framework besides spark-html. It's laid
out like `create-spark-html-app`'s `template-ssr`.

## Features

- Email/password auth (signup, login, logout) via spark-ssr's built-in auth table
- Profile with avatar upload, name/bio editing (`/settings`)
- Public profile pages (`/u/:id`) showing a user's public files
- Upload any file type (documents, images, video, audio, spreadsheets, archives)
- Per-file visibility: private (only people with the link) or public (also listed on your profile)
- Unique share links (`/s/:token`) with an inline viewer for images, video, audio and PDFs
- Homepage discovery feed of recently shared public files
- Sample data: 4 users and 11 documents (see `seed/`)

## Run it

```sh
bun install
bun run dev      # http://localhost:3000
```

Seeded accounts (the password for all of them is `spark`): `ava@sparkshare.dev`,
`ben@sparkshare.dev`, `cleo@sparkshare.dev`, `drew@sparkshare.dev`.

## How it's built

- `pages/_layout.html` has the nav and footer. `me` (the signed-in user, not
  the raw session) is a data source in the layout, so every page has it.
- `pages/dashboard.html` has the upload form (a plain multipart `<form>`
  that works without JavaScript) and the file list with a visibility toggle,
  copy link and delete.
- `pages/settings.html` edits the profile and uploads the avatar. It sends
  the file straight to the auth table's `PATCH` (which only allows your own
  account), because the built-in helper only sends JSON.
- `pages/u/[id].html` is the public profile grid.
- `pages/s/[token].html` is the share-link viewer. Like Dropbox, the token is
  the only access control: `visibility` only decides whether a file is
  listed on a profile, not whether the link works.
- `lib/*.js` are module data sources
  (`<spark-ssr>foo = ./lib/foo.js</spark-ssr>`). They're used where a query
  needs display values (readable file sizes, dates, file-type icons). Those
  are computed on the server so the first render already has them, because
  a hydrating page's `<script>` doesn't run on the server.
- `middleware.html` blocks `GET /api/users` completely. spark-ssr used to
  serve that endpoint without a login for any auth table, which leaks data in
  a multi-user app. That was fixed in spark-ssr 1.0.1 (bugs.md #7: signed out
  gets 401, a session gets its own row, an admin gets all). The block stays
  as an extra layer, since nothing in this app uses the endpoint.
