# Changelog

Every published version of every package in this repository, newest first.
Each heading is `## <package> <version> (<date>)`. The publish workflows read
the section for the version they just published and use it as the text of the
GitHub Release, and `npm test` fails when a package's current version has no
section here.

Versions follow semver; [V1-API-FREEZE.md](V1-API-FREEZE.md) says what counts
as the public API. Releases before 1.9.0 are summarized in one line each; the
commit history has the detail.

## spark-html 1.10.4 (2026-12-21)

- Fixed hydration on URLs with a query string. Opening `/reports?tab=all`
  could make Spark look for a component named `reports?tab=all` and warn
  that `name` was reserved. Spark now matches `reports` and still sends
  `?tab=all` to the server.

## spark-ssr 1.8.0 (2026-12-21)

- Added `<slot navigate></slot>` in layouts. Follow a link between pages
  that share the layout and the page changes in place. A player in the
  header keeps playing. Back and Forward work too.
- Spark updates the title, canonical link, description, robots, Open Graph
  and Twitter tags from the destination page. A preview image that belongs
  to one article no longer follows you back to the index.
- Plain `<slot></slot>` keeps its existing behavior.

## spark-html-bun 1.2.0 (2026-12-14)

- Added: `spark build` lists the component files a page is certain to need
  in `<head>` as preload links, so the browser downloads them together with
  the script. Before, each level of nested components cost one more round
  trip before the page could paint. On the benchmark app with responses
  delayed by 100 ms, first paint moved from 114 ms behind a hand-written page
  to 19 ms behind. Only an `import="…"` with a fixed path outside any
  `<template>` is listed. `preload: false` in `spark.config.js` turns it off.

## create-spark-html-app 1.2.1 (2026-12-14)

- Changed: the client template's module script is `async`, so the app starts
  when the script arrives instead of waiting for the stylesheet. With the
  preloads above this brings first paint level with a hand-written page on a
  real network.

## spark-html 1.10.3 (2026-12-14)

One fix, and a smaller runtime: 18,282 of the 18,432-byte budget (it was
18,427), which makes room for future fixes.

- Fixed: `<img src="{…}">` (or `poster="{…}"`) inside an `each` loop made the
  browser request the text `{…}` itself as a URL, once per page load, even
  for an empty list, and again when 64 or more rows were added at once. The
  request failed with a 404 and the image then showed normally, so it was
  only visible in the network log.
- Removed: an element with a `name` attribute and a `<script>` or `<style>`
  child placed directly in the page is no longer started as a component. This
  form was never documented. A component is a file used through `import="…"`,
  or a string registered with `component(name, source)`.
- Internal: the "dep set shrank" consistency check moved from the runtime into
  the test suite.

## spark-html-dev-tls 1.0.0 (2026-12-14)

First stable release. No code change from 0.1.0; the version now follows the
rest of the packages, and semver applies from here.

## spark-ssr 1.7.1 (2026-12-14)

- Fixed (regression in 1.7.0): on a page that reads the users table, a
  signed-out visitor passed `guard="session"`. A data source can no longer
  replace `session`, `flash`, `path`, a route parameter or a value from the
  page script.

## spark-ssr 1.7.0 (2026-12-14)

Security hardening. See [packages/spark-ssr/SECURITY.md](packages/spark-ssr/SECURITY.md).

- Fixed: page guards now cover every way to read a page's data
  (`/__spark/data`, `/__spark/page` and JSON from `api` mode), not only the
  HTML page.
- Fixed: a query-string value can no longer satisfy a guard.
- Fixed: sign-up can no longer set `is_admin` or `role`, and rows from the
  users table never include `password`.
- Changed: sessions expire (`auth.maxAge`, 30 days by default). Everyone signs
  in once more after upgrading.
- Changed: a write that carries a cookie is refused when its `Origin` is
  another site. Behind a proxy that rewrites `Host`, set `"trustProxy": true`.
- Changed: the project root serves only asset file types. Move other files
  you want public into `public/`.
- Added: `nosniff`, `X-Frame-Options` and `Referrer-Policy` headers on every
  response (`"headers"` in `spark.json` to change them); uploaded files a
  browser could run are served as downloads; login attempts are limited per
  address and per account; `"openapi": false` turns the OpenAPI document off.

## spark-html 1.10.2 (2026-12-14)

- Fixed: a bound `href`, `src`, `action` or `formaction` whose value is a
  `javascript:` URL renders empty.

## spark-html-image 1.0.1 (2026-12-14)

- Changed: requires `sharp` 0.35.5 or newer, which has the fixes for its
  published advisories.

