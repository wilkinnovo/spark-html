# spark-html-manifest

PWA setup for [spark-html](https://www.npmjs.com/package/spark-html) sites
from one config. It's a `spark-html-bun` build step that writes
`manifest.webmanifest`, makes your icons from one source image, adds the
`<head>` tags and can add a small offline service worker. You don't have to
export icons by hand or copy boilerplate.

```js
// spark.config.js
import prerender from 'spark-prerender/bun';
import manifest from 'spark-html-manifest/bun';

export default {
  pipeline: [
    prerender(),
    manifest({
      name: 'My Spark App',
      shortName: 'Spark',
      themeColor: '#ffd24a',
      icon: 'public/icon.png', // one image → 192 + 512 png, resized with sharp
      offline: true,           // minimal offline app shell + auto registration
    }),
  ],
};
```

With that in place, `bun run build` produces:

- `manifest.webmanifest` with the name, colors, display mode and icons
- `icons/spark-192.png` and `icons/spark-512.png`, resized from your source
- `<link rel="manifest">`, `<meta name="theme-color">` and the
  apple-touch-icon in every built page (added after `spark-prerender` writes
  the pages)
- with `offline: true`, `spark-manifest-sw.js` and the script that registers it

In dev, the manifest and worker are served from the config, so Lighthouse and
the devtools "installable" check pass locally too.

## Install

```bash
bun add spark-html-manifest
```

## Config

```js
manifest({
  name: 'My Spark App',        // required
  shortName: 'Spark',          // home-screen label (default: name)
  description: '…',
  themeColor: '#ffd24a',       // default '#ffffff'
  backgroundColor: '#000000',  // default: themeColor
  display: 'standalone',       // 'standalone' | 'browser' | 'minimal-ui' | 'fullscreen'
  startUrl: '.',
  icon: 'public/icon.png',     // source image (≥512px recommended)
  sizes: [192, 512],           // generated sizes
  icons: [{ src: '…' }],       // OR: explicit icons — skips generation
  filename: 'manifest.webmanifest',
  offline: { shell: ['./'], version: '1' }, // or just `true`
  extra: { shortcuts: [] },    // merged verbatim into the manifest
});
```

## The offline worker

`offline: true` adds a small service worker:

- the app shell (the `shell` URLs) is cached when it installs;
- the build's hashed `/assets/…` files are served from the cache first, since
  they never change;
- everything else on your origin goes to the network first and falls back to
  the cache, so the app opens offline but is never out of date online;
- going to any route while offline shows the shell.

If you want components imported from a CDN to work offline, use
[spark-html-offline](https://www.npmjs.com/package/spark-html-offline). A page
can only have one worker per scope, so pick the one you need: this one covers
your own origin, spark-html-offline covers CDNs.

## Programmatic API

Everything the plugin does is also available as plain functions:

| Export | Meaning |
|--------|---------|
| `manifestJson(config)` | The manifest object. |
| `manifestHtml(config, { href, sw })` | The `<head>` block as a string. |
| `swSource(options?)` | The app-shell worker source. |
| `iconPath(config, size)` | Generated icon file name. |
| `ICON_SIZES` | Default sizes (`[192, 512]`). |

`sharp` is loaded only when needed. If it can't load on your build machine,
icons are skipped with a warning and the rest still works.

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).

## License

MIT
