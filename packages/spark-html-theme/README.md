# spark-html-theme

Dark, light and system themes for
[spark-html](https://www.npmjs.com/package/spark-html) in one line. It creates
a `theme` store, sets a `data-theme` attribute on `<html>`, follows the OS
setting and remembers what the user picked.

```js
// main.js
import { theme } from 'spark-html-theme';
theme();                 // that's it
```

```html
<!-- components/theme-toggle.html -->
<button onclick="{theme.toggle}">{theme.resolved}</button>

<script>
  const theme = useStore('theme');   // { mode, resolved, toggle, set }
</script>
```

Then style with the attribute:

```css
:root        { --bg: #fff; --text: #111; }
[data-theme="dark"] { --bg: #000; --text: #fff; }
body { background: var(--bg); color: var(--text); }
```

## Install

```bash
bun add spark-html-theme
```

## The `theme` store

| Field        | Meaning |
|--------------|---------|
| `mode`       | The user's choice: `'system'` \| `'light'` \| `'dark'`. |
| `resolved`   | What actually applies right now: `'light'` \| `'dark'`. |
| `toggle()`   | Switch between light and dark. The page always changes, so this is the one to use for a single toggle button. Saved. |
| `cycle()`    | Advance through `modes` (tri-state, includes `'system'`). Adjacent modes can look identical. Persists. |
| `set(mode)`  | Jump to a specific mode and persist. |

`mode` and `resolved` are both reactive. Read them in any component with
`useStore('theme')`.

## Options

```js
theme({
  key: 'theme-mode',                 // localStorage key
  attribute: 'data-theme',           // attribute written on <html>
  modes: ['system', 'light', 'dark'],// toggle() cycle order
  name: 'theme',                     // store name
});
```

## No flash of the wrong theme

A `type="module"` script runs after the first paint, so the saved theme has to
be set on `<html>` before that. If you build with
[`spark-html-bun`](https://www.npmjs.com/package/spark-html-bun), add the
pipeline step and this is done for you, in `spark dev` and in every built
page:

```js
// spark.config.js
import prerender from 'spark-prerender/bun';
import theme from 'spark-html-theme/bun';

export default {
  pipeline: [prerender(), theme()], // after prerender, so route pages get it too
};
```

Pass the same `key` / `attribute` you give `theme()` if you customized them:
`theme({ key: 'my-theme', attribute: 'data-mode' })`.

Without the pipeline, add the script yourself. `themeInitScript()` returns the
string to put in a `<script>` at the top of `<head>`:

```html
<script>
  document.documentElement.dataset.theme =
    (localStorage.getItem('theme-mode') === 'dark' ||
     ((localStorage.getItem('theme-mode') || 'system') === 'system' &&
      matchMedia('(prefers-color-scheme: dark)').matches)) ? 'dark' : 'light';
</script>
```

## Servers & pipelines: `spark-html-theme/init`

`themeInitScript()` is also exported from `spark-html-theme/init`, a module
with no DOM code that servers and build tools can import without loading the
client runtime. spark-ssr adds it to every page's head when your app depends
on spark-html-theme, and `spark-html-theme/bun` adds it at build time for
prerendered sites.

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).
