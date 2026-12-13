# Spark App

A starter app made with [spark-html](https://github.com/wilkinnovo/spark-html).
Components are plain `.html` files. There's no compiler and no virtual DOM.

It has several pages with client-side routing, a few demos and shared
styles. Edit any component and save, and the page updates. Depending on what
you picked when you created it, it also uses `spark-html-theme` (dark and
light), `spark-html-image` (webp and avif at build time), `spark-html-sri`
(integrity checks) and `spark-html-manifest` (PWA manifest, icons and an
offline shell). `spark-html-head`, `spark-html-persist`, `spark-prerender`
and `spark-html-devtools` are always included.

## Develop

```bash
bun install
bun run dev          # dev server with HMR
```

In dev, `spark-html-devtools` adds a panel where you can look at component
state, stores and the component tree.

## Build

```bash
bun run build     # static output → dist/, serve anywhere
bun run preview   # preview the production build locally
```

`bun run build` uses `spark-prerender` to run your app at build time and
write the rendered HTML into `dist/`. Search engines and other tools see the
real headings, text and links instead of empty placeholders, and the page
becomes interactive once the browser loads it.

The `<title>` and `<meta>` tags for each route are set with `spark-html-head`
in `src/main.js`.

If you don't need this, remove the `prerender(...)` step from
`spark.config.js`.

## Architecture

Routing is set up in `src/main.js`. `router()` from `spark-html-router` is
used instead of `mount()` and finds your routes in the `<template route>`
blocks in `index.html`. `head()` from `spark-html-head` sets the title and
meta tags per route, and `spark-html-devtools` adds its panel in dev.

Each route is an HTML file in `public/components/`.

## What's in it

Each component in `public/components/` shows a Spark feature. They only use
the published, stable API:

| Component | Features shown |
|---|---|
| `nav.html` | Client routing (active link highlight via `aria-current="page"`), theme toggle via `useStore('theme')` |
| `hero.html` | Local state, `$:` reactive declarations, shared store (`useStore('app')`) |
| `home.html` | A page: `hero` and the demo components for the `/` route |
| `about.html` | A page: `feature-card` with props and slots for the `/about` route |
| `demo-todo.html` | `bind:value`/`bind:checked`, `<template each>` with `key`, `$:` derived counts |
| `demo-props.html` | `export let` props, named `<slot>`, component composition |
| `demo-await.html` | `<template await>` with `once()`, `onMount`, loading/then/catch states |
| `feature-card.html` | Reusable card via `export let` + `<slot>`, used by `about` and `demo-props` |
| `footer.html` | A static component imported by the page shell |

A component is a `.html` file with an optional `<script>` and `<style>`.
Top-level variables are state, and assigning to one updates that component.
Use `$:` for derived values, `useStore(name)` to share state between
components, `bind:value` for two-way binding, and attributes on the `import`
placeholder to pass props.

The [docs](https://spark-html.dev/docs) have the full template syntax.
