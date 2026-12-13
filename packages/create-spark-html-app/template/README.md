# Spark App

A small client-side app made with
[spark-html](https://github.com/wilkinnovo/spark-html). Components are plain
`.html` files. There's no compiler and no build step.

Edit `public/components/hero.html` and save. The page updates right away.

```bash
bun install
bun run dev       # dev server with HMR
bun run build     # bundle → dist/, deploy anywhere
bun run preview   # preview the production build
```

For server rendering or prerendered HTML, run the scaffolder again and choose
the SSR or Prerender project type.
