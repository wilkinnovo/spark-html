# spark-html-devtools

A small in-page inspector for
[spark-html](https://github.com/wilkinnovo/spark-html) apps. Add it during
development and you get a panel in the bottom-right corner with:

- Stores: every named store and its current state.
- Components: the component tree (`[name]` hosts) with each component's state.
- Patches: a counter, and a short amber outline around each component as it
  re-renders, so you can see exactly what updates.

It only reads. It never changes your app.

```js
import { devtools } from 'spark-html-devtools';

if (import.meta.env?.DEV) devtools();   // dev only
```

## Install

```bash
bun add -d spark-html-devtools
```

## API

```js
const stop = devtools({ open: true }); // start expanded
// …
stop(); // remove the panel + restore hooks
```

Requires `spark-html` ≥ 0.21.4 (uses its `inspectStores()` introspection).

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).
