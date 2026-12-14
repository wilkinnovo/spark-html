/**
 * spark-html-bun — dev/build/preview against a real temp project. Runs under
 * `bun` (Bun.serve/Bun.build are the product); the root `npm test` chain
 * invokes it through scripts/test-bun.mjs, which skips when bun is absent.
 */
import { strict as assert } from 'node:assert';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync, renameSync, symlinkSync, cpSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

import { dev, build, preview, loadConfig } from '../src/index.js';

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log(`  ✅ ${name}`); }
  catch (e) { fail++; console.log(`  ❌ ${name}\n     ${e.stack || e.message}`); }
}

console.log('\nspark-html-bun');

// ── a minimal real project ──────────────────────────────────────────────
function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'spark-bun-'));
  mkdirSync(join(root, 'public', 'components'), { recursive: true });
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'index.html'),
    '<!doctype html>\n<html><head><title>t</title></head>' +
    '<body><div import="components/hello"></div>' +
    '<script type="module" src="/src/main.js"></script></body></html>');
  writeFileSync(join(root, 'src', 'main.js'), "console.log('app');\nexport {};");
  writeFileSync(join(root, 'public', 'components', 'hello.html'),
    '<h1>Hi {who}</h1>\n<script>let who = "bun";</script>');
  writeFileSync(join(root, 'package.json'), JSON.stringify({
    name: 'x', type: 'module', dependencies: { 'spark-html': '*' },
  }));
  // Install spark-html into the temp project as a REAL directory under
  // node_modules — the shape every registry install has. (It used to be a
  // symlink into the workspace, whose resolved path has no `node_modules`
  // segment, which hid the 1.1.0 build bug: materializeModules' copy filter
  // rejected the package root itself.) spark-html-bun has no dependency on
  // spark-html, so resolve the sibling workspace package by its monorepo path.
  try {
    const testDir = dirname(fileURLToPath(import.meta.url));
    const siblingPkg = join(testDir, '..', '..', 'spark');
    const src = existsSync(join(siblingPkg, 'package.json'))
      ? siblingPkg
      : dirname(Bun.resolveSync('spark-html/package.json', testDir));
    const nm = join(root, 'node_modules');
    mkdirSync(nm);
    mkdirSync(join(nm, 'spark-html'));
    for (const f of ['package.json', 'dist', 'src']) cpSync(join(src, f), join(nm, 'spark-html', f), { recursive: true });
  } catch { /* non-monorepo — skip, tests may fail but won't throw setup errors */ }
  return root;
}

// ── config ──────────────────────────────────────────────────────────────
await test('loadConfig: defaults + spark.config.js + base normalization', async () => {
  const root = makeProject();
  writeFileSync(join(root, 'spark.config.js'),
    "export default { base: 'spark', pipeline: [{ name: 'x' }] };");
  const c = await loadConfig(root);
  assert.equal(c.base, '/spark/');
  assert.equal(c.outDir, 'dist');
  assert.equal(c.pipeline.length, 1);
});

// ── dev ─────────────────────────────────────────────────────────────────
const devRoot = makeProject();
const devServer = await dev({ root: devRoot, port: 0, quiet: true });
const D = `http://localhost:${devServer.port}`;

