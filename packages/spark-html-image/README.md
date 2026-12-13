# spark-html-image

Image optimization at build time for
[spark-html](https://www.npmjs.com/package/spark-html) sites. It's a
`spark-html-bun` pipeline step that converts the images in your `<img>` tags
to webp or avif and adds a responsive `srcset`. It needs no config.

```js
// spark.config.js
import prerender from 'spark-prerender/bun';
import image from 'spark-html-image/bun';

export default {
  pipeline: [prerender(), image()],
};
```

After the build, every local `.png` or `.jpg` used by an `<img>` in the
output, in pages and in component `.html` files, is:

- converted to webp at several widths (never upscaled past the original),
- rewritten with `srcset` + `sizes` (the original file stays as the `src`
  fallback),
- given `width`/`height` (no layout shift) and `loading="lazy"` +
  `decoding="async"` when absent.

```html
<img src="/img/hero.png" alt="hero">
<!-- becomes -->
<img src="/img/hero.png" alt="hero"
     srcset="/img/hero-640.webp 640w, /img/hero-960.webp 960w, /img/hero.webp 1600w"
     sizes="100vw" width="1600" height="900" loading="lazy" decoding="async">
```

External URLs, SVGs, and any `<img>` that already has a `srcset` or sits
inside a `<picture>` are left alone.

## Install

```bash
bun add -d spark-html-image
```

## Options

| Option | Default | Meaning |
|--------|---------|---------|
| `widths` | `[640, 960, 1280, 1920]` | srcset widths, capped at each image's intrinsic width. |
| `formats` | `['webp']` | `'webp'` and/or `'avif'`; order = `<source>` order in picture mode. |
| `quality` | `80` | Encoder quality. |
| `sizes` | `'100vw'` | Written alongside `srcset` when the img has no `sizes`. |
| `picture` | `false` | Wrap in `<picture>` with one `<source>` per format (use with avif). |
| `lazy` | `true` | Add `loading="lazy"` + `decoding="async"` when absent. |

```js
image({ formats: ['avif', 'webp'], picture: true, quality: 75 })
```

It runs in `closeBundle` (order `post`), after
[`spark-prerender`](https://www.npmjs.com/package/spark-prerender) has written
the HTML for each route, so prerendered pages are optimized too. Conversion
uses [sharp](https://sharp.pixelplumbing.com/).

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).
