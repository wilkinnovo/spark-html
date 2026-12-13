# create-spark-html-app

Creates a new [Spark](https://github.com/wilkinnovo/spark-html) app: a Bun
project that uses `spark-html` for components and `spark-html-bun` for dev,
build and preview.

## Usage

```bash
bunx create-spark-html-app@latest my-app
```

Then:

```bash
cd my-app
bun install
bun run dev
```

Run it with no name to be prompted:

```bash
bunx create-spark-html-app@latest
```

## Project types: SSR and prerender

```bash
bunx create-spark-html-app@latest myapp              # client-only (default)
bunx create-spark-html-app@latest myapp --ssr        # SSR with spark-ssr
bunx create-spark-html-app@latest myapp --prerender  # static site with spark-prerender
```

Without a flag, and in an interactive terminal, it asks you which one you
want.

`--ssr` creates an app in three parts: pages that load their data with
`<spark-ssr>`, components that only handle UI and are imported with
`<div import>`, and a `spark.json` with the database connection. It comes
with a SQLite dev database that already has data in it. There's no build
step: run `bun run dev` and it's up.

`--prerender` creates a small static site. Its build uses `spark-prerender`
to write the rendered HTML into `dist/`.

## What's included

The new app has most of the Spark packages already set up. It's easier to
delete what you don't need than to add what you do:

| Always on | Optional (prompted) |
|-----------|---------------------|
| `spark-html`: the runtime | `spark-html-router`: multi-page app *(default yes)* |
| `spark-html-head`: title and meta tags | `spark-html-theme`: dark/light toggle *(yes)* |
| `spark-html-persist`: a localStorage store example | `spark-html-image`: webp/avif and srcset at build time *(yes)* |
| `spark-prerender`: HTML for SEO, sitemap, robots.txt | `spark-html-sri`: integrity checks *(yes)* |
| `spark-html-devtools`: inspector, dev only | `spark-html-manifest`: PWA manifest, icons, offline shell *(no)* |

Each included package comes with a small demo component.

To skip the questions, pass flags:

```bash
bunx create-spark-html-app@latest my-app --yes       # accept the defaults
bunx create-spark-html-app@latest my-app --all       # everything on
bunx create-spark-html-app@latest my-app --minimal   # core only
bunx create-spark-html-app@latest my-app --pwa --no-image   # per-feature
```

It's all plain HTML and JavaScript, with no compiler and no special file
format. Edit a component, save, and the page updates.

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).

## License

MIT
