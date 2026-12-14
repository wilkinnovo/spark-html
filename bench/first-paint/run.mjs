/**
 * First paint, measured so that the number can be trusted.
 *
 * One first-paint sample is noise: the same build has read anywhere from
 * 0.92x to 2.4x vanilla (benchmarks.md). This loads each page many times, in
 * a fresh browser context every time, rotating the order every round, and
 * reports the mean, the spread, and the PAIRED difference to the first page
 * with a 95% confidence interval. A difference whose interval contains 0 is
 * not a difference.
 *
 *   bun bench/first-paint/run.mjs                       vanilla vs this tree
 *   bun bench/first-paint/run.mjs --against 1.10.2      … and the published 1.10.2 (release A/B)
 *   bun bench/first-paint/run.mjs --latency 40          every response 40 ms late (a real network)
 *   bun bench/first-paint/run.mjs --rounds 60           default 30
 *
 * Pages (the krausest benchmark app in bench/krausest/impl, built by this
 * tree's spark-html-bun, next to the benchmark's own vanilla page):
 *   vanilla         js-framework-benchmark's vanillajs, at the pinned commit
 *   spark           this tree, as `spark build` makes it (component files
 *                   preloaded from <head>)
 *   spark-async     the same, with `async` on the page's module script, so
 *                   it runs without waiting for the stylesheets
 *   spark-nopreload this tree, built with `preload: false`
 *   spark-<v>       the published core <v>, same build tool, with --against
 *
 * "ready" is when the page's first button exists in the DOM; first paint is
 * the browser's own first-contentful-paint entry. Headless Chromium paints
 * about two frames after the DOM is there, on every page, so the differences
 * between pages are what to read, not the absolute values or their ratio.
 *
 * Needs bun, network access to GitHub (once, for the benchmark's stylesheet
 * and vanilla page) and to npm with --against. CHROME=/path/to/chrome picks
 * the browser; the default is Playwright's Chromium.
 */
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../..');
const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i < 0 ? dflt : process.argv[i + 1]; };
const ROUNDS = Number(arg('--rounds', 30));
const LATENCY = Number(arg('--latency', 0));
const AGAINST = arg('--against', '');
const WARMUP = 2;

const sh = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) { console.error(`${cmd} ${args.join(' ')} failed in ${cwd}:\n${r.stdout}${r.stderr}`); process.exit(1); }
};

// ── the site: benchmark css + vanilla + one folder per spark build ───────
const work = mkdtempSync(join(tmpdir(), 'spark-fp-'));
const site = join(work, 'site');
const PIN = readFileSync(join(HERE, '../krausest/jfb-pin.txt'), 'utf8').trim();
const RAW = `https://raw.githubusercontent.com/krausest/js-framework-benchmark/${PIN}`;
for (const [from, to] of [
  ['css/currentStyle.css', 'css/currentStyle.css'],
  ['css/main.css', 'css/main.css'],
  ['css/bootstrap/dist/css/bootstrap.min.css', 'css/bootstrap/dist/css/bootstrap.min.css'],
  ['css/bootstrap/dist/fonts/glyphicons-halflings-regular.woff2', 'css/bootstrap/dist/fonts/glyphicons-halflings-regular.woff2'],
  ['frameworks/keyed/vanillajs/index.html', 'vanilla/index.html'],
  ['frameworks/keyed/vanillajs/src/Main.js', 'vanilla/src/Main.js'],
]) {
  const res = await fetch(`${RAW}/${from}`);
  if (!res.ok) { console.error(`could not fetch ${RAW}/${from}: HTTP ${res.status}`); process.exit(1); }
  mkdirSync(dirname(join(site, to)), { recursive: true });
  writeFileSync(join(site, to), Buffer.from(await res.arrayBuffer()));
}

