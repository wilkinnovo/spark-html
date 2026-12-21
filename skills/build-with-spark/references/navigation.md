# In-place navigation in Spark SSR

In Spark SSR 1.8.0+, add `<slot navigate></slot>` to the shared
[layout](../assets/live-board/pages/_layout.html). Leave normal `href` links
in the markup. Put persistent components (a player, ticker, or the demo
counter) outside the slot. Give each page its own title and other metadata.
Share browser state between the separate page and layout scopes via a store
when needed.

`navigate(event)` is a different API: it refreshes data for a same-path
query change. Do not wire it up as a cross-page router. Don't call private
hydration endpoints directly, and don't add the standalone client router
just to enable this SSR feature.

Direct visits still get server-rendered HTML. An incompatible route or a
failed navigation falls back to a normal document load. After menu switches,
verify the shared counter retains its value, the active view and title change,
Back/Forward work, and one new row appears once over the live data flow.
See the [official navigation guide](https://spark-html.dev/ssr#navigation).
