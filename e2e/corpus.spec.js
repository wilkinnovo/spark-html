// The 1.9 corpus: every defect found in the 1.9 audit, as a permanent
// real-browser test. Each fixture under fixtures/corpus-1.9/<id>/ is a tiny
// app plus an index.html that mounts it, drives it, and records what the
// page shows (window.__r) next to what the docs promise (window.__r.expected).
// They run in real Chrome against a bundle of packages/spark/src built here,
// because many of them need what the DOM shim cannot give: real globals
// (window.name, element ids, location), detach/re-attach, CSS, timing.
import { test, expect } from '@playwright/test';
import http from 'node:http';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { build } from 'esbuild';

// Playwright loads specs as CommonJS here (no "type": "module" at the root).
const CASES = join(__dirname, 'fixtures', 'corpus-1.9');
const SRC = join(__dirname, '..', 'packages', 'spark', 'src');

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sub = (got, exp) => Object.keys(exp).every((k) => eq(got[k], exp[k]));
// How each case decides PASS. got = window.__r without .expected; logs = console + page errors.
const judge = {
  'a1-fast-global-name': (g, e) => eq(g.after, e), 'a2-fast-global-element-id': (g, e) => eq(g.after, e), 'a3-fast-global-status': (g, e) => eq(g.after, e),
  'b1-nested-local-shadows-event': (g, e) => eq(g.after, e), 'b2-nested-local-shadows-global': (g, e) => eq(g.after, e),
  'c1-regex-slashes-break-depth': (g, e) => eq([g.before, g.after], e), 'c2-regex-unbalanced-brace': (g, e) => eq([g.before, g.after], e),
  'h1-child-loop-stale-after-parent-deep-mutation': (g, e) => eq(g.after, e),
  'h2-writes-while-detached-dropped': (g, e) => eq(g.afterNextWrite, e),
  'h3-props-builtin-stale': (g, e) => eq(g.after, e), 'h4-reactive-statement-order': (g, e) => sub(g, e),
  'h5-same-basename-style-collision': (g, e) => sub(g, e), 'h6-await-misses-dep-in-mixed-pass': (g, e) => eq(g.after, e),
  'h7-nested-each-inner-row-mutation': (g, e) => eq(g.after, e), 'h8-mixed-interpolated-prop': (g, e) => eq(g.after, e),
  'h9-reactive-prop-branch-deps-frozen': (g, e) => eq([g.t0, g.t1, g.t2], e), 'h10-reactive-prop-nested-in-wrapper': (g, e) => eq(g.after, e),
  'h11-loop-prop-clobbered-on-full-pass': (g, e) => eq(g.after, e), 'h12-loop-prop-after-item-replacement': (g, e) => eq(g.after, e),
  'h13-loop-prop-positional-reuse': (g, e) => eq(g.after, e), 'h14-slot-content-updates': (g, e) => eq(g.after, e),
  'h15-import-inside-slot-content': (g, e) => sub(g, e), 'h16-reactive-prop-overrides-private-let': (g, e) => sub(g, e),
  'h17-placeholder-class-interpolation': (g, e) => sub(g, e), 'h18-native-name-ancestor': (g, e) => sub(g, e),
  'h19-await-in-reused-row': (g, e) => eq(g.after, e), 'h20-if-in-reused-row': (g, e) => eq(g.after, e),
  'h21-await-derived-object-no-churn': (g, e) => sub(g, e), 'h22-await-on-derived-primitive-from-store': (g, e) => sub(g, e),
  'h23-slot-content-in-loop-row': (g, e) => sub(g, e), 'h24-import-in-if-block-prop-updates': (g, e) => sub(g, e),
  'h25-function-then-iife': (g, e) => eq(g.rendered, e), 'h26-two-functions-one-line': (g, e) => eq(g.rendered, e),
  'h27-nested-each-outer-var': (g, e) => sub(g, e),
  'hd-store-initial-swallowed': (g, e) => sub(g, e),
  'he-write-during-render': (g) => typeof g.rendersIn300ms === 'number', // PASS = the page survived (no freeze)
  'hf-reactive-reruns-on-unrelated-store-write': (g, e) => sub(g, e), 'hg-await-on-store-dep': (g, e) => eq(g.after, e),
  'hh-starting-style-not-scoped': (g) => /@starting-style \{ ?\[name="c"\] \.x/.test(g.css || ''),
  'hi-store-delete-and-map-values': (g, e) => sub(g, e), 'hk-dollar-key-object-literal': (g, e) => eq(g.rendered, e),
  'hm-scriptless-props-builtin': (g, e) => g.scripted === e && g.scriptless === e,
  'hn-pending-prop-literal-brace-string': (g, e) => sub(g, e), 'hp-docs-props-example-name-attr': (g, e) => eq(g.rendered, e),
  'hs-each-on-plain-element': () => null, 'ht-top-level-await-no-import': (g, e) => eq(g.rendered, e),
  'ov-dev-overlay': (g, e) => sub(g, e),
  'h28-function-hoisting': (g, e) => eq(g.rendered, e),
  'hy-hydrate-slow-parent-child-prop': (g, e) => sub(g, e),
  // 1.9.1: an ownerless placeholder (server-rendered island, top-level static JSON) reads its attribute text as the value.
  // 1.9.1: a child's render before its owner has delivered props is provisional — right DOM, and no error lines.
  'hx-child-renders-before-owner-props': (g, e, logs) => sub(g, e) && !/\[spark\] (Error|Syntax)/.test(logs),
  'hz-ownerless-server-props': (g, e, logs) => sub(g, e) && !/\[spark\] (Error|Syntax)/.test(logs),
  // PASS = loud: the inert attribute is named in a warning (the runtime never implemented @event).
  'at-click-shorthand-is-inert': (g, e, logs) => /does nothing/.test(logs),
};
// 1.9 turns the docs' own `name="Ada Lovelace"` Props example from a silent
// drop into a named warning (`name` is the component identity attribute).
judge['hp-docs-props-example-name-attr'] = (g, e, logs) => /name is reserved/.test(logs);
// The dev overlay must also load when the bundle is served from a rebuilt-CDN
// layout (verified against esm.sh with 1.9.0-rc.1: es2022/overlay.js is a
// 404 there, dist/overlay.js exists).
judge['ov-dev-overlay-cdn-layout'] = judge['ov-dev-overlay'];

// Documented limits (docs → Limits). These are asserted to STILL FAIL, so the
// day one of them starts passing nobody misses it: delete its Limits row and
// move it out of this list in the same PR.
const KNOWN_LIMITS = {
  'h5-same-basename-style-collision': 'two components with the same file basename share one style scope',
  'hf-reactive-reruns-on-unrelated-store-write': '$: statements re-run on any store write (coarse store updates)',
  'hi-store-delete-and-map-values': 'store `delete` and objects held inside a Map are not reactive',
  'hn-pending-prop-literal-brace-string': 'a script sees prop defaults, not the passed values, while it runs',
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
let server, port;
test.beforeAll(async () => {
  const out = await build({ entryPoints: { spark: join(SRC, 'index.js'), overlay: join(SRC, 'overlay.js') }, bundle: true, format: 'esm', write: false, outdir: 'out' });
  const bundles = Object.fromEntries(out.outputFiles.map((f) => ['/' + f.path.split(/[\\/]/).pop(), f.text]));
  server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (bundles[url]) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(bundles[url]); }
    // The layout of a CDN that rebuilds the package (esm.sh): the bundle under
    // /<pkg>/es2022/, NO overlay beside it, the package's own file at /<pkg>/dist/.
    if (url === '/cdn/pkg/es2022/spark.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(bundles['/spark.js']); }
    if (url === '/cdn/pkg/dist/overlay.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(bundles['/overlay.js']); }
    let file = join(CASES, url);
    if (!file.startsWith(CASES)) { res.writeHead(403); return res.end(); }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'text/plain' });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
test.afterAll(() => server?.close());

for (const name of readdirSync(CASES).filter((d) => existsSync(join(CASES, d, 'index.html'))).sort()) {
  test(name, async ({ page }) => {
    const logs = [];
    page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
    page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
    await page.goto(`http://127.0.0.1:${port}/${name}/`);
    await page.waitForFunction(() => window.__done === true, null, { timeout: 8000 });
    const { expected, ...got } = await page.evaluate(() => window.__r);
    const verdict = judge[name] ? judge[name](got, expected, logs.join('\n')) : null;
    test.skip(verdict === null, 'documents an output shape only (no expectation)');
    const ok = !!verdict;
    if (KNOWN_LIMITS[name]) {
      expect(ok, `"${name}" is a documented limit (${KNOWN_LIMITS[name]}) and is expected to fail. It passes now — delete its Limits row and move it out of KNOWN_LIMITS.`).toBe(false);
    } else {
      expect(ok, JSON.stringify({ got, expected, logs }, null, 1)).toBe(true);
    }
  });
}
