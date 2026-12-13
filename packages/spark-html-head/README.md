# spark-html-head

Sets the document `<title>` and `<meta>` tags per route for
[spark-html](https://www.npmjs.com/package/spark-html). It works with
[`spark-html-router`](https://www.npmjs.com/package/spark-html-router) or any
router that uses `pushState`: it listens to the History API and `popstate`, so
the head updates on every navigation without extra wiring.

```js
import { head } from 'spark-html-head';

head({
  title: { '/': 'Home', '/about': 'About', '*': 'Not found' },
  titleTemplate: (t) => `${t} · My Site`,
  meta: { description: (path) => `The ${path} page` },
});
```

## Install

```bash
bun add spark-html-head
```

## Options

| Option | Type | Meaning |
|--------|------|---------|
| `title` | `string` \| `(path) => string` \| `{ [path]: string }` | The document title. A map may include an `'*'` fallback. |
| `titleTemplate` | `(title) => string` | Wrap the resolved title, e.g. `` t => `${t} · Site` ``. |
| `meta` | `{ [key]: string \| (path) => string }` | `<meta>` to keep updated. Key `"description"` → `<meta name>`; a key with a colon (`"og:title"`) → `<meta property>`. |
| `base` | `string` | Path prefix stripped before matching (e.g. `"/spark"`). |

`head()` returns a `stop()` function. It doesn't depend on Spark's router and
works with any router that uses `history.pushState`.

## Metadata from a component: the `head` store

On pages built from data (a CMS, a database), the component that has the data
can set the page's metadata itself, instead of you keeping a big
`path → title` map in main.js:

```html
<script>
  const route = useStore('route');
  const head = useStore('head');
  let project;
  $: project = projects.all.find((p) => p.slug === route.params.slug);
  $: head.title = project ? `${project.name} · Novo` : 'Novo — 404';
  $: head.description = project?.description;
</script>
```

- `head.title` replaces the configured title as is. `titleTemplate` isn't
  applied, so the component writes the full string.
- Any other key adds or overrides a `<meta>` tag (`description`, `og:title`,
  …), with the same name/property rules as the config.
- Overrides are cleared on every path change, so the next route uses your
  `head()` config until its component sets its own values.

> For SEO at build time, declare `pageTitle` and `pageDescription` as component
> state so [`spark-prerender`](https://www.npmjs.com/package/spark-prerender)
> writes them into each route. `head()` takes care of updates when the user
> navigates in the browser.

## Server-side: `spark-html-head/ssr`

The same idea for SSR servers and build tools, with no DOM and no
dependencies. spark-ssr uses it so a page can define its own `<head>`:

```js
import { liftHead, renderHead } from 'spark-html-head/ssr';

const { head, scripts, body } = liftHead(pageHtml);
const tags = renderHead(head, (expr) => evaluate(expr, scope));
```

- `liftHead` takes the top-level `<title>`, `<meta>` and `<link>` tags (and
  client `<script src>` and inline `<script type="module">` tags) out of a
  page's markup. HTML comments are skipped, so text that mentions those tags
  is left alone.
- `renderHead` fills in `{expr}` placeholders using your resolver. Values are
  converted to strings and HTML-escaped.

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).
