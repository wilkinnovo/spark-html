# Spark for Zed

Support for [spark-html](https://github.com/wilkinnovo/spark-html) components
in [Zed](https://zed.dev). It highlights:

- `{interpolations}` as JavaScript: `{count * 2}`, `{ok ? a : b}`.
- `<script>` as JavaScript and `<style>` as CSS.
- HTML tags, attributes and comments.

It uses the tree-sitter-svelte grammar. Spark components are close to a
subset of Svelte (HTML, `{expr}`, `<script>` and `<style>`), so
interpolations are parsed properly and highlighted correctly. Spark uses
`<template if/each/await>` instead of Svelte's `{#if}` blocks, so none of the
Svelte-only block syntax comes up.

Since highlighting comes from the grammar, all of Spark's syntax works
without extra setup. It's all HTML attributes plus JavaScript:

- Directives: `:attr` (`:disabled`, `:class`, `:style`), `bind:value`,
  `bind:checked`, `bind:group`, `bind:form`, `on*` handlers, `import`, and
  `each`, `if`, `await`, `then`, `catch`, `key` and `slot` on `<template>`.
- In `<script>` and every `{interpolation}`, the runtime and store functions
  (`useStore`, `store`, `derived`, `onMount`, and `query` from
  `spark-html-query`) are highlighted as normal JavaScript.

New features in the runtime or packages don't need an extension update.

## Install (dev extension)

1. In Zed, open the command palette and run `zed: install dev extension`.
2. Select this `editors/zed` folder.

Zed fetches the grammar pinned in `extension.toml` and loads the queries in
`languages/spark/`.

## Format on save

Spark mixes HTML-style quoted attributes (`:value="x"`, `onclick="{fn}"`)
with `{interpolations}` like Svelte's. None of Prettier's built-in parsers
handle both. The `html` parser turns `onclick="{fn}"` into broken multi-line
JS and wraps long strings inside `{…}`, and the `svelte` parser rejects
`:attr="…"`. Either one can break a component without telling you.

So Spark has its own Prettier plugin,
[`prettier-plugin-spark`](https://www.npmjs.com/package/prettier-plugin-spark).
It formats the `<script>` (as JS) and `<style>` (as CSS) and leaves the
markup exactly as you wrote it, so your `{…}` and `onclick="{…}"` are never
changed.

The extension already sets `prettier_parser_name = "spark"`. Turn on Prettier
and the plugin once in your Zed `settings.json`:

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

Zed includes Prettier and installs the listed plugin itself, and it formats
on save by default, so saving a Spark component formats its script and style
and leaves the markup alone. (To use a different formatter, point
`"formatter"` at an external command in the same block.)

## Publish (Zed extension registry)

There's no `zed publish` command. You open a PR on the registry:

1. Fork `zed-industries/extensions`.
2. Add this repo as a git submodule under `extensions/` and an entry in
   `extensions.toml` that points at the `editors/zed` folder and this version.
3. Open a PR. Zed's CI builds it and adds it to the list.

`path_suffixes = ["html"]` makes Zed treat every `.html` file as Spark while
the extension is on. Limit it to your components folder if you prefer.
