# spark-html-motion

Enter and leave transitions for
[spark-html](https://github.com/wilkinnovo/spark-html). No dependencies,
1.5 kB gzipped. When a `<template if>` or `<template each>` block adds or
removes an element, it animates in or out. An element that's leaving stays in
the DOM until its exit animation ends.

## Install

```sh
bun add spark-html-motion
```

## Use

Register it once, before `mount()`, then add a `transition` attribute to the
elements you want animated:

```js
import { mount } from 'spark-html';
import { motion } from 'spark-html-motion';

motion();
mount(document.body);
```

```html
<template each="t in todos">
  <li transition="slide">{t.text}</li>
</template>

<template if="open">
  <div class="panel" transition="fade">…</div>
</template>
```

- `transition="fade | slide | scale"`, or the directive form `transition:fade`.
- `transition-duration="300"`: milliseconds, per element.
- `transition-easing="ease-out"`: any CSS easing, per element.

The first render isn't animated, only later enters and leaves. Pass
`motion({ appear: true })` to animate it too. If the user has
`prefers-reduced-motion: reduce` set, nothing animates.

## Options & defaults

```js
motion({
  preset: 'fade',   // default preset for a bare `transition` attribute
  duration: 200,    // ms
  easing: 'ease',
  appear: false,    // animate the initial mount?
});
```

## Custom presets

`presets` is a plain object of `{ in: Keyframe[], out: Keyframe[] }` using
standard [Web Animations](https://developer.mozilla.org/docs/Web/API/Element/animate)
keyframes. Add your own:

```js
import { presets, motion } from 'spark-html-motion';
presets.zoom = {
  in: [{ transform: 'scale(0)' }, { transform: 'scale(1)' }],
  out: [{ transform: 'scale(1)' }, { transform: 'scale(0)' }],
};
motion();
// <li transition="zoom">…</li>
```

## How it works

The Spark runtime has a small `lifecycle({ enter, leave })` hook. This package
registers with it and uses the Web Animations API. Nothing animates until you
call `motion()`, and elements without a `transition` attribute are added and
removed immediately, so you only pay for what you use.

## More packages

This package is part of [Spark](https://github.com/wilkinnovo/spark-html).
The other packages are listed in the
[main README](https://github.com/wilkinnovo/spark-html#packages).

## License

MIT © Wilkin Novo
