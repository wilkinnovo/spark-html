# Server-rendered data and SSE

[The board](../assets/live-board/pages/index.html) uses a small table-backed
example. Use `<spark-ssr table="notes" live />` (or the app's existing table
declaration) when the page should refresh on writes to that table. Spark SSR
renders the initial rows on the server. SSE signals the change; the page
refreshes its data rather than treating the event as the complete record.

For an existing app, follow the data back to its declared SQL, JS module,
URL, file, or table. A new binding does not add a field to those sources or
migrate a deployed database. Inspect `bun spark-ssr db diff` before making
a schema change. Keep access checks on the server; an initial render and a
later data response must respect the same access rules.

Verify the initial HTML includes a known row. Then open two tabs and submit
a new note in one tab. The other tab should show it once without a document
reload. See [Spark SSR live updates](https://spark-html.dev/ssr).
