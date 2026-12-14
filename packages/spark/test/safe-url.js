/**
 * A bound URL attribute never carries script.
 *
 * `<a href="{user.site}">` is how every app links to what a user typed, and a
 * stored `javascript:alert(document.cookie)` there runs in the app's origin on
 * one click. The runtime renders such a value empty, in both binding forms
 * (`href="{x}"` and `:href="x"`), for the attributes a browser navigates or
 * loads from. A literal attribute in the markup is the author's own code and
 * is left alone; so is every non-URL attribute.
 */
import './dom-shim.js';
import { body } from './dom-shim.js';
import { strict as assert } from 'node:assert';

const files = {
  '/links.html': `<a class="a" href="{site}">site</a>
<a class="b" :href="site">site</a>
<a class="mix" href="{scheme}alert(1)">mixed</a>
<img class="img" src="{site}">
<form class="f" action="{site}"><button class="btn" formaction="{site}">go</button></form>
<a class="lit" href="javascript:void(0)">author's own</a>
<p class="t" title="{site}">title</p>
<input class="v" value="{site}">
<button class="go" onclick="{next}">next</button>
<script>
  let site = 'javascript:alert(document.cookie)';
  let scheme = 'javascript:';
  let i = 0;
  const all = [' \\tJaVa\\nScRiPt:alert(1)', '\\u0001javascript:alert(1)', 'https://ok.example/x', '/local?javascript:1', 'javascript:alert(2)'];
  function next() { site = all[i++]; }
</script>`,
};
globalThis.fetch = (url) => Promise.resolve(String(url) in files
  ? { ok: true, status: 200, text: async () => files[String(url)] }
  : { ok: false, status: 404, text: async () => '' });

const { mount } = await import('../src/index.js');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log(`  ✅ ${name}`); }
  catch (e) { fail++; console.log(`  ❌ ${name}\n     ${e.message}`); }
}
const tick = () => new Promise((r) => setTimeout(r, 10));
function fire(el, type) {
  const e = { type, target: el };
  (document.__listeners?.[type] || []).forEach((fn) => fn(e));
  let n = el;
  while (n) { e.currentTarget = n; (n._listeners?.[type] || []).forEach((fn) => fn(e)); n = n.parentNode; }
}

console.log('\nsafe urls');

body.innerHTML = '<div import="/links"></div>';
await mount();
await tick();
const q = (sel) => body.querySelector(sel);
const attr = (sel, name) => q(sel).getAttribute(name) ?? '';
const urlAttrs = [['.a', 'href'], ['.b', 'href'], ['.img', 'src'], ['.f', 'action'], ['.btn', 'formaction']];

await test('a stored javascript: URL renders empty in every bound URL attribute', () => {
  for (const [sel, name] of urlAttrs) {
    assert.ok(!/script/i.test(attr(sel, name)), `${sel} ${name} must not carry script (got ${JSON.stringify(attr(sel, name))})`);
  }
  assert.ok(!/script/i.test(attr('.mix', 'href')), 'a scheme assembled from parts is caught on the whole value');
});

await test('a literal attribute and a non-URL attribute are left alone', () => {
  assert.equal(attr('.lit', 'href'), 'javascript:void(0)', "the author's own markup is not rewritten");
  assert.equal(attr('.t', 'title'), 'javascript:alert(document.cookie)', 'title is text, not a URL');
  assert.equal(attr('.v', 'value'), 'javascript:alert(document.cookie)', 'an input may show the text');
});

await test('the obfuscations a browser forgives are caught; real URLs pass; it stays reactive', async () => {
  for (const want of ['', '', 'https://ok.example/x', '/local?javascript:1', '']) {
    fire(q('.go'), 'click');
    await tick();
    for (const [sel, name] of urlAttrs) assert.equal(attr(sel, name), want, `${sel} ${name}`);
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
