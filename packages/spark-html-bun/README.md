# spark-html-bun

The dev server, bundler and preview server for
[spark-html](https://www.npmjs.com/package/spark-html) apps. It runs on
[Bun](https://bun.sh) and has no dependencies. The commands are `spark dev`,
`spark build` and `spark preview`. (It replaced the old Vite setup.)

```jsonc
// package.json
{
  "scripts": {
    "dev":     "spark dev",
    "build":   "spark build",
    "preview": "spark preview"
  }
}
```

```bash
bun add -d spark-html-bun
bun dev
```

## What each command does

- `spark dev` serves your project root and `public/` with `Bun.serve`.
  Component files (`components/*.html`) are served as they are, with
  `no-cache`. Bare imports resolve through an import map built from your
  `package.json`, so the browser runs your modules directly and nothing is
  bundled in dev. Hot reload works per component over a WebSocket
  (`/__spark_hmr`) and `fs.watch`: when you edit a component, only its
  instances re-mount with the new markup and CSS, and other components keep
  their state. (Components inside slots or loops reload the page instead, and
  components that aren't on the current page are fetched fresh next time.)
  Editing a `.css` file swaps its `<link>` without a reload. Editing page HTML
  or a JS module reloads the page. Editors that save through a temp file and
  rename trigger only one update.
- `spark build` empties `dist/`, copies `public/` as is (components ship the
  way you wrote them), bundles the scripts and styles of the HTML entry with
  `Bun.build` (hashed, under `assets/`, respecting `base`), then runs the
  pipeline steps in order. It also lists the component files the page is
  certain to need in `<head>` as `<link rel="preload" as="fetch" crossorigin>`,
  so the browser downloads them together with the script instead of one
  round trip per level of nesting. Only an `import="…"` with a fixed path
  outside any `<template>` is listed, followed through nested components, up
  to 16 files. `preload: false` turns it off.
- `spark preview` serves `dist/` with the same rewrites your host would use:
  the exact file, then `path + '.html'` (the `_redirects` rule
  `spark-prerender` writes), then `404.html`.

CLI flags: `--port N`, `--base /repo/`, `--out-dir dir`, `--strict-port`.

## Configuration

Every setting has a default, so `spark.config.js` is optional:

```js
// spark.config.js
import prerender from 'spark-prerender/bun';
import image from 'spark-html-image/bun';

export default {
  base: '/',                 // deploy prefix (GitHub Pages: '/repo/')
  entry: 'index.html',
  outDir: 'dist',
  publicDir: 'public',
  componentsDir: 'components',
  preload: true,             // component preload links in <head>
  pipeline: [prerender({ site: 'https://example.com' }), image()],
};
```

The pipeline is a list of build steps that run in order. Each add-on package
provides its step at `pkg/bun`:

| Step | Package |
|------|---------|
| `prerender()` | `spark-prerender/bun`: prerendered pages, sitemap, robots.txt, redirects |
| `image()` | `spark-html-image/bun`: webp/avif and responsive `srcset` |
| `font()` | `spark-html-font/bun`: font preloads and fallbacks |
| `manifest()` | `spark-html-manifest/bun`: PWA manifest, icons and worker |
| `offline()` | `spark-html-offline/bun`: offline service worker |
| `sri()` | `spark-html-sri/bun`: integrity hashes (put it last) |

Order matters. Put `prerender()` first, since it writes one HTML file per
route, then the steps that change those pages, and `sri()` last so it hashes
the final files.

## `import.meta.env`

`BASE_URL`, `DEV`, `PROD` and `MODE` work as in Vite. In dev they're filled
in when the file is served, and in the build through `Bun.build`'s `define`.
No config needed.

## Programmatic API

```js
import { dev, build, preview, loadConfig } from 'spark-html-bun';

const server = await dev({ port: 3000 });   // returns the Bun server
await build({ base: '/repo/' });            // returns { outDir }
```

## Requirements

Bun 1.2 or newer. Spark doesn't require this package, and any static file
server works, but this one gives you per-component hot reload, dev without
bundling and the build pipeline in one tool.

## License

MIT
