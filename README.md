<p align="center">
  <img src="website/public/banner.svg" alt="Spark HTML 1.10.4. HTML that reacts. A counter in one HTML file." width="880" />
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/spark-html"><img alt="npm" src="https://img.shields.io/npm/v/spark-html?color=ffd24a&amp;label=spark-html" /></a>
  <a href="https://www.npmjs.com/package/spark-ssr"><img alt="spark-ssr on npm" src="https://img.shields.io/npm/v/spark-ssr?color=ffd24a&amp;label=spark-ssr" /></a>
  <img alt="size" src="https://img.shields.io/badge/gzip-17.83%20kB-ffd24a" />
  <img alt="deps" src="https://img.shields.io/badge/dependencies-0-ffd24a" />
  <a href="https://github.com/wilkinnovo/spark-html/blob/main/LICENSE"><img alt="license" src="https://img.shields.io/npm/l/spark-html?color=ffd24a" /></a>
  &middot; <a href="https://spark-html.dev">site</a>
  &middot; <a href="https://spark-html.dev/docs">docs</a>
  &middot; <a href="https://spark-html.dev/ssr">SSR</a>
  &middot; <a href="https://github.com/wilkinnovo/spark-html/releases">releases</a>
</p>

---

> "Spark-html is what web frameworks could've been if we didn't spend 21 years bolting JS frameworks on top of HTML instead of just reading the HTML."
> — Anon9

**HTML that reacts.**

A Spark component is an `.html` file. The browser loads that file as you wrote
it, and Spark makes it reactive.

```html
<!-- components/counter.html -->
<h2>Count: {count}</h2>
<button onclick={inc}>+1</button>

<script>
  let count = 0;
  function inc() { count++; }
</script>
```

