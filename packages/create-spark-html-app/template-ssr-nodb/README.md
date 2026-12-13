# Spark Notes: a spark-ssr blog without a database

A server-rendered blog that doesn't use a database. Each post is a markdown
file in `content/`, read with spark-ssr's file sources:

- `posts = ./content/*.md` is a glob source. Front matter becomes columns and
  the file name becomes the slug. It lists the posts on the home page.
- `post = ./lib/post.js` is a module source. It reads one post by `:slug` for
  each `/blog/:slug` page.

There's no table, query, ORM or build step.

```bash
bun install
bun run dev       # dev server with live reload
bun run build     # dist/ (a single binary) for production
bun run start     # run the production server
```

## Add a post

Add a markdown file to `content/` with `title`, `date` and `excerpt` in the
front matter. The file name is the URL: `content/my-post.md` becomes
`/blog/my-post`.

## Speed

Markdown files are cached, and the server only reads a file again when it
changes. In production, rendered pages are kept in memory (set
`"responseCache": <seconds>` in spark.json to change how long). A site based
on this template serves thousands of requests per second on one core without
a CDN.

## Need a database?

For users, comments, orders, an admin area, sign-in or `live` updates, create
the SSR template with a database instead:

```bash
bun create spark-html-app my-app   # choose SSR, then "with database"
```
