# spark-html-font

Font loading for [spark-html](https://www.npmjs.com/package/spark-html) sites.
You list your fonts once and get the `@font-face` rules with `font-display`,
preload links, and a fallback font sized to match, so the page doesn't shift
when the real font arrives. No dependencies.

```js
// spark.config.js — bake into every built page
import prerender from 'spark-prerender/bun';
import font from 'spark-html-font/bun';

export default {
  pipeline: [prerender(), font({
    fonts: [
      { family: 'Inter', src: '/fonts/inter-var.woff2', weight: '100 900' },
      { family: 'Fira Code', google: true, weights: [400, 700] },
    ],
  })],
};
```

```css
body { font-family: var(--font-inter); }
code { font-family: var(--font-fira-code); }
```

This is added before `</head>` on every built page:

- a `<link rel="preload" as="font">` for each self-hosted file, so the
  download starts with the HTML;
- an inline `<style>` with the `@font-face` rules (`font-display: swap` by
  default) and an `"Inter Fallback"` face. The fallback is `local("Arial")`
  with `size-adjust`, `ascent-override` and `descent-override`, so text takes
  up the same space before and after the swap;
- for Google fonts, `preconnect` to both Google hosts and the `css2`
  stylesheet link (nothing is downloaded at build time);
- a `--font-<slug>` CSS variable for each family with the full stack
  (`"Inter", "Inter Fallback", system-ui, sans-serif`).

Approximate fallback metrics are built in for common families (Inter, Roboto,
Open Sans, Lato, Montserrat, Poppins, Nunito, Source Sans Pro). For other
fonts, pass `metrics: { sizeAdjust, ascent, descent, lineGap }`, or
`adjust: false` to skip the fallback face.

## Runtime form

Not using a build step? Add the same tags from main.js:

```js
import { fonts } from 'spark-html-font';
fonts({ fonts: [{ family: 'Inter', src: '/fonts/inter-var.woff2' }] });
```

Calling it twice is safe. It returns a `stop()` that removes the tags.

## Install

```bash
bun add -d spark-html-font
```

## Options

| Option (per font) | Meaning |
|--------|---------|
| `family` | The font-family name. |
| `src` | Self-hosted file(s); format sniffed from the extension. |
| `google: true` | Hosted by Google. Adds preconnect and the css2 stylesheet instead. |
| `weight` / `weights` | `400`, `"100 900"` (variable), or `[400, 700]` for Google. |
| `display` | `font-display` strategy, default `swap`. |
| `metrics` / `adjust` / `adjustFrom` | Fallback-face tuning (see above). |
| `preload` | Per-font preload toggle; also a top-level `preload` for all. |

Top level: `fallback` lists the generic families added to the end of every
stack (default `['system-ui', 'sans-serif']`).

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).
