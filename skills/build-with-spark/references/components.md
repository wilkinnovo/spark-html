# Reactive HTML components

See [the demo counter](../assets/live-board/components/counter.html) and how
[the layout imports it](../assets/live-board/pages/_layout.html).

- Keep markup and its small state and event handlers in the component.
  Assign top-level state to update it; use `$:` when a derived value must
  follow its inputs.
- Use `onclick={increment}` to reference a handler, not JSX or an inline
  arrow expression. Use keyed `<template each>` when rows can reorder.
- For reusable inputs, declare props with `export let`. In Spark HTML
  1.10+, the component script can read the passed values at startup, but
  a one-time calculation is still a snapshot. Use a reactive statement to
  follow a changing prop. Do not use `name` as a prop.
- Put DOM subscriptions in `onMount` and return cleanup. Use
  `spark-ignore` on literal example markup that contains template braces.

Verify that a click changes the visible state without replacing the document.
