# spark-html-query

A store that fetches its own data, for
[spark-html](https://www.npmjs.com/package/spark-html). It depends only on
spark-html and is built on `store()`.

A `query` runs an async function and puts the result in a store. Components
read it with `useStore` and re-render when the request finishes. You don't
need `onMount`, your own `loading` flags or `fetch` boilerplate.

```js
import { query } from 'spark-html-query';

query('user', () => fetch('/api/user').then((r) => r.json()));
```

```html
<!-- any component -->
<script>const user = useStore('user');</script>

<p :hidden="!user.loading">Loading…</p>
<p :hidden="!user.error">Failed: {user.error.message}</p>
<h1 :hidden="user.loading">{user.data?.name}</h1>
<button onclick="{user.refetch}">Reload</button>
```

## Install

```bash
bun add spark-html-query
```

## State

`useStore(name)` returns a reactive object:

| Key | Meaning |
|-----|---------|
| `data` | The latest resolved value (or `initialData` / `null` before the first). |
| `error` | The last rejection, or `null`. |
| `loading` | `true` until the first successful result (no `data` yet). |
| `fetching` | `true` while any request is running, including a refetch when data is already there. |
| `refetch()` | Re-run the fetcher. A newer call supersedes an older in-flight one. |
| `mutate(next)` | Set `data` directly without fetching (optimistic update). Value or `(prev) => next`. |
| `stop()` | Stop the `refetchInterval` poller, if any. |

## Options

```js
query('feed', fetchFeed, {
  initialData: [],          // seed data; skips the initial `loading` state
  refetchInterval: 30000,   // poll every 30s
  lazy: true,               // with initialData: wait for the first refetch()
});
```

## Pairs with `derived`

Use `derived` to shape a query into what a component needs. It updates when
the request finishes:

```js
import { query } from 'spark-html-query';
import { derived } from 'spark-html';

query('todos', fetchTodos);
derived('todoStats', ['todos'], (q) => ({
  total: q.data?.length ?? 0,
  done: q.data?.filter((t) => t.done).length ?? 0,
  loading: q.loading,
}));
```

> `loading` vs `fetching`: show a skeleton while `loading` (first load, no
> data yet) and a small spinner while `fetching` (a background refresh that
> keeps the old data on screen). This is the stale-while-revalidate pattern.

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).
