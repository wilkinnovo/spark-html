# TabTube

A YouTube search-and-watch app made with `create-spark-html-app ssr`, with no
database. Search and autocomplete use
[youtubei.js](https://www.npmjs.com/package/youtubei.js), which wraps
YouTube's own InnerTube API and needs no API key. They're plain
`<spark-ssr>` module sources (`lib/search.js`, `lib/suggestion.js`); there are
no custom `api/*.html` endpoints.

- Search from the left sidebar. Results are rendered on the server, so a
  `/?q=...` URL can be shared, and later searches run in the browser as you
  type, without a reload, through spark-ssr's `refresh()`.
- Infinite scroll: near the bottom of the results it loads another page
  (with an `IntersectionObserver`, not polling).
- Autocomplete as you type, debounced. `refresh()` fetches `suggestions`
  together with `results` in one call.
- Tabs: clicking a result opens it in a tab, like a browser (hence the name).
  Switching tabs pauses the video you leave and resumes the one you go to
  from where it stopped. It's one YouTube player with custom controls
  (IFrame Player API, `controls: 0`, and our own play, pause, seek, mute and
  fullscreen bar) that stays alive across tab switches, instead of one iframe
  per tab. (`components/tab-strip.html`, `components/video-player.html`)
- My Lists: save and unsave videos. The list is kept across reloads with
  `spark-html-persist`.
- Filters: All, Today, This week and This month, computed in the browser from
  timestamps like "3 days ago".

## Structure

The parts that are local or driven by a store are real `<div import="...">`
components: `components/tab-strip.html`, `components/search-box.html`,
`components/video-player.html` and `components/theme-toggle.html`. State
that several components share (open tabs, the active video, the current
filter, the My Lists toggle, live suggestions) is in a shared
`useStore('tabtube')` (`public/app.js`) instead of being passed down through
props.

The results list, the filters row and the My Lists toggle are the
exception. They're written directly in `pages/index.html` instead of in their
own component, because `results` has to render on the server (for a
shareable `/?q=...` URL that works without JavaScript) and also update after
`refresh()`, and an import's props are only evaluated once when it mounts.
See `bugs2.md` #2.

No database, no build step, and no DOM code outside spark-html and the
Spark packages it uses (`spark-html-theme`, `spark-html-persist`).

## Run it

```bash
bun install
bun run dev
```

`bugs.md`, `bugs2.md` and `bugs3.md` list what was found while building this
(and fixed in the framework). One of them was a serious, general
`spark-html` bug (`bugs3.md` #1): an `each` loop inside a `<template if>`
could stop updating for good after an unrelated change next to it. It was
found and fixed while adding infinite scroll.
