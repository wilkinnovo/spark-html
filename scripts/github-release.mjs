/**
 * Creates the GitHub Release for the version a publish workflow just put on
 * npm, with that version's CHANGELOG.md section as its text.
 *
 *   node scripts/github-release.mjs packages/spark-ssr ssr-v
 *
 * The tag is `<prefix><version>` (ssr-v1.7.1) on the commit the workflow ran
 * on. When the workflow was started by pushing that tag, the tag is already
 * there and only the release is added. A release that already exists is left
 * alone, so a re-run is harmless.
 *
 * Needs the `gh` CLI with GH_TOKEN set and `contents: write`. Pass --dry-run
 * to print what would be created.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { notesFor } from './changelog.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => a !== '--dry-run');
const dryRun = process.argv.includes('--dry-run');
const [dir, prefix] = args;
if (!dir || !prefix) {
  console.error('usage: node scripts/github-release.mjs <package dir> <tag prefix> [--dry-run]');
  process.exit(1);
}

const { name, version } = JSON.parse(readFileSync(join(ROOT, dir, 'package.json'), 'utf8'));
const tag = prefix + version;
const notes = notesFor(name, version);
if (notes === null) {
  console.error(`CHANGELOG.md has no "## ${name} ${version} (<date>)" section. Add one, then run this workflow's release job again.`);
  process.exit(1);
}
const body = `${notes}\n\nInstall: \`npm install ${name}@${version}\``;

const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const flags = [
  '--title', `${name} ${version}`,
  // "Latest" on the repository page is the core runtime, not a companion.
  `--latest=${name === 'spark-html' && !version.includes('-')}`,
  ...(version.includes('-') ? ['--prerelease'] : []),
];

if (dryRun) {
  console.log(`gh release create ${tag} ${flags.join(' ')}\n\n${body}`);
  process.exit(0);
}

try {
  gh('release', 'view', tag);
  console.log(`Release ${tag} already exists. Nothing to do.`);
  process.exit(0);
} catch { /* not there yet */ }

const file = join(mkdtempSync(join(tmpdir(), 'release-')), 'notes.md');
writeFileSync(file, body);
gh('release', 'create', tag, '--target', process.env.GITHUB_SHA || 'main', '--notes-file', file, ...flags);
console.log(`Created release ${tag}.`);