await test('dev: component fragments get Content-Type + no-cache, served raw', async () => {
  const res = await fetch(`${D}/components/hello.html`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/html');
  assert.equal(res.headers.get('cache-control'), 'no-cache');
  const body = await res.text();
  assert.ok(body.includes('{who}'), 'fragment untouched (no injection)');
});

await test('dev: the page gets an import map + the HMR client', async () => {
  const res = await fetch(`${D}/`);
  const html = await res.text();
  assert.ok(html.includes('<script type="importmap">'), 'import map injected');
  // Mapped to the entry FILE (…/index.js), not the bare package dir — so a
  // package's own relative sibling import resolves under /@modules/<pkg>/.
  assert.ok(html.includes('"spark-html":"/@modules/spark-html/'), 'bare specifier mapped to its entry file');
  assert.ok(html.includes('/__spark_hmr'), 'HMR client injected');
  assert.ok(html.includes('<div import="components/hello">'), 'markup untouched');
  // Fail-loud dev layer (I3): the diagnose module rides every dev page…
  assert.ok(html.includes('src="/@spark/diagnose.js"'), 'diagnose module injected in dev');
  const diag = await fetch(`${D}/@spark/diagnose.js`);
  assert.ok((await diag.text()).includes('RULES'), 'diagnose served from spark-html-bun\'s own devtools dep');
});

await test('dev: /@modules/spark-html serves the resolved runtime as JS', async () => {
  const res = await fetch(`${D}/@modules/spark-html`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/javascript');
  // M3.1: main now points at the bundled dist/spark.js (minified ESM). The
  // export name `mount` survives minification (public API names are kept),
  // so assert on that identifier — it's stable across src/<->dist and across
  // minify on/off. The old `function mount` only matched the unminified src.
  assert.ok((await res.text()).includes('mount'), 'the real runtime');
});

await test('dev: /@modules/<pkg>/<file> serves sibling files (relative imports)', async () => {
  // A package entry that imports './sibling.js' resolves it to this URL form;
  // it must serve the file from inside the package dir, not 404. M3.1: the
  // entry file is now dist/spark.js (not src/index.js) — the explicit-filename
  // URL form uses the actual filename in main/exports.
  const res = await fetch(`${D}/@modules/spark-html/spark.js`);
  assert.equal(res.status, 200);
  assert.ok((await res.text()).includes('mount'), 'entry served by file path');
});

await test('dev: extensionless paths fall back to the app shell (SPA)', async () => {
  const res = await fetch(`${D}/about`);
  assert.equal(res.status, 200);
  assert.ok((await res.text()).includes('importmap'), 'index.html served');
});

await test('dev: editing a component broadcasts { name } over /__spark_hmr', async () => {
  const msg = await new Promise((resolveMsg, reject) => {
    const ws = new WebSocket(`ws://localhost:${devServer.port}/__spark_hmr`);
    const timer = setTimeout(() => reject(new Error('no HMR message within 5s')), 5000);
    ws.onopen = () => {
      // small delay so the subscription is live before the file changes
      setTimeout(() => {
        writeFileSync(join(devRoot, 'public', 'components', 'hello.html'),
          '<h1>Hi again {who}</h1>\n<script>let who = "bun";</script>');
      }, 100);
    };
    ws.onmessage = (ev) => { clearTimeout(timer); ws.close(); resolveMsg(JSON.parse(ev.data)); };
    ws.onerror = (e) => { clearTimeout(timer); reject(new Error('ws error')); };
  });
  assert.equal(msg.name, 'hello');
});

// One WS listener per scenario: collect every message for `ms` after `fire()`.
function collectHmr(fire, ms = 700) {
  return new Promise((resolveMsgs, reject) => {
    const ws = new WebSocket(`ws://localhost:${devServer.port}/__spark_hmr`);
    const msgs = [];
    ws.onopen = () => {
      setTimeout(() => {
        fire();
        setTimeout(() => { ws.close(); resolveMsgs(msgs); }, ms);
      }, 100);
    };
    ws.onmessage = (ev) => msgs.push(JSON.parse(ev.data));
    ws.onerror = () => reject(new Error('ws error'));
  });
}

await test('dev: editing a stylesheet broadcasts { css } with its served URL', async () => {
  const msgs = await collectHmr(() => {
    writeFileSync(join(devRoot, 'src', 'style.css'), 'body { color: red; }');
  });
  assert.deepEqual(msgs, [{ css: '/src/style.css' }]);
});

await test('dev: editing the entry page broadcasts { reload: true }', async () => {
  const msgs = await collectHmr(() => {
    writeFileSync(join(devRoot, 'index.html'),
      readFileSync(join(devRoot, 'index.html'), 'utf8') + '<!-- edited -->');
  });
  assert.deepEqual(msgs, [{ reload: true }]);
});

await test('dev: rapid duplicate saves coalesce into one HMR message', async () => {
  const file = join(devRoot, 'public', 'components', 'hello.html');
  const msgs = await collectHmr(() => {
    // editor-style save: temp write + rename + rewrite, several events at once
    writeFileSync(file + '.tmp', '<h1>Yo {who}</h1>\n<script>let who = "bun";</script>');
    renameSync(file + '.tmp', file);
    writeFileSync(file, '<h1>Yo {who}</h1>\n<script>let who = "bun";</script>');
  });
  assert.deepEqual(msgs, [{ name: 'hello' }]);
});

await test('dev: encoded path traversal cannot escape the project root', async () => {
  const name = `spark-secret-${Date.now()}.txt`;
  const secret = join(devRoot, '..', name);
  writeFileSync(secret, 'TOP SECRET', 'utf8');
  try {
    // %2e%2e%2f = "../" — survives URL normalization, decoded on the server.
    const res = await fetch(`${D}/%2e%2e%2f${name}`);
    assert.equal(res.status, 404, 'traversal refused');
    assert.ok(!(await res.text()).includes('TOP SECRET'), 'file outside the root is never served');
  } finally { rmSync(secret, { force: true }); }
});

devServer.stop(true);

// ── build ───────────────────────────────────────────────────────────────
const buildRoot = makeProject();
const ran = [];
writeFileSync(join(buildRoot, 'spark.config.js'), 'export default {};');
await build({
  root: buildRoot, quiet: true,
  pipeline: [
    { name: 'a', run: (ctx) => ran.push(['a', ctx.outDir, ctx.base]) },
    { name: 'b', run: () => ran.push(['b']) },
  ],
});

await test('build: publicDir copied verbatim; entry bundled + rewritten', async () => {
  const dist = join(buildRoot, 'dist');
  assert.equal(readFileSync(join(dist, 'components', 'hello.html'), 'utf8'),
    readFileSync(join(buildRoot, 'public', 'components', 'hello.html'), 'utf8'),
    'component ships byte-for-byte');
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  assert.ok(html.includes('<div import="components/hello">'), 'placeholder kept');
  assert.ok(!html.includes('/src/main.js'), 'entry script rewritten');
  assert.ok(/assets\/[\w-]+\.js/.test(html), 'hashed asset under assets/');
  const assets = readdirSync(join(dist, 'assets'));
  assert.ok(assets.some((f) => f.endsWith('.js')), 'bundle emitted');
});

await test('build: pipeline steps run in order with { outDir, base }', () => {
  assert.deepEqual(ran.map((r) => r[0]), ['a', 'b']);
  assert.equal(ran[0][1], join(buildRoot, 'dist'));
  assert.equal(ran[0][2], '/');
});

await test('build: base is honored via publicPath', async () => {
  const r = makeProject();
  await build({ root: r, base: '/spark/', quiet: true });
  const html = readFileSync(join(r, 'dist', 'index.html'), 'utf8');
  assert.ok(html.includes('src="/spark/assets/'), 'asset URLs carry the base');
});

await test('build: a URL that is a suffix of another entry URL is not corrupted', async () => {
  const r = mkdtempSync(join(tmpdir(), 'spark-bun-collide-'));
  mkdirSync(join(r, 'lib'));
  writeFileSync(join(r, 'app.js'), 'export const a = 1;');
  writeFileSync(join(r, 'lib', 'app.js'), 'export const b = 2;');
  // "/app.js" is a suffix of "/lib/app.js" — a bare replaceAll would mangle it.
  writeFileSync(join(r, 'index.html'),
    '<!doctype html><html><head></head><body>' +
    '<script type="module" src="/lib/app.js"></script>' +
    '<script type="module" src="/app.js"></script>' +
    '</body></html>');
  writeFileSync(join(r, 'package.json'), JSON.stringify({ name: 'x', type: 'module' }));
  await build({ root: r, quiet: true });
  const html = readFileSync(join(r, 'dist', 'index.html'), 'utf8');
  assert.ok(!html.includes('/lib/assets/'), 'the /lib/ path was not mangled by a suffix match');
  const refs = [...html.matchAll(/src="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(refs.length, 2, 'both script srcs remain');
  assert.ok(refs.every((u) => /^\/assets\/app-\w+\.js$/.test(u)), 'both rewritten to hashed assets');
  assert.notEqual(refs[0], refs[1], 'each entry mapped to its own hashed file');
});

await test('build: the same file referenced twice maps both tags to one bundle', async () => {
  const r = mkdtempSync(join(tmpdir(), 'spark-bun-dup-'));
  writeFileSync(join(r, 'app.js'), 'export const a = 1;');
  writeFileSync(join(r, 'other.js'), 'export const b = 2;');
  // "/app.js" and "./app.js" resolve to the SAME file — Bun.build dedupes the
  // entrypoint, so index-based output mapping would splice other.js's bundle
  // into the second tag and leave /other.js unrewritten (a 404 in prod).
  writeFileSync(join(r, 'index.html'),
    '<!doctype html><html><head></head><body>' +
    '<script type="module" src="/app.js"></script>' +
    '<script type="module" src="./app.js"></script>' +
    '<script type="module" src="/other.js"></script>' +
    '</body></html>');
  writeFileSync(join(r, 'package.json'), JSON.stringify({ name: 'x', type: 'module' }));
  await build({ root: r, quiet: true });
  const html = readFileSync(join(r, 'dist', 'index.html'), 'utf8');
  const refs = [...html.matchAll(/src="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(refs.length, 3, 'all three script srcs remain');
  assert.ok(refs.every((u) => /^\/assets\/[\w-]+\.js$/.test(u)), 'every tag rewritten to a hashed asset');
  assert.equal(refs[0], refs[1], 'both spellings of the same file share one bundle');
  assert.ok(/^\/assets\/other-[\w-]+\.js$/.test(refs[2]), 'the other entry keeps its own bundle');
});

await test('build: a stylesheet link and a script entry both rewrite correctly', async () => {
  // Bun.build classifies a bundled CSS entrypoint as kind 'asset', not
  // 'entry-point' — mixing it with a JS entrypoint and then filtering
  // outputs to entry-point-only before zipping by index silently mispairs
  // every tag (the CSS tag gets the JS bundle's hashed name, the script tag
  // is left unrewritten and 404s in prod). This is the default shape of
  // every scaffolded app (one script + one stylesheet), so it must hold.
  const r = mkdtempSync(join(tmpdir(), 'spark-bun-css-'));
  writeFileSync(join(r, 'main.js'), "console.log('app');\nexport {};");
  writeFileSync(join(r, 'style.css'), 'body { margin: 0; }');
  writeFileSync(join(r, 'index.html'),
    '<!doctype html><html><head>' +
    '<link rel="stylesheet" href="/style.css" />' +
    '</head><body>' +
    '<script type="module" src="/main.js"></script>' +
    '</body></html>');
  writeFileSync(join(r, 'package.json'), JSON.stringify({ name: 'x', type: 'module' }));
  await build({ root: r, quiet: true });
  const html = readFileSync(join(r, 'dist', 'index.html'), 'utf8');
  assert.ok(/href="\/assets\/style-[\w-]+\.css"/.test(html), 'stylesheet rewritten to its OWN hashed .css, not the JS bundle');
  assert.ok(/src="\/assets\/main-[\w-]+\.js"/.test(html), 'script rewritten to its hashed .js, not left pointing at the source path');
  const cssRef = html.match(/href="([^"]+)"/)[1];
  const jsRef = html.match(/src="([^"]+)"/)[1];
  assert.ok(existsSync(join(r, 'dist', cssRef.slice(1))), 'the referenced CSS file actually exists');
  assert.ok(existsSync(join(r, 'dist', jsRef.slice(1))), 'the referenced JS file actually exists');
});

await test("build: a companion package's own nested spark-html copy is deduped to the app's own", async () => {
  // Reproduces lockfile drift: `bun install` can leave a companion package
  // with its OWN nested node_modules/spark-html (its sub-dependency range
  // resolved/pinned to a DIFFERENT version at some earlier install, still
  // satisfying its own `^0.27.0` — no warning at install time) instead of
  // sharing the app's top-level copy. Each copy is a SEPARATE module with
  // its own top-level state (the real bug: `stores = new Map()` per copy —
  // theme()/ws() populate one copy's Map, but a component's ambient
  // useStore() — injected by whichever copy actually booted it — reads a
  // DIFFERENT, empty one: "store not created" for every companion package,
  // production-only, since dev mode's import map already coincidentally
  // routes every bare specifier through one canonical URL).
  const r = mkdtempSync(join(tmpdir(), 'spark-bun-dedupe-'));
  mkdirSync(join(r, 'node_modules', 'spark-html'), { recursive: true });
  writeFileSync(join(r, 'node_modules', 'spark-html', 'package.json'),
    JSON.stringify({ name: 'spark-html', version: '0.27.99', main: 'index.js', type: 'module' }));
  writeFileSync(join(r, 'node_modules', 'spark-html', 'index.js'),
    "export const MARK = 'TOP_LEVEL_COPY';\n");

  mkdirSync(join(r, 'node_modules', 'my-companion', 'node_modules', 'spark-html'), { recursive: true });
  writeFileSync(join(r, 'node_modules', 'my-companion', 'package.json'),
    JSON.stringify({ name: 'my-companion', version: '1.0.0', main: 'index.js', type: 'module' }));
  writeFileSync(join(r, 'node_modules', 'my-companion', 'index.js'),
    "export { MARK as companionMark } from 'spark-html';\n");
  writeFileSync(join(r, 'node_modules', 'my-companion', 'node_modules', 'spark-html', 'package.json'),
    JSON.stringify({ name: 'spark-html', version: '0.27.5', main: 'index.js', type: 'module' }));
  writeFileSync(join(r, 'node_modules', 'my-companion', 'node_modules', 'spark-html', 'index.js'),
    "export const MARK = 'NESTED_DUPLICATE_COPY';\n");

  writeFileSync(join(r, 'index.html'),
    '<!doctype html><html><head></head><body>' +
    '<script type="module" src="/src/main.js"></script></body></html>');
  mkdirSync(join(r, 'src'));
  writeFileSync(join(r, 'src', 'main.js'),
    "import { MARK } from 'spark-html';\nimport { companionMark } from 'my-companion';\nconsole.log(MARK, companionMark);\n");
  writeFileSync(join(r, 'package.json'), JSON.stringify({
    name: 'x', type: 'module', dependencies: { 'spark-html': '*', 'my-companion': '*' },
  }));

  await build({ root: r, quiet: true });
  const assetsDir = join(r, 'dist', 'assets');
  const jsFile = readdirSync(assetsDir).find((f) => f.endsWith('.js'));
  const bundled = readFileSync(join(assetsDir, jsFile), 'utf8');
  assert.ok(bundled.includes('TOP_LEVEL_COPY'), 'the app-level spark-html copy reaches the bundle');
  assert.ok(!bundled.includes('NESTED_DUPLICATE_COPY'),
    "the companion package's own nested copy must NOT be separately bundled — both must share one module instance");
});

await test('build: component bare imports → import map + external core (prod/dev parity)', async () => {
  const r = makeProject();
  writeFileSync(join(r, 'public', 'components', 'counter.html'),
    '<button onclick="{add}">n {n}</button>\n' +
    '<script>import { store } from "spark-html";\nconst s = store("s", { n: 0 });\nlet n = 0;\nfunction add() { s.n++; }</script>');
  writeFileSync(join(r, 'src', 'main.js'), "import { mount } from 'spark-html';\nexport default mount;\n");
  await build({ root: r, quiet: true });
  const html = readFileSync(join(r, 'dist', 'index.html'), 'utf8');
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(m, 'import map injected into the built page');
  const map = JSON.parse(m[1]).imports;
  assert.ok(map['spark-html'] && map['spark-html'].startsWith('/assets/modules/spark-html@'),
    'spark-html mapped to a version-suffixed copied module');
  assert.ok(existsSync(join(r, 'dist', map['spark-html'].slice(1))), 'core file copied into assets/modules');
  assert.ok(html.indexOf('importmap') < html.indexOf('type="module"'), 'map precedes the first module script');
  assert.ok(html.includes('rel="modulepreload"'), 'mapped core is modulepreloaded');
  // One instance everywhere: the entry bundle must import the SAME mapped URL
  // (external), never inline a second copy of the core next to the mapped one.
  const jsFile = readdirSync(join(r, 'dist', 'assets')).find((f) => f.startsWith('main-') && f.endsWith('.js'));
  const bundled = readFileSync(join(r, 'dist', 'assets', jsFile), 'utf8');
  assert.ok(/["']spark-html["']/.test(bundled), 'core stays external in the entry bundle');
});

await test('build: no bare component imports → no import map, output shape unchanged', async () => {
  const r = makeProject(); // hello.html has no imports; main.js has none either
  await build({ root: r, quiet: true });
  const html = readFileSync(join(r, 'dist', 'index.html'), 'utf8');
  assert.ok(!html.includes('importmap'), 'no map when nothing needs one');
  assert.ok(!existsSync(join(r, 'dist', 'assets', 'modules')), 'no modules dir when nothing needs one');
  assert.ok(!html.includes('diagnose'), 'the dev diagnostics layer never ships in a build');
});

await test('build: components the page is certain to need are preloaded in <head>', async () => {
  const r = makeProject();
  const comp = (name, html) => writeFileSync(join(r, 'public', 'components', name + '.html'), html);
  // hello → inner (always) → leaf (always, absolute path); the rest must NOT
  // be listed: inside a <template>, a path with {…}, a commented-out
  // placeholder, markup inside a <script> string, a file that does not exist.
  comp('hello', '<h1>Hi</h1><div import="components/inner"></div>' +
    '<template if="open"><div import="components/maybe"></div></template>' +
    '<template each="n in list"><template if="n"><div import="components/row"></div></template></template>' +
    '<div import="components/{kind}"></div>' +
    '<!-- <div import="components/commented"></div> -->' +
    '<div import="components/missing"></div>' +
    '<script>let open = false, list = [], kind = "inner"; const s = \'<div import="components/string"></div>\';</script>');
  comp('inner', "<p>inner</p><span import='/components/leaf.html'></span>");
  for (const n of ['leaf', 'maybe', 'row', 'commented', 'string']) comp(n, `<i>${n}</i>`);
  await build({ root: r, quiet: true });
  const html = readFileSync(join(r, 'dist', 'index.html'), 'utf8');
  const links = [...html.matchAll(/<link rel="preload" as="fetch" crossorigin href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(links, ['/components/hello.html', '/components/inner.html', '/components/leaf.html']);
  assert.ok(html.indexOf('rel="preload"') < html.indexOf('<script type="module"'), 'named before the script that needs them');

  // A deploy prefix is part of the URL the runtime will fetch.
  await build({ root: r, base: '/app/', quiet: true });
  const based = readFileSync(join(r, 'dist', 'index.html'), 'utf8');
  assert.ok(based.includes('href="/app/components/hello.html"') && based.includes('href="/app/components/inner.html"'));
  assert.ok(!based.includes('leaf.html"'), 'an absolute path outside the deploy prefix is not ours to preload');

  // Opt out.
  await build({ root: r, preload: false, quiet: true });
  assert.ok(!readFileSync(join(r, 'dist', 'index.html'), 'utf8').includes('rel="preload"'));
});

// ── preview ─────────────────────────────────────────────────────────────
writeFileSync(join(buildRoot, 'dist', 'about.html'), '<h1>about</h1>');
writeFileSync(join(buildRoot, 'dist', '404.html'), '<h1>nope</h1>');
const previewServer = await preview({ root: buildRoot, port: 0, quiet: true });
const P = `http://localhost:${previewServer.port}`;

await test('preview: / serves index.html; /about serves about.html (redirects convention)', async () => {
  assert.ok((await (await fetch(`${P}/`)).text()).includes('import="components/hello"'));
  assert.equal(await (await fetch(`${P}/about`)).text(), '<h1>about</h1>');
});

await test('preview: unknown paths serve 404.html with status 404', async () => {
  const res = await fetch(`${P}/definitely-not-a-page`);
  assert.equal(res.status, 404);
  assert.equal(await res.text(), '<h1>nope</h1>');
});

previewServer.stop(true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