The runtime is 17.83 kB gzipped and has no dependencies. You can serve the
component above as a static file. See [Quick start](#quick-start).

## Build with a coding agent

Download [Build with Spark](https://spark-html.dev/downloads/build-with-spark.zip),
then follow the [install and first-prompt guide](https://spark-html.dev/docs#coding-agents)
for Codex or Claude Code. The skill includes three recipes and a runnable Spark
SSR app. It is optional and installs nothing in the runtime. Its
[source is in this repo](skills/build-with-spark/).

## Latest releases

[**spark-html 1.10.4**](https://github.com/wilkinnovo/spark-html/releases/tag/v1.10.4)
fixes hydration on links like `/reports?tab=all`. Spark sends the full query
to the server and matches the component by name, so the report appears once.

[**spark-ssr 1.8.0**](https://github.com/wilkinnovo/spark-html/releases/tag/ssr-v1.8.0)
adds `<slot navigate></slot>` to layouts. A player in the header can keep
playing while you browse. Spark updates the title, canonical link and social
tags as you go. [See the radio player example](https://spark-html.dev/ssr#navigation).

## Why Spark

More and more of the web is written by AI. Spark is for the people who still
like to write their apps by hand, read every line they ship and understand the
whole stack. It tries to make that as easy as possible and then gets out of the
way. Your source isn't rewritten, there's no virtual DOM between you and the
page, and you get no scaffolding you didn't ask for. The project is 22 small
packages. You can read any one of them in a sitting, and you only install the
ones you use.

Everything documented is stable API for all of 1.x. The few parts that may
still change in a minor release are marked experimental in each package's
README. The runtime's size budget is frozen for 1.x too: a feature that doesn't
fit goes into a separate package.

## Quick start

```bash
bunx create-spark-html-app@latest myapp
cd myapp && bun install && bun dev
```

To add Spark to an existing project, use `spark-html-bun`. It is the dev
server, bundler and preview server, and you don't need a build step during
development:

```js
// spark.config.js (optional, every setting has a default)
export default {};

// main.js
import { mount } from 'spark-html';
mount();
```

```html
<!-- index.html -->
<div import="components/counter"></div>
```

You can also skip installing anything and load Spark from a CDN:

```html
<script type="importmap">
  { "imports": { "spark-html": "https://esm.sh/spark-html@1" } }
</script>
<div import="components/counter"></div>
<script type="module">import { mount } from 'spark-html'; mount()</script>
```

Serve the folder with any static server and open it. Components are plain
files at a URL, so you can even `import` one from a CDN. See
[`examples/no-build`](examples/no-build).

## Performance

The table below records the 1.10.0 run. The current release is listed under
[Latest releases](#latest-releases).

These numbers come from the [krausest js-framework-benchmark](https://github.com/krausest/js-framework-benchmark),
run locally with its webdriver-ts harness using Spark and the
`vanillajs` reference in the same session, 25 iterations each, windowed
Chromium. Spark is also listed in the official benchmark (PR #2048).

| Benchmark | vanilla (ms) | spark (ms) | ratio |
|---|---:|---:|---:|
| create 1,000 rows | 83.1 | 106.1 | 1.28× |
| replace 1,000 rows | 92.8 | 113.8 | 1.23× |
| update every 10th (×16) | 41.9 | 49.5 | 1.18× |
| select row | 13.6 | 12.4 | 0.91× |
| swap rows | 49.4 | 64.4 | 1.30× |
| remove one | 47.0 | 52.3 | 1.11× |
| create 10,000 rows | 902.6 | 1085.8 | 1.20× |
| append 1,000 | 94.5 | 122.0 | 1.29× |
| clear (×8) | 29.6 | 32.6 | 1.10× |
| CPU geomean | | | 1.172× |

On the published solidjs.com scale, Vue sits at 1.31 and Angular at 1.45. Run
memory is about 1.46× vanilla.

First paint isn't in the table. The harness takes one sample per run, and the
number depends more on the machine's display setup than on the framework: 1.96×
in this run, 0.96× in the 1.8.0 run on another machine, 1.5–2.4× on the CI
runner. Between releases it hasn't moved. A headless A/B of 1.8.2, 1.9.0 and
1.9.1 over 60 alternating rounds measured 86.5, 86.8 and 87.4 ms.

1.9 and 1.10 had no performance work, and the 1.10.0 run matches the 1.9.1 run
on the same machine (1.170×). The 1.8.0 run measured 1.185× on a different
machine, so the lower number now isn't a real gain. The nightly CI benchmark
puts 1.9.1 (1.21×, 1.24×) in the same range as 1.8.2 over eleven nights
(1.19–1.25×). Select row is the one result that changed: 1.18–1.37× for 1.8.2
on CI, 1.09–1.14× for 1.9. All raw tables are in `benchmarks.md`.

Why it's fast:

- Spark doesn't generate code from your template. It reads the template once
  and updates the DOM directly, so there is no tree to build and diff on every
  change.
- Each binding knows which variables it reads. Changing a variable updates only
  the bindings that use it:

  ```html
  <p>{a} + {b} = {a + b}</p>
  <p>{c}</p>
  <script>let a = 1, b = 2, c = 3;</script>
  ```

  Changing `a` re-evaluates `{a}` and `{a + b}` and leaves `{c}` alone.

- Changing one item in a list only touches that row:

  ```html
  <template each="todo in todos" key="todo.id">
    <p>{todo.text}: {todo.done ? '✓' : '○'}</p>
  </template>
  <script>let todos = [{ id: 1, text: 'a', done: false }, /* …999 more… */];</script>
  ```

  `todos[3].done = true` re-renders row 3. The other 999 rows aren't visited.
  When the list itself changes (push, splice, sort), rows whose key didn't
  move are skipped.

- Keyed lists are reconciled with as few DOM moves as possible. Swapping two
  rows is 2 moves, not 997. New rows are cloned from a prepared template 64 at
  a time, and row events go through one listener on the document, so creating
  1,000 rows adds no event listeners.
- Bindings like `key === selected ? 'on' : ''` are indexed by key. Changing
  the selection updates two rows, the old one and the new one.
- Mutating state in place (`rows[i].label += '!'`, `map.set(k, v)`,
  `set.add(x)`) is tracked like reassignment and is just as fast. You don't
  need immutable updates.
- After the first render, while the browser is idle, Spark runs its row code
  once on a detached copy of your template. The first real click then runs
  already-optimized code.
- On the server, [`spark-ssr`](packages/spark-ssr/README.md) compiles each
  page and component once into a function that writes a string.
  A 1,000-row page went from about 27 ms to about 4 ms,
  and public pages are cached in memory in production.

## Limits

These are deliberate. Spark keeps things simple rather than covering every
case.

- Each component has one reactive scope. All its top-level `let` and
  `function` declarations live in it.
- Only top-level declarations become state. `let` and `const` inside a
  function are normal locals, and destructuring (`let {a} = obj`) is always
  local.
- Class instances and `Date` objects aren't deeply reactive. Reassign the
  variable to trigger an update. Plain objects, arrays, `Map` and `Set` are
  tracked.
- Loops match rows by index unless you add `key="…"`. Add a key when rows can
  reorder, so focus and element state stay with the right row.
- Spark scans component scripts rather than fully parsing them. Strings,
  comments, template literals and regex literals are handled, top-level
  functions hoist as usual, and top-level `await` works. One case it gets
  wrong: a regex right after a `)` (`if (x) /re/.test(y)`) is read as a
  division, so a quote or brace inside that regex can confuse it. Put the
  regex in a variable.
- `name` on an import placeholder is the component's identity, not a prop.
  Spark warns if you use it as one.
- A component's `<script>` runs once with its defaults before props are
  applied. Derive values from props with `$:` (`$: total = items.length`), not
  a plain `let`.
- `@click="…"` isn't Spark syntax and does nothing (Spark warns). Write
  `onclick={…}`.
- Expressions and handlers run through `new Function`, so a strict Content
  Security Policy needs `unsafe-eval`. To check the integrity of what you
  load, use [`spark-html-sri`](packages/spark-html-sri/README.md).
- `import.meta` isn't available in component scripts, because imports are
  replayed as dynamic `import()`. Without a bundler, bare specifiers need an
  import map.

## How it works

1. `mount()` finds the `<div import="…">` placeholders and fetches each file.
2. The `<script>` and `<style>` are cut out of the file's text before the
   markup goes into the DOM. (Browsers don't run scripts inserted with
   `innerHTML`, so this avoids a whole class of bugs.)
3. The script runs inside a `Proxy` scope. Each assignment schedules an
   update of that component's DOM, and updates are batched into one
   microtask.
4. Parts of the template with no bindings are skipped after the first render,
   so an update costs time in proportion to the dynamic parts only.
5. Objects and arrays in state are wrapped in proxies, so `todos.push(x)` and
   `row.done = true` re-render without replacing the value. `Map` and `Set`
   are tracked too.
6. Styles are scoped with a `[name="component"]` prefix. `@media` and
   `@supports` are scoped, `@keyframes` and `@font-face` are left as they
   are, and `:global(…)` opts out.
7. List rows keep their DOM nodes across updates, so an input inside a loop
   keeps focus.
8. Components stay hidden (`visibility:hidden`) until they've rendered, so
   you never see raw `{braces}`.

## Packages

The runtime:

| Package | What it does |
|---|---|
| [`spark-html`](packages/spark/README.md) | Components, reactivity, stores (`store`, `derived`), form binding (`bind:form`), scoped styles and `npx spark-html doctor`. 17.90 kB gzipped, no dependencies. |

Everything else is optional. Install only what you need.

UI:

| Package | What it does |
|---|---|
| [`spark-html-router`](packages/spark-html-router/README.md) | Routing with `<template route>` and `router()`: nested routes and layouts, `route.query`, active links. |
| [`spark-html-theme`](packages/spark-html-theme/README.md) | Dark, light and system themes with `theme()`. Remembers the choice and doesn't flash on load. |
| [`spark-html-head`](packages/spark-html-head/README.md) | Sets `<title>` and `<meta>` per route, with a `head` store for overrides from components. |
| [`spark-html-motion`](packages/spark-html-motion/README.md) | Enter and leave transitions on `if` and `each` blocks: `transition="fade\|slide\|scale"`. |
| [`spark-html-devtools`](packages/spark-html-devtools/README.md) | An in-page panel showing store state, the component tree and which parts re-render. |

Data:

| Package | What it does |
|---|---|
| [`spark-html-query`](packages/spark-html-query/README.md) | A store that fetches its own data, with `loading`, `error`, `data` and `refetch`. |
| [`spark-html-persist`](packages/spark-html-persist/README.md) | Saves a store to localStorage and restores it on reload. |
| [`spark-html-websocket`](packages/spark-html-websocket/README.md) | A WebSocket as a store: reconnects on its own, parses JSON, has `status` and `send()`. |

Build, server and assets:

| Package | What it does |
|---|---|
| [`spark-html-bun`](packages/spark-html-bun/README.md) | Dev server, bundler and preview server on Bun (`spark dev`, `spark build`, `spark preview`), with hot reload per component. |
| [`spark-prerender`](packages/spark-prerender/README.md) | Renders each route to real HTML at build time for SEO, plus a sitemap and robots.txt. No server needed. |
| [`spark-ssr`](packages/spark-ssr/README.md) | Server rendering on Bun where your templates also define the backend: database schema, REST API, auth and sessions, jobs and mail. See its [`SECURITY.md`](packages/spark-ssr/SECURITY.md). |
| [`spark-html-image`](packages/spark-html-image/README.md) | Converts images to webp and avif at build time and adds a responsive `srcset`. |
| [`spark-html-font`](packages/spark-html-font/README.md) | Generates `@font-face`, preload tags and size-matched fallback fonts so text doesn't jump when fonts load. |
| [`spark-html-manifest`](packages/spark-html-manifest/README.md) | Builds the PWA manifest, icons, head tags and an optional service worker from one config. |
| [`spark-html-offline`](packages/spark-html-offline/README.md) | A small service worker that caches components imported from a CDN, so they work offline. |
| [`spark-html-sri`](packages/spark-html-sri/README.md) | Subresource Integrity: hashes built files and components and checks them at runtime, with an allow list for remote origins. |
| [`spark-html-dev-tls`](packages/spark-html-dev-tls/README.md) | HTTPS for the dev server, so camera, microphone, geolocation and service workers work when you test from a phone on your network. |

Tools:

| Package | What it does |
|---|---|
| [`create-spark-html-app`](packages/create-spark-html-app/README.md) | Creates a new app: `bunx create-spark-html-app@latest`. |
| [`prettier-plugin-spark`](packages/prettier-plugin-spark/README.md) | Formats the `<script>` and `<style>` in components and leaves the markup as it is. |
| [`spark-html-language-server`](packages/spark-html-language-server/README.md) | Editor support: errors, go to definition, prop completion and hover docs. Knows about spark-ssr. |
| [`spark-html-test-utils`](packages/spark-html-test-utils/README.md) | Test components without a browser: `mount(fixture)` on linkedom, inspect state, fire DOM events. |

## This repo

```
packages/   spark-html and the 21 other packages
examples/   basic, jsimports, no-build, pinterest, spark-chat, spark-share, tabtube
editors/    Zed and VS Code extensions
website/    spark-html.dev (docs, playground, tutorials), built with Spark
```

```bash
bun install      # link the workspaces
bun run dev      # run the example app
bun run site     # run the website
bun run test     # unit tests, no browser needed
bun run e2e      # Playwright tests
```

If you've built something with Spark, open a PR to add it to the
[showcase](https://spark-html.dev/showcase).

## Changelog

[CHANGELOG.md](CHANGELOG.md) lists every published version of every package.
Each one is also a [GitHub Release](https://github.com/wilkinnovo/spark-html/releases).

## License

MIT
