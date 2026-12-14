/**
 * A cross-origin import must never hold back the page around it.
 *
 * Before 1.10.1 a component was only placed once EVERY import nested in it
 * had resolved, so one slow or unreachable CDN left the whole route cloaked:
 * the spark-html.dev home page (one jsdelivr import) stayed blank after a
 * client-side navigation for as long as the CDN took, forever when it hung.
 *
 * The rule now: an import from another server (http:// or https://) is not
 * awaited. Its placeholder waits in place; when the fetch lands the host
 * boots there, with its props, and stays reactive. Same-origin imports and
 * the prerenderer still wait, so nothing else changes.
 */
import './dom-shim.js';
import { body, parseHTML } from './dom-shim.js';
import { strict as assert } from 'node:assert';

const REMOTE = 'https://cdn.test/remote-card.html';
let release; // resolves the pending remote fetch
let remoteCalls = 0;
const files = {
  '/page.html': `<h1 class="t">{title}</h1>
<div import="${REMOTE}" label="{title}"></div>
<button class="go" onclick="{rename}">go</button>
<script>
  let title = 'home';
  function rename() { title = 'renamed'; }
</script>`,
  '/local.html': '<p class="local">local</p>',
};
const remoteSrc = '<p class="remote">{label}</p><script>export let label = "none";</script>';
globalThis.fetch = (url) => {
  url = String(url);
  if (url === REMOTE) {
    remoteCalls++;
    return new Promise((r) => { release = () => r({ ok: true, status: 200, text: async () => remoteSrc }); });
  }
  return Promise.resolve(url in files
    ? { ok: true, status: 200, text: async () => files[url] }
    : { ok: false, status: 404, text: async () => '' });
};

const { mount } = await import('../src/index.js');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log(`  ✅ ${name}`); }
  catch (e) { fail++; console.log(`  ❌ ${name}\n     ${e.message}`); }
}
const tick = () => new Promise((r) => setTimeout(r, 10));
const within = (p, ms) => Promise.race([p.then(() => true), new Promise((r) => setTimeout(() => r(false), ms))]);
function fire(el, type) {
  const e = { type, target: el };
  (document.__listeners?.[type] || []).forEach((fn) => fn(e));
  let n = el;
  while (n) { e.currentTarget = n; (n._listeners?.[type] || []).forEach((fn) => fn(e)); n = n.parentNode; }
}

console.log('\nremote imports');

await test('a pending cross-origin import does not hold back its parent', async () => {
  body.childNodes = [];
  parseHTML('<div import="/page"></div>', body);
  assert.equal(await within(mount(), 200), true, 'mount() waited on the remote import');
  await tick();
  assert.equal(remoteCalls, 1);
  assert.equal(body.querySelector('.t').textContent, 'home', 'the parent rendered');
  assert.equal(body.querySelector('.remote'), null);
  assert.ok(body.querySelector('[import]'), 'the placeholder waits in place');
});

await test('when the fetch lands the host boots in place with its props', async () => {
  release();
  await tick(); await tick();
  assert.equal(body.querySelector('[import]'), null, 'placeholder replaced');
  assert.equal(body.querySelector('.remote').textContent, 'home');
});

await test('the late host stays reactive to its parent', async () => {
  fire(body.querySelector('.go'), 'click');
  await tick();
  assert.equal(body.querySelector('.t').textContent, 'renamed');
  assert.equal(body.querySelector('.remote').textContent, 'renamed');
});

await test('a top-level cross-origin import does not hold back its siblings', async () => {
  body.childNodes = [];
  parseHTML(`<div import="/local"></div><div import="${REMOTE}" label="top"></div>`, body);
  assert.equal(await within(mount(), 200), true, 'mount() waited on the remote import');
  assert.equal(body.querySelector('.local').textContent, 'local');
  release();
  await tick(); await tick();
  assert.equal(body.querySelector('.remote').textContent, 'top');
});

await test('a remote import that lands before mount() finishes boots once', async () => {
  body.childNodes = [];
  parseHTML(`<div import="${REMOTE}" label="early"></div>`, body);
  const done = mount();
  release();
  await done; await tick();
  assert.equal(body.querySelectorAll('.remote').length, 1);
  assert.equal(body.querySelector('.remote').textContent, 'early');
});

await test('the prerenderer still waits, so the built HTML is complete', async () => {
  globalThis.__SPARK_PRERENDER__ = true;
  try {
    body.childNodes = [];
    parseHTML('<div import="/page"></div>', body);
    const done = mount(body, { quiet: true });
    assert.equal(await within(done, 60), false, 'prerender did not wait for the remote import');
    release();
    await done; await tick();
    assert.equal(body.querySelector('.remote').textContent, 'home');
  } finally { delete globalThis.__SPARK_PRERENDER__; }
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
