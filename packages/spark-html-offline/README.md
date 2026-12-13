# spark-html-offline

Makes components imported by URL work offline, for
[spark-html](https://www.npmjs.com/package/spark-html). A small service worker
caches each `<div import="https://…">` component the first time it's fetched
and serves it from the cache when the CDN is down or the user is offline. No
dependencies.

The usual worry with importing from a CDN is that the component disappears
when the CDN does. With the worker installed, a URL-imported component loads
from the cache on every visit after the first and is refreshed in the
background, so users are at most one visit out of date.

```js
// src/main.js — zero config
import { offline } from 'spark-html-offline';
offline();
```

```js
// spark.config.js — writes /spark-sw.js in build, serves it in dev
import offlineSw from 'spark-html-offline/bun';

export default { pipeline: [offlineSw()] };
```

```html
<!-- this now works on a plane -->
<div import="https://esm.sh/some-pkg/card.html"></div>
```

It works with any CDN: esm.sh, unpkg, jsdelivr, raw.githubusercontent or your own.

## Install

```bash
bun add spark-html-offline
```

## How it works

The worker only handles GET requests to other origins (that's where CDN
imports come from). It serves from the cache first and refreshes in the
background:

1. First visit: fetched from the network and cached.
2. Later visits: served from the cache right away, and refreshed in the
   background for next time.
3. No network: the cached copy is served. A URL it has never seen returns
   `504`.

Requests to your own origin are left alone by default, so the dev server, hot
reload and your own files behave as before.

## Options

```js
// spark.config.js
offlineSw({
  file: 'spark-sw.js',        // written worker file name
  include: ['/components/'],  // ALSO cache these same-origin paths
  exclude: ['/api/'],         // never touch these (substring match)
  cacheName: 'spark-offline-v1',
});
```

```js
// main.js
offline({
  sw: 'spark-sw.js',  // worker URL, relative to the page base
  scope: '/',         // registration scope
});
```

Where service workers aren't available (prerender builds, old browsers,
non-HTTPS origins), `offline()` does nothing and your app runs without the
cache.

## No build step?

You can skip the build step. Generate the worker once and put it next to
`index.html`:

```js
// node make-sw.mjs > spark-sw.js
import { swSource } from 'spark-html-offline';
console.log(swSource({ include: ['/components/'] }));
```

Then call `offline()` from any `<script type="module">`.

## API

| Export | Meaning |
|--------|---------|
| `offline(options?)` | Register the worker. Returns the registration, or `null` where unsupported. |
| `swSource(options?)` | The full worker source as a string. |
| `shouldHandle(url, origin, config?)` | The rule the worker uses to decide what to cache (exported for tests and tools). |
| `CACHE_NAME` | Default cache bucket name (`'spark-offline-v1'`). |
| `spark-html-offline/bun` | The build step. Writes the worker at build time and serves it in dev. |

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).

## License

MIT
