# spark-html-router

Client-side routing for [spark-html](https://www.npmjs.com/package/spark-html), written in markup. Put your routes in `<template route>` blocks and call `router()` once.

```html
<nav>
  <a href="/">Home</a>
  <a href="/about">About</a>
  <a href="/projects">Projects</a>
</nav>

<template route="/">         <div import="components/home"></div>      </template>
<template route="/about">    <div import="components/about"></div>     </template>
<template route="/projects"> <div import="components/projects"></div>  </template>
<template route="*">         <div import="components/not-found"></div> </template>

<script type="module">
  import { router } from 'spark-html-router';
  router();          // that's it
</script>
```

`router()` mounts the page once, layout and current route together, so every
component's `onMount` runs exactly once. It shows the `<template route>` that
matches the URL, handles clicks on same-origin links without a full reload,
and follows the Back and Forward buttons. The spark-html runtime ignores route
templates, so routing stays out of the core.

## Active links

After each navigation the router sets `aria-current="page"` on links whose
`href` matches the current route and removes it from the others. You can
style the active link with plain CSS:

```html
<!-- components/site-nav.html -->
<nav>
  <a href="/">Home</a>
  <a href="/about">About</a>
  <a href="/projects">Projects</a>
</nav>

<style>
  nav a[aria-current="page"] { color: #fff; font-weight: 700; }
</style>
```

## Reactive active route

If you need the current route for something else, like the page title,
analytics or a breadcrumb, read the built-in `route` store with
`useStore('route')`:

```html
<script>
  const route = useStore('route');
  $: document.title = route.path === '/' ? 'Home' : 'My Site';
</script>
```

## Focus and scroll

When the user navigates to a new page, the router moves keyboard and
screen-reader focus into the new view, so they don't stay at the top of the
old page. It also scrolls to the `#hash` target if there is one, or to the
top. Back and Forward are left to the browser, which restores the scroll
position, and focus isn't moved.

By default the view's root element gets focus. To pick a better element, such
as the page heading, mark it:

```html
<template route="/about">
  <h1 data-router-focus tabindex="-1">About</h1>
  …
</template>
```

(`[autofocus]` works too.) If the element needs it, the router adds
`tabindex="-1"` and removes it again on blur, so the tab order isn't changed.

## Install

```bash
bun add spark-html-router
```

## API

```js
import { router, navigate } from 'spark-html-router';

await router({ base: '/spark' });   // base = path prefix (e.g. GitHub Pages)
navigate('/about');                 // navigate programmatically
```

| Option | Meaning |
|--------|---------|
| `base` | The path the app is served under (e.g. `/spark`). Removed before matching and added back when navigating. |
| `root` | Mount root (default `document.body`). |

## Routes

- Exact: `route="/about"` matches `/about`. Trailing slashes and the base
  path are ignored.
- Dynamic: `route="/blog/:id"` matches `/blog/42`, and the captured params
  are on the `route` store. Exact routes take priority over dynamic ones.
- Catch-all: `route="*"` renders for any path nothing else matched (a 404
  page).
- Default 404: if you don't declare `route="*"`, the router shows a basic
  not-found page (a heading and a link home), so an unknown URL is never
  blank. Declare your own `route="*"` to replace it. With `spark-prerender`, a
  `404.html` is also generated at build time, unless you provide your own
  (for example in `public/`).

```html
<template route="/blog/:id"><div import="components/post"></div></template>

<!-- components/post.html -->
<h1>Post #{post}</h1>
<script>
  const route = useStore('route');
  $: post = route.params.id;      // "42" on /blog/42
</script>
```

Use it in an `await` block and the block runs again when the user navigates
(spark-html 1.9+): `<template await="loadPost(post)" then="p">…</template>`.

Routes are matched in this order: exact, dynamic, catch-all. Going between two
URLs of the same dynamic route (`/blog/1` to `/blog/2`) re-mounts the route
with the new params.

## Query string: `route.query`

The URL's search params are a reactive object on the `route` store, so you
don't have to parse `location.search` or listen for `popstate`:

```html
<script>
  const route = useStore('route');
  let page = 1;
  $: page = Number(route.query.page || 1);      // ?page=2 → 2

  function next() {
    route.query.page = String(page + 1);        // updates the URL bar + re-renders
  }
</script>
```

- `route.query` holds the search params as strings, like
  `{ page: "2", q: "hi" }`.
- Setting `route.query.page = "3"` changes the URL with `replaceState`. The
  page doesn't navigate and no history entry is added, but the URL can be
  shared.
- Setting a param to `null`, `undefined` or `''` removes it from the URL.
- `navigate('/projects?page=2')` works. Navigating to a URL without a query
  string empties `route.query`, because the URL is what counts.

## Nested routes & layouts

Nest `<template route>` blocks to get a layout that stays on screen while its
children change. A parent route renders whenever the URL is under it, and the
matching child renders where you put the nested templates:

```html
<template route="/dash">
  <div import="components/dash-layout"></div>   <!-- sidebar, header… -->
  <main>
    <template route="/dash">          <div import="components/dash-home"></div>     </template>
    <template route="/dash/settings"> <div import="components/dash-settings"></div> </template>
  </main>
</template>
```

The parent layout stays mounted while you move between its children, so its
state (open menus, scroll position, form input) is kept. Only the part that
changed is rebuilt. At each level the order is exact, dynamic, longest layout
prefix, then catch-all.

## SEO / prerender

Use it with [`spark-prerender`](https://www.npmjs.com/package/spark-prerender).
It finds your `<template route>` routes at build time and writes one rendered
HTML file per route (`about.html`, `projects.html`, …) plus the rewrite rules
for your host. Search engines get real content for each URL, and the client
takes over the prerendered page without a flash.

## Notes

- Supported: exact routes, dynamic `:param` segments, nested routes and
  layouts, and a catch-all. Dynamic routes render in the browser, because
  their params aren't known at build time and `spark-prerender` skips them.
  Fixed top-level routes are prerendered (their nested children render in the
  browser). Wildcards like `/docs/*` aren't supported yet.

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).
