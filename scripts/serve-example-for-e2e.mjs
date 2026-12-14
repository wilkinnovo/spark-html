/**
 * Start one of the real example apps (examples/tabtube, spark-chat,
 * spark-share) for e2e/examples.spec.js, the way its README says to run it:
 * the spark-ssr dev server, which creates and seeds the database on first
 * start. Keeps running until killed.
 *
 *   bun scripts/serve-example-for-e2e.mjs <example> [port]
 *
 * The app runs from a copy, so a run always starts from the seed data and
 * never touches a dev.db or uploads/ a developer has in the example folder.
 * The copy sits inside the repo and links the example's own node_modules,
 * which are workspace links: the app runs on the packages in this tree.
 */
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NAME = process.argv[2];
const PORT = Number(process.argv[3]) || 5200;
const src = join(ROOT, 'examples', NAME || '');

if (!NAME || !existsSync(join(src, 'pages'))) {
  console.error('Usage: bun scripts/serve-example-for-e2e.mjs <example> [port]   (an examples/ folder with pages/)');
  process.exit(1);
}
if (!existsSync(join(src, 'node_modules'))) {
  console.error(`examples/${NAME}/node_modules is missing. Run "bun install" at the repo root first.`);
  process.exit(1);
}

const tmp = mkdtempSync(join(ROOT, 'tmp-e2e-app-'));
const LOCAL = new Set(['node_modules', 'dev.db', 'dev.db-shm', 'dev.db-wal', 'uploads', 'dist', '.spark']);
cpSync(src, tmp, { recursive: true, filter: (p) => !LOCAL.has(p.slice(src.length + 1).split('/')[0]) });
symlinkSync(join(src, 'node_modules'), join(tmp, 'node_modules'), 'dir');

const server = spawn('bun', [join(ROOT, 'packages/spark-ssr/bin/cli.js'), '--port', String(PORT)], {
  cwd: tmp,
  stdio: ['ignore', 'inherit', 'inherit'],
});
server.on('exit', (code) => {
  rmSync(tmp, { recursive: true, force: true });
  process.exit(code ?? 0);
});

function shutdown() {
  server.kill('SIGTERM');
  setTimeout(() => { rmSync(tmp, { recursive: true, force: true }); process.exit(0); }, 500);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

await new Promise(() => {});
