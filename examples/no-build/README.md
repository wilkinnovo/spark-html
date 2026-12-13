# Spark without a build or install

This example is three static files. Nothing is installed, bundled or
compiled:

```
index.html              ← import map → Spark from a CDN, then mount()
components/counter.html  ← a single-file reactive component
components/hello.html    ← another, with a prop
```

`index.html` loads Spark from a CDN with an import map:

```html
<script type="importmap">
  { "imports": { "spark-html": "https://esm.sh/spark-html@1" } }
</script>
<script type="module">
  import { mount } from 'spark-html';
  mount();
</script>
```

## Run it

Components are fetched over HTTP, so serve the folder with any static server.
Opening the file with `file://` won't work, because browsers block `fetch`
there:

```bash
bunx serve            # or: python3 -m http.server
```

Open the URL it prints. Edit a component and refresh.

> Components are files at a URL, so you can import one from anywhere:
> `<div import="https://cdn.jsdelivr.net/gh/you/repo/card.html"></div>`.
