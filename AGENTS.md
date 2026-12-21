# Working on Spark

Spark is HTML that reacts, built for humans. Keep the authored HTML readable
and usable without adding a required application build step. Start with
[the README](README.md) and the [application guide](website/public/llms.txt).
Use the package README and tests for behavior in the version you are changing;
use [the changelog](CHANGELOG.md) to distinguish released behavior from main.

## Find the smallest change

- Reactive HTML, component props, directives and lifecycle: [packages/spark](packages/spark/).
- File routes, layouts, named data, hydration and SSE: [packages/spark-ssr](packages/spark-ssr/).
- Static output: [packages/spark-prerender](packages/spark-prerender/).
- App starters: [packages/create-spark-html-app](packages/create-spark-html-app/).
- Public docs and runnable examples: [website](website/) and [examples](examples/).

Prefer ordinary HTML, JavaScript and CSS. Do not add a dependency or change the
runtime to solve an app-level problem that existing primitives cover. Same-path
filter changes use Spark SSR's `navigate(event)`; eligible cross-page links use
an opted-in `<slot navigate>` in Spark SSR 1.8.0+. The separate client router is
for client-side routing. Do not build app code against private hydration URLs.

For an SSR data change, trace the field back to its declared source. Editing
an HTML binding does not add data to a SQL query, module, URL, or a deployed
database. Review the schema diff before changing a persisted database.

## Verify through the entry point

- Install repo dependencies with `bun install --frozen-lockfile`.
- For a behavior change, add a targeted regression test beside the owning
  package. For Spark SSR, run `bun packages/spark-ssr/test/ssr.js` from the root.
  Run `bun run test` for the broader repository suite.
- For hydration and live behavior, check the initial response and the hydrated
  view. Test a direct URL with a query, a relevant interaction, and, where
  applicable, a second tab or Back/Forward. A rendered screenshot alone does
  not prove that an SSE update was received once.
- For website docs, run `bun run site:build`. Keep content changes separate
  from runtime, package releases and deployment.
