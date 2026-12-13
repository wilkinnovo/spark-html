# prettier-plugin-spark

[Prettier](https://prettier.io) plugin for
[spark-html](https://github.com/wilkinnovo/spark-html) single-file components.

## Why a separate plugin

Spark components mix HTML-style quoted attributes (`:value="x"`,
`onclick="{fn}"`) with `{interpolations}` like Svelte's. None of Prettier's
built-in parsers handle both:

- The `html` parser treats `onclick="{fn}"` as a JS event attribute and turns
  it into broken multi-line JS. It also wraps long strings inside `{…}`,
  which changes their value.
- The `svelte` parser rejects Spark's quoted `:attr="…"` and `bind:x="…"`.

Either one can break a component without telling you.

## What it does

It only formats the parts that are safe to format:

- `<script>` is formatted as JavaScript (Prettier's `babel` parser).
- `<style>` is formatted as CSS (Prettier's `css` parser).
- `<spark-ssr>` blocks get one binding per line with the `=` signs lined up.
  SQL longer than the print width is split before its main clauses (`FROM`,
  `WHERE`, `ORDER BY`, …) with the rest indented. Keywords inside
  `'strings'` are ignored, and a statement with a `--` comment keeps its line
  breaks. `METHOD /path → …` lines and URL, glob and module sources are
  handled too, and any line it doesn't recognize is left exactly as it was.
  (spark-ssr doesn't care about the layout. This is only for people reading
  the file.)
- Everything else, your markup, is left exactly as you wrote it.

So `{interpolations}`, `onclick="{handlers}"`, `:bindings` and
`<template if/each>` are never touched. Running it twice gives the same
result, and if a `<script>` or `<style>` can't be parsed it's left alone
instead of failing the whole file.

## Install

```sh
bun add -d prettier prettier-plugin-spark
```

## Use

Spark components use the `.html` extension, so tell Prettier to use the
plugin's `spark` parser for them. In `.prettierrc`:

```json
{
  "plugins": ["prettier-plugin-spark"],
  "overrides": [
    { "files": "*.html", "options": { "parser": "spark" } }
  ]
}
```

```sh
bunx prettier --write "src/**/*.html"
```

(If you also have `.html` files that aren't Spark components, limit the
override to your components folder, e.g. `"files": "components/**/*.html"`.)

### Zed

The [Spark Zed extension](https://github.com/wilkinnovo/spark-html/tree/main/editors/zed)
already sets `prettier_parser_name = "spark"`. Turn on Prettier and this
plugin for the `Spark` language once in your Zed `settings.json`:

```json
{
  "languages": {
    "Spark": {
      "prettier": {
        "allowed": true,
        "plugins": ["prettier-plugin-spark"]
      }
    }
  }
}
```

Zed formats on save by default, so saving a component formats its script and
style and leaves the markup alone.

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).

## License

MIT © Wilkin Novo
