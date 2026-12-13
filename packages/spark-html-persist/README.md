# spark-html-persist

Saves a [spark-html](https://www.npmjs.com/package/spark-html) store to
storage and restores it when the page loads. It's built on `store()` and
`subscribe()` and depends only on spark-html.

```js
import { persist } from 'spark-html-persist';

// a normal store(), but it survives reloads:
persist('settings', { theme: 'dark', fontSize: 14 });
```

```html
<!-- any component -->
<script>const s = useStore('settings');</script>
<button onclick="{s.theme = s.theme === 'dark' ? 'light' : 'dark'}">{s.theme}</button>
```

Change `s.theme` and reload the page. The value is still there.

## Install

```bash
bun add spark-html-persist
```

## API

```
persist(name, initial?, options?)
```

It returns the same store as `store(name)`, so `useStore(name)` works
anywhere. Saved values are applied on top of `initial`, which means a default
key you add later still shows up for people who have older saved data.

| Option | Default | Meaning |
|--------|---------|---------|
| `key` | `spark:<name>` | Storage key. |
| `storage` | `localStorage` | Any `Storage`. Pass `sessionStorage` to keep state per tab. |
| `include` | all keys | Persist only these keys. |
| `exclude` | none | Persist everything except these keys. |

```js
persist('user', { name: '', token: '', draft: '' }, {
  storage: sessionStorage,
  exclude: ['token'],   // keep secrets out of storage
});
```

Writes are batched into one `setItem` per tick. If storage fails (quota full,
private mode, broken JSON), it falls back to the defaults. It never throws.

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).
