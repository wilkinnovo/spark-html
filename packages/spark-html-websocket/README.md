# spark-html-websocket

A WebSocket as a [spark-html](https://www.npmjs.com/package/spark-html)
store. It reconnects on its own, parses JSON, tracks the connection status and
has a `send()` method. No dependencies. You don't have to write the
connect, reconnect, parse and cleanup code in `onMount` yourself.

```js
import { ws } from 'spark-html-websocket';
ws('wss://stream.example.com/prices', { name: 'prices' });
```

```html
<!-- any component -->
<p :hidden="prices.status !== 'open'">● live</p>
<h1>{prices.data?.btc}</h1>
<button onclick="{() => prices.send({ subscribe: 'btc' })}">Subscribe</button>
<script>
  const prices = useStore('prices');
</script>
```

Or declare it in markup, the same way the router declares routes:

```html
<template ws="wss://stream.example.com/prices" store="prices"></template>
<script type="module">
  import { sockets } from 'spark-html-websocket';
  sockets();
</script>
```

## Install

```bash
bun add spark-html-websocket
```

## The store

| Key | Meaning |
|-----|---------|
| `data` | The last message (after `filter`), parsed as JSON when it looks like JSON. Kept across reconnects. |
| `status` | `'connecting'` · `'open'` · `'closed'` · `'error'` |
| `error` | The last connection error, `null` when healthy. |
| `send(v)` | Send a message; objects are stringified. Queued until the socket opens. |
| `close()` | Close on purpose. It won't reconnect. |
| `open()` | Re-open after a `close()` (or exhausted retries). |

## Options

```js
ws('wss://x.dev/feed', {
  name: 'feed',                          // store name (default "ws:x.dev/feed")
  json: true,                            // parse messages as JSON when possible
  filter: (d) => d.type === 'ticker',    // only these land in `data`
  onMessage: (d) => { store('candles').list.push(d); }, // feed ANY store
  reconnect: { retries: Infinity, base: 500, max: 10000 }, // backoff (ms); false disables
  protocols: ['v1'],
});
```

- If the connection drops, it retries with exponential backoff (`base·2ⁿ`,
  up to `max`). `data` keeps rendering in the meantime.
- Calling `ws()` again with the same name returns the existing store, so two
  components never open two sockets.
- During a `spark-prerender` build, or anywhere `WebSocket` doesn't exist,
  the store is created with `status: 'closed'` and does nothing. Components
  render their fallback and the build doesn't hang.

Declarative attributes: `ws` (url), `store` (name), `raw` (skip JSON),
`retries` / `backoff` / `backoff-max` (reconnect tuning, ms).

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).
