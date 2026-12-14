/**
 * Stops a publish workflow early when npm is too old for trusted publishing
 * (signing in to the registry with the workflow's own identity, no token).
 * npm 11.5.1 is the first version that can; an older one fails at the very
 * end of `npm publish` with an auth error that does not say why.
 */
import { execSync } from 'node:child_process';

const NEED = [11, 5, 1];
const have = execSync('npm --version', { encoding: 'utf8' }).trim();
const parts = have.split('.').map((n) => parseInt(n, 10));
const older = NEED.some((n, i) => parts[i] !== n && parts.slice(0, i).every((p, j) => p === NEED[j]) && parts[i] < n);

if (older) {
  console.error(`npm ${have} cannot do trusted publishing. It needs ${NEED.join('.')} or newer: raise node-version in this workflow, or add a step that runs "npm install -g npm@latest".`);
  process.exit(1);
}
console.log(`npm ${have} can do trusted publishing.`);
