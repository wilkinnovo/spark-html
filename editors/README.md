# Editor support for Spark

Syntax highlighting for `spark-html` components, plus language-server
features in VS Code.

| Editor | Folder | `{…}` highlighting | LSP (diagnostics, go-to-def, completion, hover) | Format on save | Notes |
|--------|--------|--------------------|------------------------------------------------|----------------|-------|
| VS Code | [`vscode/`](vscode) | yes (TextMate injection) | yes (`spark-html-language-server`) | no | Adds to the built-in HTML support and starts the language server in Spark projects. Package it with `vsce`. |
| Zed | [`zed/`](zed) | yes (tree-sitter-svelte) | no | yes (`prettier-plugin-spark`) | Uses the Svelte grammar, since Spark syntax is close to a subset of it. Install it as a dev extension. Formatting uses Spark's Prettier plugin, which formats `<script>` and `<style>` and leaves the markup alone; you turn it on once, see its README. |

Both keep components as plain `.html` files, with no new file extension.
Each folder's README explains how to install it.