## spark-html-manifest 1.0.1 (2026-12-14)

- Changed: requires `sharp` 0.35.5 or newer, which has the fixes for its
  published advisories.

## spark-html 1.10.1 (2026-12-14)

- Fixed: an import from another origin (`import="https://…"`) no longer holds
  back the rest of the page while it loads. A slow CDN used to leave the page
  blank.

## spark-html 1.10.0 (2026-12-13)

- Changed: a component's script sees the props it was given while it runs. It
  used to see the defaults first. `let total = items.length` is now computed
  from the first value passed; use `$:` to follow later changes.

## spark-ssr 1.6.0 (2026-12-13)

- Changed: a page without handlers runs its script on the server as the same
  code the browser would run. Static `import` works, `useStore()` is an empty
  object for the request, and `onMount` does not run.
- Fixed: a `let` at the start of a line inside a callback no longer discards
  the whole page script.

## spark-html-language-server 1.5.1 (2026-12-13)

- Changed: the hint for a `let` computed from a prop matches the 1.10.0 rule.

## spark-ssr 1.5.0 (2026-12-13)

- Added: the OpenAPI document describes each table (`components.schemas`), and
  `client.ts` exports the matching types.
- Fixed: `spark-ssr start --api` and `--html` are accepted.
- Fixed: an inline `rate="100/1m"` works without `rateLimit` in `spark.json`.

## spark-html 1.9.1 (2026-12-13)

- Fixed (regression in 1.9.0): a server-rendered component reads its `{…}`
  attributes as values again.
- Fixed (regression in 1.9.0): a child that renders before its parent has
  passed props no longer logs "x is not defined".

## spark-html 1.9.0 (2026-12-13)

No new syntax or API. 38 cases where the page did not match what was written
are fixed, props and slots follow one rule, and the development error overlay
loads on demand from `dist/overlay.js`. The release post is on the website
blog: "What you write is what renders".

## spark-ssr 1.4.1 (2026-12-13)

- Fixed: string props keep their type through hydration, top-level functions
  of a server-run page script reach the template, a page script that does not
  compile on the server answers 500 with the fix, and a hydrated page keeps
  `<form redirect= flash=>`.

## spark-prerender 1.0.1 (2026-12-13)

- Fixed: string props keep their type through hydration.

## spark-html-language-server 1.5.0 (2026-12-13)

- Added: checks for `each` on an element, `name=` on a placeholder, a `let`
  computed from a prop, and `@event` (which is not Spark syntax).

## spark-html-devtools 1.2.0 (2026-12-13)

- Added: flags `@event` attributes and points to `on<event>={…}`.

## spark-html-bun 1.1.1 (2026-12-13)

- Fixed: a production build copies packages installed from the registry.

## create-spark-html-app 1.2.0 (2026-07-14)

- Added: every template has a `secure` script for testing over HTTPS on a
  phone.

## prettier-plugin-spark 1.1.0 (2026-07-08)

Current release; see the commit history for detail.

## spark-html-test-utils 1.0.1 (2026-07-09)

- Added: TypeScript types.

## spark-html-font 1.0.0 (2026-07-08)

First stable release.

## spark-html-head 1.0.0 (2026-07-08)

First stable release.

## spark-html-motion 1.0.0 (2026-07-08)

First stable release.

## spark-html-offline 1.0.0 (2026-07-08)

First stable release.

## spark-html-persist 1.0.0 (2026-07-08)

First stable release.

## spark-html-query 1.0.0 (2026-07-08)

First stable release.

## spark-html-router 1.0.0 (2026-07-08)

First stable release.

## spark-html-sri 1.0.0 (2026-07-08)

First stable release.

## spark-html-theme 1.0.0 (2026-07-08)

First stable release.

## spark-html-websocket 1.0.0 (2026-07-08)

First stable release.

## Earlier releases

- spark-html: 1.8.2 (2026-07-15) fixed boolean attributes, an early fetch of
  `{expr}` in `src`, and a double resolve of imports in nested blocks. 1.1.0
  to 1.8.0 (2026-07-08 to 2026-07-11) were the speed releases; the results are
  in [benchmarks.md](benchmarks.md). 1.0.0 shipped on 2026-07-08.
- spark-ssr: 1.4.0 (2026-07-15) links `_layout.css` like page css. 1.3.1 to
  1.3.5 (2026-07-14 and 15) fixed live updates from raw writes and from jobs,
  scoping of the users table as a data source, upload orientation, and
  boolean attributes. 1.1.0 (2026-07-09) added `navigate()`.
