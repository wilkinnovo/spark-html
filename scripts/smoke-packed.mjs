/**
 * Every package's own test suites, run against the PACKED tarballs: the
 * files npm would publish, not the working tree.
 *
 * `npm test` runs each suite in the workspace, where a companion reaches the
 * core through a workspace link and every file on disk is there to import.
 * A user gets something else: only what `files` in package.json lists, and
 * `spark-html` as its minified dist bundle with internal property names
 * mangled. Companions read some of those internals (`__sparkScope`,
 * `__sparkImportPath`, …), and most have not been re-released since July, so
 * a core change can break one without any workspace test noticing.
 *
 * What this does:
 *   1. rebuilds the core's dist and fails if the committed dist differs
 *      (a stale dist is what the website, the examples and every companion
 *      test would otherwise run);
 *   2. `npm pack`s every package and unpacks the tarballs side by side in a
 *      temp folder laid out like packages/, with each package's
 *      dependencies linked: a workspace dependency to the unpacked tarball,
 *      a third-party one to the installed copy;
 *   3. copies each package's test/ folder in (tests are not published) and
 *      runs the suites that the root `npm test` chain runs for it. Fuzzers
 *      run 100 scenarios; doctor.js is skipped (it builds its own installs).
 *
 *   node scripts/smoke-packed.mjs            all packages
 *   node scripts/smoke-packed.mjs spark-ssr  only suites of the named packages
 */
import { spawnSync } from 'node:child_process';
import {
  cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv.slice(2);
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opts });
const fail = (msg) => { console.error(`\n❌ smoke-packed: ${msg}\n`); process.exit(1); };

// ── 1. dist is what the source builds ────────────────────────────────────
const distFiles = ['packages/spark/dist/spark.js', 'packages/spark/dist/overlay.js'];
const committed = distFiles.map((f) => readFileSync(join(ROOT, f), 'utf8'));
const built = run('node', [join(ROOT, 'scripts/build-dist.mjs')]);
if (built.status !== 0) fail(`build-dist failed:\n${built.stderr}`);
distFiles.forEach((f, i) => {
  if (readFileSync(join(ROOT, f), 'utf8') !== committed[i]) {
    fail(`${f} was out of date with packages/spark/src (it has been rebuilt just now). Commit the rebuilt file: the website, the examples and the companion tests all run the dist, not the source.`);
  }
});

// ── 2. pack and unpack ───────────────────────────────────────────────────
const dirs = readdirSync(join(ROOT, 'packages')).filter((d) => existsSync(join(ROOT, 'packages', d, 'package.json'))).sort();
const nameToDir = Object.fromEntries(dirs.map((d) => [JSON.parse(readFileSync(join(ROOT, 'packages', d, 'package.json'), 'utf8')).name, d]));
const tmp = mkdtempSync(join(tmpdir(), 'spark-packed-'));
const out = join(tmp, 'packages');
mkdirSync(out);
// A few suites read the repository around their package (the docs page a
// message is pinned to, the scripts folder). Those are not published files,
// so they are linked in as they are.
for (const entry of readdirSync(ROOT)) {
  if (entry !== 'packages' && entry !== 'node_modules' && !entry.startsWith('.') && !entry.startsWith('tmp-')) {
    symlinkSync(join(ROOT, entry), join(tmp, entry));
  }
}

for (const d of dirs) {
  const src = join(ROOT, 'packages', d);
  const packed = run('npm', ['pack', '--silent', '--ignore-scripts', '--pack-destination', tmp], { cwd: src });
  if (packed.status !== 0) fail(`npm pack failed in packages/${d}:\n${packed.stderr}`);
  const tgz = join(tmp, packed.stdout.trim().split('\n').pop());
  mkdirSync(join(out, d));
  const x = run('tar', ['-xzf', tgz, '-C', join(out, d), '--strip-components=1']);
  if (x.status !== 0) fail(`could not unpack ${tgz}:\n${x.stderr}`);
  // Tests are not published; bring them in next to the packed files.
  if (existsSync(join(src, 'test'))) cpSync(join(src, 'test'), join(out, d, 'test'), { recursive: true });
}

// Dependencies: what the workspace install linked for each package, with
// every workspace package pointed at its unpacked tarball instead.
function linkDeps(from, to) {
  if (!existsSync(from)) return;
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from)) {
    if (entry === '.bin' || entry === '.cache') continue;
    if (entry.startsWith('@')) { linkDeps(join(from, entry), join(to, entry)); continue; }
    const name = from.endsWith('node_modules') ? entry : `${from.split('/').pop()}/${entry}`;
    const target = nameToDir[name] ? join(out, nameToDir[name]) : realpathSync(join(from, entry));
    symlinkSync(target, join(to, entry), lstatSync(target).isDirectory() ? 'dir' : 'file');
  }
}
for (const d of dirs) linkDeps(join(ROOT, 'packages', d, 'node_modules'), join(out, d, 'node_modules'));

// ── 3. the suites the root chain runs, per package ───────────────────────
const chain = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts.test;
const bunChain = readFileSync(join(ROOT, 'scripts/test-bun.mjs'), 'utf8');
const suites = [
  ...[...chain.matchAll(/node (packages\/[\w.\/-]+\.js)((?: \d+)*)/g)].map((m) => ['node', m[1], m[2].trim().split(' ').filter(Boolean)]),
  ...[...bunChain.matchAll(/'(packages\/[\w.\/-]+\.js)'/g)].map((m) => ['bun', m[1], []]),
];

// Suites that read the repository around the package, not the package.
const SKIP = {
  'packages/spark/test/doctor.js': 'runs the CLI against fixture installs it builds itself',
};

let ran = 0;
const failed = [];
for (const [runner, file, args] of suites) {
  const dir = file.split('/')[1];
  const name = Object.keys(nameToDir).find((n) => nameToDir[n] === dir);
  if (only.length && !only.includes(name) && !only.includes(dir)) continue;
  if (SKIP[file]) continue;
  // Fuzzers: a short run is enough to prove the packed build behaves.
  const a = /fuzz2?\.js$/.test(file) ? ['100'] : args;
  const r = run(runner, [join(out, file.slice('packages/'.length)), ...a], { cwd: join(out, dir) });
  ran++;
  if (r.status === 0) { console.log(`  ✅ ${file}`); continue; }
  failed.push(file);
  console.log(`  ❌ ${file}\n${(r.stdout + r.stderr).split('\n').slice(-25).join('\n')}`);
}

rmSync(tmp, { recursive: true, force: true });
if (failed.length) fail(`${failed.length} of ${ran} suites fail against the packed packages:\n  ${failed.join('\n  ')}\nA suite that passes in the workspace and fails here means a published file is missing from "files", or a companion reads something the built core no longer has.`);
console.log(`\n✅ smoke-packed: ${ran} suites pass against the packed tarballs of ${dirs.length} packages`);