sh('node', [join(ROOT, 'scripts/build-dist.mjs')], ROOT);
function buildSpark(name, core, config) {
  const dir = join(work, 'build-' + name);
  cpSync(join(HERE, '../krausest/impl'), dir, { recursive: true, filter: (p) => !/node_modules|\/dist$/.test(p) });
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  pkg.dependencies['spark-html'] = core;
  pkg.devDependencies = {
    'spark-html-bun': 'file:' + join(ROOT, 'packages/spark-html-bun'),
    'spark-html-devtools': 'file:' + join(ROOT, 'packages/spark-html-devtools'),
  };
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg, null, 2));
  writeFileSync(join(dir, 'spark.config.js'), `export default ${JSON.stringify(config)};\n`);
  sh('bun', ['install', '--no-save'], dir);
  sh('bun', ['x', 'spark', 'build', '--out-dir', 'dist', '--base', `/${name}/`], dir);
  cpSync(join(dir, 'dist'), join(site, name), { recursive: true });
}
const tree = 'file:' + join(ROOT, 'packages/spark');
const pages = ['vanilla', 'spark', 'spark-async', 'spark-nopreload'];
buildSpark('spark', tree, {});
buildSpark('spark-nopreload', tree, { preload: false });
buildSpark('spark-async', tree, {});
const asyncPage = join(site, 'spark-async/index.html');
writeFileSync(asyncPage, readFileSync(asyncPage, 'utf8').replace('<script type="module" src=', '<script type="module" async src='));
// The folder is spark-<v>, not spark@<v>: the name is part of every URL, and
// an escaped "@" in the page URL would no longer match the preload links.
const OLD = `spark-${AGAINST}`;
if (AGAINST) { buildSpark(OLD, AGAINST, {}); pages.push(OLD); }

// ── a static server, every response optionally late ──────────────────────
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  if (LATENCY) await new Promise((r) => setTimeout(r, LATENCY));
  try {
    const body = await readFile(join(site, p));
    res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const origin = `http://localhost:${server.address().port}`;

// ── measure ──────────────────────────────────────────────────────────────
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const samples = Object.fromEntries(pages.map((p) => [p, { paint: [], ready: [] }]));
for (let round = 0; round < ROUNDS + WARMUP; round++) {
  for (let i = 0; i < pages.length; i++) {
    const name = pages[(i + round) % pages.length];
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      const mo = new MutationObserver(() => {
        if (document.getElementById('run')) { window.__ready = performance.now(); mo.disconnect(); }
      });
      mo.observe(document, { childList: true, subtree: true });
    });
    await page.goto(`${origin}/${name}/`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__ready && performance.getEntriesByName('first-contentful-paint').length);
    const m = await page.evaluate(() => ({
      paint: performance.getEntriesByName('first-contentful-paint')[0].startTime,
      ready: window.__ready,
    }));
    if (round >= WARMUP) { samples[name].paint.push(m.paint); samples[name].ready.push(m.ready); }
    await context.close();
  }
}
await browser.close();
server.close();
rmSync(work, { recursive: true, force: true });

// ── report ───────────────────────────────────────────────────────────────
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const ms = (n) => n.toFixed(1).padStart(7);
console.log(`\nFirst paint, ${ROUNDS} cold loads per page, order rotated every round${LATENCY ? `, every response ${LATENCY} ms late` : ''}\n`);
console.log('| page | first paint, mean (sd) | ready, mean | first paint − ' + pages[0] + ' (95% CI) |');
console.log('|---|---|---|---|');
for (const name of pages) {
  const s = samples[name];
  let diff = '';
  if (name !== pages[0]) {
    const d = s.paint.map((v, i) => v - samples[pages[0]].paint[i]);
    const ci = 1.96 * sd(d) / Math.sqrt(d.length);
    diff = `${mean(d) >= 0 ? '+' : ''}${mean(d).toFixed(1)} ms (${(mean(d) - ci).toFixed(1)} … ${(mean(d) + ci).toFixed(1)})`;
  }
  console.log(`| ${name} |${ms(mean(s.paint))} ms (${sd(s.paint).toFixed(1)}) |${ms(mean(s.ready))} ms | ${diff} |`);
}
const paired = (a, b) => {
  const d = samples[a].paint.map((v, i) => v - samples[b].paint[i]);
  const ci = 1.96 * sd(d) / Math.sqrt(d.length);
  return `${a} − ${b}: ${mean(d) >= 0 ? '+' : ''}${mean(d).toFixed(1)} ms (95% CI ${(mean(d) - ci).toFixed(1)} … ${(mean(d) + ci).toFixed(1)})`;
};
console.log('\n' + paired('spark', 'spark-nopreload'));
console.log(paired('spark-async', 'spark'));
if (AGAINST) console.log(paired('spark', OLD));
