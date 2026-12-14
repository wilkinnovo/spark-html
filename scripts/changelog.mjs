/**
 * Reads CHANGELOG.md. A section starts at `## <package> <version> (<date>)`
 * and runs to the next `## ` heading.
 *
 *   notesFor('spark-html', '1.10.3')  ->  the section's text, or null
 *
 * Used by scripts/github-release.mjs (the text of a GitHub Release) and by
 * scripts/ecosystem-check.mjs (every package's current version has a section).
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function notesFor(name, version, text = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8')) {
  const lines = text.split('\n');
  const head = `## ${name} ${version}`;
  const start = lines.findIndex((l) => l === head || l.startsWith(head + ' '));
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join('\n').trim();
}
