# Spark for VS Code

Syntax highlighting and language-server features for
[spark-html](https://github.com/wilkinnovo/spark-html) components.

## Highlighting

An injection grammar on top of VS Code's built-in HTML support. Components
keep their normal HTML, CSS and JS highlighting, and in addition:

- `{interpolations}` are highlighted as JavaScript: `{count * 2}`,
  `{ok ? a : b}`.
- Escaped braces (`\{`) stay plain text.
- `$:` statements in `<script>`, `bind:`, `:attr`, `on*` and `import`
  attributes get the usual JS and attribute colors.

## Language server (since 0.2.0)

The extension starts
[`spark-html-language-server`](https://www.npmjs.com/package/spark-html-language-server),
which gives you:

- Diagnostics: undefined `{bindings}`, unused JS imports, script syntax
  errors, `<div import>` targets that don't exist, `each` without `key=`.
- Go to definition: from `<div import="components/card">` to `card.html`, and
  from any `{symbol}` to where it's declared.
- Autocomplete: props on import placeholders (from the target's
  `export let`), every template directive (`each`, `if`, `await`,
  `bind:value`, `:hidden`, `transition:fade`, `route`, …) and script names
  inside `{…}`.
- Hover docs for every directive and declaration.

Install the server from npm, either in your project (preferred, the extension
finds it in `node_modules`) or globally:

```bash
bun add -d spark-html-language-server   # in your project
# or
bun add -g spark-html-language-server
```

By default it only starts in projects that depend on `spark-html`, so plain
HTML projects aren't affected. The `spark.lsp.enable` setting (`auto`, `on`,
`off`) changes that.

## Install (from source)

VS Code can't load an extension straight from a folder, so package it once
with `vsce`:

```bash
cd editors/vscode
bun install                       # pulls vscode-languageclient
bunx @vscode/vsce package          # produces spark-html-0.2.0.vsix
code --install-extension spark-html-0.2.0.vsix
```

## Notes

- The injection is scoped to `L:text.html -comment -(meta.embedded | source)`,
  so it never touches CSS `{}` blocks or the inside of `<script>` and
  `<style>`.
- VS Code's HTML grammar already highlights `<script>` and `<style>`. This
  extension only adds the `{…}` parts.
