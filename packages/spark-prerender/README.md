# spark-prerender

Makes a client-rendered [spark-html](https://www.npmjs.com/package/spark-html) site readable by search engines, without rewriting it, running an SSR server or changing your app code.

It's a command you run at build time. Give it your entry HTML and it writes back the fully rendered page: `{interpolations}` filled in, `each`, `if` and nested imports rendered, component `<style>` scoped and inlined, and page metadata added to `<head>`.

## How it works

It doesn't have its own renderer. The Spark runtime doesn't depend on the browser's DOM, so prerendering:

> sets up a server-side DOM (linkedom) and the few globals the runtime needs, runs the real `mount()`, waits for the components to finish, and serializes `document`.

Because it's the same renderer, the prerendered page and the page in the browser can't disagree.

## Install

```bash
bun add -d spark-prerender
```

## Use

```bash
# one page or many (multi-page sites are an MPA — just list each page)
bunx spark-prerender dist/index.html dist/docs.html

# write copies elsewhere instead of rewriting in place
bunx spark-prerender site/index.html --out build --root site
```

As a post-build step over any `dist/`:

```bash
spark build
bunx spark-prerender dist/index.html dist/docs.html
```

### As a spark-html-bun pipeline step

Or let `spark build` run it for you:

```js
// spark.config.js
import prerender from 'spark-prerender/bun';

export default {
  pipeline: [
    prerender({ pages: ['index.html', 'docs.html'] }),
  ],
};
```

It runs after the build and rewrites each page in place. If a page fails, it's
logged and skipped, and the build still succeeds with the client-rendered
HTML.

For an app with routes, `_redirects` is written to the build output (Netlify
reads it from there), but `vercel.json` is written to the project root, because
Vercel reads its config from the repo root and would ignore a copy in `dist/`.

An app with routes also gets a `404.html`, which GitHub Pages and most static
hosts serve for unknown paths. It renders the app's `route="*"` catch-all, or
the router's default 404 page if there isn't one. If you ship your own
`404.html` (for example from `public/`) or declare a `/404` route, yours is
used and none is generated.

### sitemap.xml and robots.txt

Apps with routes also get these two files, which nobody should have to keep
up to date by hand:

```js
prerender({
  site: 'https://example.com',                     // enables sitemap.xml
  extraRoutes: async () => (await getProjects()).map((p) => `/projects/${p.slug}`),
});
```

- `robots.txt` is written with no config (`Allow: /`). If `site` is set, it
  also points to the sitemap.
- `sitemap.xml` needs `site`, because sitemaps use absolute URLs. It lists
  every fixed route, and `extraRoutes` adds URLs that come from data (CMS
  slugs and so on).
- A route marked `<template route="/admin" noindex>` is left out of the
  sitemap, listed under `Disallow` in robots.txt, and its prerendered page
  gets `<meta name="robots" content="noindex">`.
- Your own `sitemap.xml` or `robots.txt` (for example from `public/`) is
  never overwritten. The CLI's `--site <url>` does the same as the option.

### Options

| Flag | Meaning |
|------|---------|
| `--out <dir>` | Write `<dir>/<basename>` instead of rewriting the entry in place. |
| `--root <dir>` | Base dir for resolving `import="components/x"` (default: the entry's dir; also tries `<root>/public` and `<root>/dist`). |
| `--vercel-root <dir>` | Where to write `vercel.json` for a routed entry (default: cwd). Vercel reads its config from the project root, not the build output. |
| `-h`, `--help` | Show help. |

### Programmatic API

```js
import { prerender } from 'spark-prerender';

const html = await prerender('dist/index.html', { root: 'dist' });
```

## Metadata

It reads a few specially named variables from each component's scope (the
first one defined wins, in DOM order) and writes them into `<head>`:

```html
<script>
  let pageTitle = 'Spark — HTML that reacts!';
  let pageDescription = 'Single-file HTML components with built-in reactivity.';
</script>
```

This gives you a static `<title>` and `<meta name="description">`.
`ogTitle`, `ogDescription` and `ogImage` work too and become
`<meta property="og:…">`. Pass your own `meta` mapping to `prerender()` to
change the names. If no component declares any of them, the entry's
`<head>` is left as it is.

## `onMount` doesn't run at build time

`onMount` is for things that only make sense in a live page (WebSockets,
timers, measuring the DOM), so prerendering skips it and the browser runs it
as usual. You don't need a `typeof __SPARK_PRERENDER__ !== 'undefined'`
check: setup code that would crash or hang on the server just doesn't run,
and the component's loading state is what ends up in the HTML. For content
that should be in the static HTML, use `load()` (below) or
`<template await>`.

## Data from an API: `load()`

If a component gets its content from an API, give it an async `load()`
function. The prerenderer calls it, waits for it and renders again, so the
data ends up in the static HTML. You don't need `onMount` or any import:

```html
<ul><template each="p in photos"><li>{p.title}</li></template></ul>

<script>
  let photos = [];
  async function load() {
    const res = await fetch('/api/photos');   // a DATA request, not a component
    photos = await res.json();
  }
</script>
```

Requests for components (relative `*.html` URLs) are read from disk.
Everything else (your data) goes to `options.fetch` if you pass one (point it
at fixtures or a local API), and otherwise to the real `fetch`:

```js
await prerender('dist/index.html', {
  fetch: async (url) => fetch(new URL(url, 'http://localhost:3000')), // local API
});
```

`load()` only runs at build time, and only in components that define it. The
browser still runs it as usual.

## Routes (spark-html-router)

If your entry uses [`spark-html-router`](https://www.npmjs.com/package/spark-html-router)
(`<template route>` blocks), you get one rendered HTML file per route without
extra config:

```bash
spark-prerender dist/index.html
# → index.html, about.html, projects.html …
#   + dist/_redirects (Netlify) and ./vercel.json at the project root
#     (clean-URL rewrites + SPA fallback). Override its location with
#     --vercel-root <dir>.
```

Each route's content is marked with `data-spark-route`, so the router in the
browser takes it over in place. Search engines get real content for every
URL, and users don't see a flash. The pipeline step does the same during
`spark build`. Helper functions: `routesOf(html)`, `routeToFile(route)`,
`redirectsFor(routes)`, `vercelConfigFor(routes)`.

## What it covers

It renders each component's initial state (interpolations, `each` and `if`,
nested imports, scoped styles, metadata variables) plus data loaded with
`load()`. That's enough for marketing pages, docs, landing pages and content
that comes from data.

Browser-only globals (`matchMedia`, `localStorage`, `sessionStorage`,
`IntersectionObserver`, `ResizeObserver`, `requestIdleCallback`, `scrollTo`)
are replaced with stand-ins, so components that use them at the top of their
script don't throw. Turn this off with `stubBrowserGlobals: false`, or add
and replace stand-ins with `stubs: { … }`.

Things to know:

- The entry's own `<script type="module">` runs (since 1.0). A `main.js`
  that does `store(…); mount()` runs before prerendering, so its stores are
  in the prerendered HTML. Each page gets its own copy of the runtime, so
  stores don't leak between pages. The prerenderer still calls `mount()`
  afterwards, which is safe.
- The output can be hydrated. Prerendered HTML keeps the `import` paths and
  props as attributes (`makeHydratable()`). A string prop that looks like a
  number, a boolean or `null` is written as a JSON string so it comes back as
  the same string (since 1.0.1; before that, `"02134"` came back as the
  number `2134`). In the browser, `mount()` takes over the prerendered DOM:
  it builds each component off-screen and swaps it in at once, so the user
  never sees a blank page or raw braces. The router takes over prerendered
  routes the same way.
- `spark-ignore` regions (such as `<pre>` code samples) are left as written,
  as in the browser.

## Notes

- Its only dependency is linkedom (the server-side DOM). It's a dependency
  of this package, not of `spark-html`, which has none.
- It needs `bun` or `node` installed, since it runs at build time. (The
  CDN-only setup doesn't use it.)

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).
