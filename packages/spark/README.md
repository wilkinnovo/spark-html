# spark-html

Reactive components written as plain `.html` files. There is no compiler, no
virtual DOM and no build step.

```html
<!-- components/welcome.html -->
<h1>Welcome {name}</h1>

<script>
  let name = 'John Doe';
</script>

<style>
  h1 { color: rebeccapurple; }
</style>
```

The runtime is 17.83 kB gzipped and has no dependencies.

[1.10.4](https://github.com/wilkinnovo/spark-html/releases/tag/v1.10.4)
fixes a hydration bug. Opening `/reports?tab=all` could show the report
twice. Spark now uses the path to match the component and keeps the query
on the request.

---

## Install

```bash
bunx create-spark-html-app@latest myapp
cd myapp && bun install && bun dev
```

Or add it to an existing project. `spark-html-bun` is the dev server, bundler
and preview server, running on Bun:

```bash
bun add spark-html
bun add -d spark-html-bun
```

```js
// spark.config.js (optional, every setting has a default)
export default {};
```

```jsonc
// package.json
{ "scripts": { "dev": "spark dev", "build": "spark build", "preview": "spark preview" } }
```

---

## Quick start

A component is an `.html` file with markup, a script and styles.

```html
<!-- index.html -->
<body>
  <div import="components/welcome"></div>
  <script type="module">
    import { mount } from 'spark-html';
    mount();
  </script>
</body>
```

`mount()` finds every `<div import="…">`, fetches the component and renders it.

---

## Template syntax

| Feature                 | Syntax                                                                                                            |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Text binding            | `<p>Hello {name}</p>`                                                                                             |
| Expressions             | `<p>{price * qty}</p>` `{ok ? 'x' : 'y'}`                                                                         |
| Events                  | `<button onclick={add}>`                                                                                          |
| Dynamic attributes      | `<button :disabled="count >= 10">`                                                                                |
| Attribute interpolation | `<input value="{input}">`                                                                                         |
| Loops                   | `<template each="todo in todos">…</template>`                                                                     |
| Loop with index         | `<template each="todo, i in todos">…</template>`                                                                  |
| Keyed loops             | `<template each="row in rows" key="row.id">…`                                                                     |
| Conditionals            | `<template if="show">…</template>`                                                                                |
| Else branches           | `<template else-if="score > 60">` / `<template else>`, placed right after an `if`; the first true branch renders |
| Async blocks            | `<template await="promise"> + <template then> / <template catch>`                                                 |
| Two-way binding         | `bind:value`, `bind:checked`, `bind:group`, `bind:form`                                                           |
| Reactive statements     | `$: doubled = count * 2`                                                                                          |
| Scoped styles           | `<style>` auto-scoped to the component                                                                            |
| Global style escape     | `:global(body)` / `:global(.x) .y`                                                                                |
| Slots                   | `<slot>` / `<slot name="title">`                                                                                  |
| Lifecycle               | `onMount(fn)`; return a function to clean up                                                                      |
| Literal braces          | `\{` / `\}`                                                                                                       |
| Escape hatch            | `spark-ignore` attribute; Spark leaves that subtree alone                                                         |

### Async blocks

Show loading, success and error states without managing flags yourself:

```html
<template await="loadUser(id)">
  <p>Loading…</p>
  <template then><h1>Hi {await.name}</h1></template>
  <template catch><p>Failed: {await.message}</p></template>
</template>

<script>
  let id = 1;
  async function loadUser(id) {
    const r = await fetch(`/api/users/${id}`);
    if (!r.ok) throw new Error('not found');
    return r.json();
  }
</script>
```

- When a value the expression reads changes, it runs again, drops the old promise and shows the loading state.
- `<template await="once(expr)">` runs only when the component mounts.
- If the expression isn't a promise, the `then` branch renders straight away.
- `spark-prerender` writes the resolved content into the static HTML at build time.

### JS imports

You can use normal `import` statements at the top of a component's `<script>`. Spark turns them into dynamic `import()` calls, so you still don't need a build step:

```html
<!-- components/counter.html -->
<h2>Count: {count}</h2>
<p>{fmt(count)}</p>
<button onclick={inc}>+1</button>

<script>
  import { fmt } from '../lib/format.js';
  let count = 0;
  function inc() { count++; }
</script>
```

- Named (`{ a, b as c }`), default, namespace (`* as m`) and side-effect imports all work.
- Relative and root paths resolve against the component file's URL. Bare specifiers are left to the browser's import map.
- A script with imports runs asynchronously, so top-level `await` works. The component shows once its modules have loaded, and `mount()` resolves when every component is ready.
- `spark-prerender` runs the imports at build time, so the prerendered HTML has the real values.

### Props

Attributes on the import placeholder become component props:

```html
<div import="components/profile" user="Ada Lovelace" age="36" admin></div>
```

```html
<!-- components/profile.html -->
<h2>{user}{admin ? ' (admin)' : ''}, {age}</h2>
<script>
  export let user = 'Anonymous';
  export let age = 0;
  export let admin = false;
</script>
```

Numbers, `true`, `false`, `null` and JSON are converted for you. Anything else stays a string. Variables declared with a plain `let` are private.

Props update when their source changes. `total="{cart.total}"` passes the value with its type, and `label="Item {n}"` passes a string that's rebuilt when `n` changes. This works wherever the placeholder is: inside another element, a loop row (`todo="{t}"`), an `if` block or a slot. `props` holds everything that was passed. Don't use `name` as a prop; it's the component's identity. A script sees the values that were passed (since 1.10). It runs once, so to follow a prop as it changes, derive from it with `$:`.

### Stores

Stores are named pieces of state that any component can use:

```js
// main.js
import { mount, store } from 'spark-html';
store('cart', { items: [], total: 0 });
mount();
```

```html
<!-- any component -->
<p>{cart.items.length} items — ${cart.total}</p>
<script>
  const cart = useStore('cart');
  function add() {
    cart.items.push(thing);
    cart.total += 4;
  }
</script>
```

Changes made in place (`push`, `row.key = val`) reach every component that uses the store.

### Derived stores

A derived store is computed from other stores and can't be written to:

```js
import { store, derived } from 'spark-html';

store('cart', { items: [] });
derived('cartTotal', ['cart'], (cart) => ({
  count: cart.items.length,
  total: cart.items.reduce((s, i) => s + i.price, 0),
}));
```

Derived stores can depend on other derived stores. Subscribers are only notified when a value actually changes.

### Forms

```html
<form bind:form="f" onsubmit={save} novalidate>
  <input name="email" type="email" required bind:value="email" />
  <p :hidden="!(f.submitted && f.errors.email)">{f.errors.email}</p>
  <button type="submit" :disabled="f.pending || !f.valid">
    {f.pending ? 'Saving…' : 'Sign up'}
  </button>
  <p :hidden="!f.error">✗ {f.error?.message}</p>
</form>
```

`bind:form="f"` gives you an object `{ valid, errors, values, pending, submitted, error }` based on the browser's built-in form validation. Spark calls `preventDefault` on submit for you, and when the handler is async it sets `pending` and `error`.

---

## How it works

1. `mount()` finds the `<div import="…">` placeholders and fetches each file.
2. The `<script>` and `<style>` are cut out of the file's text before the
   markup goes into the DOM. (Browsers don't run scripts inserted with
   `innerHTML`, so this avoids a whole class of bugs.)
3. The script runs inside a `Proxy` scope. Each assignment schedules an
   update of that component's DOM, and updates are batched into one
   microtask.
4. Parts of the template with no bindings are skipped after the first render,
   so an update costs time in proportion to the dynamic parts only.
5. Objects and arrays in state are wrapped in proxies, so `todos.push(x)` and
   `row.done = true` re-render without replacing the value. `Map` and `Set`
   are tracked too.
6. Styles are scoped with a `[name="component"]` prefix. `@media` and
   `@supports` are scoped, `@keyframes` and `@font-face` are left as they
   are, and `:global(…)` opts out.
7. List rows keep their DOM nodes across updates, so an input inside a loop
   keeps focus.
8. Components stay hidden (`visibility:hidden`) until they've rendered, so
   you never see raw `{braces}`.

---

## Error handling

An error stays inside the component that caused it. A broken component doesn't blank the page or stop the others from rendering. Errors in expressions, `$:` statements, event handlers and scripts are caught and logged once each, with the component's name.

During development you can turn on an error overlay:

```js
mount(document.body, { devOverlay: true });
// or set globalThis.__SPARK_DEV_OVERLAY__ before mount
```

The overlay isn't part of the runtime. It lives in `dist/overlay.js` and is loaded from next to `spark.js` the first time an error is shown. This also works from CDNs that rebuild the package, such as esm.sh. If you host `spark.js` yourself, put `overlay.js` next to it. Without it you still get the console message.

---

## JavaScript API

```js
import { mount, unmount, component, store, derived, subscribe } from 'spark-html';

await mount();             // mount on document.body
await mount('#app');       // mount on a specific element
unmount(el);               // run onMount cleanups, drop store subs, remove el

store('name', initial);    // create a reactive store
derived('name', deps, fn); // read-only computed store
subscribe('name', fn);     // subscribe to store changes from outside a component

// Register a component from a string instead of a file (handy in tests)
component('hello', `
  <h1>Hi {who}</h1>
  <script>let who = 'tester';<\/script>
`);
```

For component tests, [`spark-html-test-utils`](https://www.npmjs.com/package/spark-html-test-utils) adds `mount(fixture)` on linkedom, `inspect` helpers and DOM events.

### Doctor

```bash
npx spark-html doctor
```

Checks your project for common setup problems: `spark-html` installed twice
(two runtimes don't share stores, which shows up as "store not created"),
package versions that don't match, and an old service worker left on a dev
port. It needs no config and exits with an error code if it finds something.

---

## Performance

On the [krausest js-framework-benchmark](https://github.com/krausest/js-framework-benchmark),
the 1.10.0 release took 1.17× as long as hand-written vanilla JS (CPU geomean;
25 iterations against the `vanillajs` reference in the same session, windowed
Chromium). Vue is at 1.31 and Angular at 1.45 on the published table. Run
memory is about 1.46× vanilla. Spark is listed in the official benchmark.

| Benchmark          | ratio vs vanilla |     | Benchmark          | ratio vs vanilla |
| ------------------ | ---------------: | --- | ------------------ | ---------------: |
| create 1,000 rows  |            1.28× |     | remove one         |            1.11× |
| replace 1,000 rows |            1.23× |     | create 10,000 rows |            1.20× |
| update every 10th  |            1.18× |     | append 1,000       |            1.29× |
| select row         |            0.91× |     | clear              |            1.10× |
| swap rows          |            1.30× |     | CPU geomean        |           1.172× |

Changing state in place (`rows[i].label += '!'`) is as fast as reassigning
it. First paint isn't listed because the harness takes a single sample that
mostly reflects the machine. The full tables are in the repo's `benchmarks.md`.

## Limits

These are deliberate. Spark keeps things simple rather than covering every
case.

- Each component has one reactive scope. All its top-level `let` and
  `function` declarations live in it.
- Only top-level declarations become state. `let` and `const` inside a
  function are normal locals, and destructuring (`let {a} = obj`) is always
  local.
- Class instances and `Date` objects aren't deeply reactive. Reassign the
  variable to trigger an update. Plain objects, arrays, `Map` and `Set` are
  tracked.
- Loops match rows by index unless you add `key="…"`. Add a key when rows can
  reorder, so focus and element state stay with the right row.
- Spark scans component scripts rather than fully parsing them. Strings,
  comments, template literals and regex literals are handled, top-level
  functions hoist as usual, and top-level `await` works. One case it gets
  wrong: a regex right after a `)` (`if (x) /re/.test(y)`) is read as a
  division, so a quote or brace inside that regex can confuse it. Put the
  regex in a variable.
- `name` on an import placeholder is the component's identity, not a prop.
  Spark warns if you use it as one.
- A component's `<script>` runs once with its defaults before props are
  applied. Derive values from props with `$:` (`$: total = items.length`), not
  a plain `let`.
- `@click="…"` isn't Spark syntax and does nothing (Spark warns). Write
  `onclick={…}`.
- Expressions and handlers run through `new Function`, so a strict Content
  Security Policy needs `unsafe-eval`. To check the integrity of what you
  load, use [`spark-html-sri`](https://www.npmjs.com/package/spark-html-sri).
- `import.meta` isn't available in component scripts, because imports are
  replayed as dynamic `import()`. Without a bundler, bare specifiers need an
  import map.

## More packages

spark-html is the core of [Spark](https://github.com/wilkinnovo/spark-html).
The router, SSR, prerendering, dev server and the other add-on packages are
listed in the [main README](https://github.com/wilkinnovo/spark-html#packages).
