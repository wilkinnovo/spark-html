# spark-html-test-utils

Test helpers for [spark-html](https://www.npmjs.com/package/spark-html). Mount
a component on [linkedom](https://github.com/WebReflection/linkedom), look at
its state and fire DOM events, without a browser or a build step.

For a component's logic this is enough. For hydration and things that depend
on a real DOM (detached hosts, when delegated events fire), test in a real
browser.

```bash
npm i -D spark-html-test-utils   # linkedom comes with it; spark-html is a peer
```

## mount(fixture) → handle

```js
import { mount, fireClick } from 'spark-html-test-utils';

const h = await mount({
  root: '<div import="counter"></div>',
  components: {
    counter: '<button onclick={inc}>{n}</button><script>let n = 0; function inc(){ n++; }</script>',
  },
});

fireClick(h.query('button'));
await h.settle();
console.assert(h.query('button').textContent === '1');
h.cleanup();
```

`fixture` is a markup string (the `<body>`), or `{ root, components?, url? }`:

| field | meaning |
|---|---|
| `root` | markup placed in `<body>` — usually a `<div import="…">` host |
| `components` | `{ name: source }` registered with `component()` before mount |
| `url` | the location the runtime sees (default `http://localhost/`) |

The handle:

| member | what it gives you |
|---|---|
| `query(sel)` / `queryAll(sel)` | `document.querySelector[All]` over the mounted tree |
| `el` | the first booted component host (its `name` element) |
| `scope(el?)` | the component's reactive scope; read it, or write to it to change state |
| `deps(node)` | the node's tracked dependency keys (`Set` or `null`) |
| `html()` | the current `<body>` HTML |
| `settle()` | flush microtasks and animation-frame timers so updates are done before you assert |
| `cleanup()` | tear down components (drop store subscriptions) and restore globals |

`scope` and `deps` come from the runtime's `inspect` API (also re-exported
here). They read the same internals as `spark-html-devtools`, and that use is
supported.

## Event helpers

The runtime attaches handlers with `addEventListener`, so dispatching an event
of the right type calls them. Extra properties are set on the event object the
handler gets, and events bubble, so handlers delegated to `document` run too.

```js
import { fire, fireClick, fireInput, fireChange, fireToggle, fireKey, fireSubmit, fireDrag } from 'spark-html-test-utils';

fireClick(el);
fireInput(input, 'typed');       // sets value, fires input (drives bind:value)
fireToggle(checkbox, true);      // sets checked, fires change (drives bind:checked)
fireKey(input, 'Enter');         // keydown with event.key = 'Enter'
fireDrag(box, { from: { x: 0, y: 0 }, to: { x: 40, y: 8 } }); // pointerdown→move→up (+mouse), with clientX/Y
fire(el, 'focus', { detail: 1 });// anything else
```

## When to use what

- Component logic: mount it here on linkedom. It's fast, gives the same
  result every time and needs no browser.
- SSR and hydration: run the real server and use a real browser. linkedom
  can't reproduce everything a hydrating page does.

## License

MIT
