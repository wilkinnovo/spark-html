---
name: build-with-spark
description: Build, extend, or debug apps with spark-html and spark-ssr. Use for reactive HTML components, server-rendered pages, live SSE data, and opt-in layout navigation in Spark applications.
---

# Build with Spark

Keep the HTML readable. Start with the app's current files and installed
versions rather than replacing its stack or adding a build step. The bundled
example uses Bun, Spark HTML 1.10.4, and Spark SSR 1.8.0.

- **Interactive component:** Use an HTML component with local state and DOM
  events. See [reactive components](references/components.md).
- **Server data or live updates:** Use the existing page's declared data
  source. See [SSR and SSE](references/ssr-and-sse.md).
- **Changing pages without a reload:** Use an opted-in layout slot, not the
  same-path filter helper. See [layout navigation](references/navigation.md).

The [bundled live board](assets/live-board/README.md) is a runnable two-page
example of all three. Copy it only for a new demo; adapt the relevant parts
rather than replacing an existing app.

Before reporting completion, test what the user sees: verify a direct page
load, the interactive behavior after hydration, and (when changing live
behavior) an update from a second tab or client. Report any part you could not
run. Prefer the [official docs](https://spark-html.dev/docs) and
[Spark SSR guide](https://spark-html.dev/ssr) to framework analogies.
