# spark-html-sri

Subresource Integrity for [spark-html](https://www.npmjs.com/package/spark-html).
It hashes every file your build produces and checks components imported by
URL before they run. It works like `<script integrity>`, but for the whole
app. No dependencies, and it adds nothing to the spark-html runtime.

```js
// src/main.js — before mount()/router()
import { sri } from 'spark-html-sri';
sri();
```

```js
// spark.config.js — sri() runs last, after prerender()
import prerender from 'spark-prerender/bun';
import sriPlugin from 'spark-html-sri/bun';

export default { pipeline: [prerender(), sriPlugin()] };
```

## Install

```bash
bun add spark-html-sri
```

## What it does

Local files need no config. At build time it hashes every JS and CSS file and
every component file (SHA-384 by default), adds `integrity` and
`crossorigin="anonymous"` to the `<script>` and `<link>` tags (the browser
checks those itself), and writes a path-to-hash list into each page. At
runtime, `sri()` checks every component it fetches against that list before
spark-html runs it. If a file was changed, say by a compromised host or a bad
cache, it's refused with a console error.

Remote imports (`<div import="https://…">`) use an allow list and trust on
first use. Only origins on the list can be imported:

```js
sri({
  allow: ['cdn.jsdelivr.net', 'unpkg.com', 'esm.sh', 'raw.githubusercontent.com'], // the default
});
```

For those origins, the first fetch stores the file's hash in `localStorage`
and every later load has to match it. If a CDN is compromised after your first
visit, the changed file doesn't match and is blocked before it runs. Import
URLs with a pinned version (`…@1.2.3/card.html`) so real updates get new URLs.
If you import a URL that can change and it changes on purpose, call
`resetTofu()` or change the URL.

Your API calls aren't affected. It only checks same-origin paths that are in
the build's hash list and `.html` components from other origins. Every other
`fetch` goes through untouched.

## Dev vs production

With `enforce: 'auto'` (the default), problems on localhost only produce a
console warning and nothing is blocked, so the dev server and hot reload work
normally. Everywhere else it blocks. Set `enforce: true` or `false` to choose
yourself.

## Options

```js
sri({
  manifest: { '/components/nav.html': 'sha384-…' }, // default: baked in by the build step
  allow: ['esm.sh'],          // remote hosts (subdomains included)
  enforce: 'auto',            // true | false | 'auto' (auto = enforce unless localhost)
  onViolation: (msg, url) => report(msg, url),
});
```

```js
sriPlugin({ algorithm: 'sha384' }); // 'sha256' | 'sha384' | 'sha512'
```

## API

| Export | Meaning |
|--------|---------|
| `sri(options?)` | Install the fetch guard. Returns a restore function. |
| `integrity(data, algo?)` | Compute an SRI string such as `"sha384-…"`. |
| `verify(data, integrityString)` | Check data against an SRI string (space-separated list allowed). |
| `resetTofu()` | Forget every remembered remote-component hash. |
| `DEFAULT_ALLOW` | The default remote allow list. |
| `spark-html-sri/bun` | The build step: hashes files, adds the attributes, writes the hash list. |

## Why isn't this in the runtime?

The spark-html runtime has a fixed size budget for 1.x. Checking lives in this
package instead, as an optional wrapper around `fetch`. Projects that don't
use it don't download it.

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).

## License

MIT
