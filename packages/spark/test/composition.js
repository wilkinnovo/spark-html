/**
 * Tests for slots (default + named + fallback, parent-scoped & reactive)
 * and deep reactivity (in-place array/object mutation).
 */
import './dom-shim.js';
import { body, parseHTML } from './dom-shim.js';
import { strict as assert } from 'node:assert';

const { mount, component } = await import('../src/index.js');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log(`  ✅ ${name}`); }
  catch (e) { fail++; console.log(`  ❌ ${name}\n     ${e.message}`); }
}
const tick = () => new Promise((r) => setTimeout(r, 5));
function fire(el, type) {
  const e = { type, target: el };
  (document.__listeners?.[type] || []).forEach((fn) => fn(e)); // capture-phase delegates
  let n = el;
  while (n) { e.currentTarget = n; (n._listeners?.[type] || []).forEach((fn) => fn(e)); n = n.parentNode; }
}

// ── a reusable wrapper component with default + named slots + fallback ──
component('card', `
<div class="card">
  <header class="hd"><slot name="title">Untitled</slot></header>
  <div class="body"><slot>nothing here</slot></div>
</div>
`);

// ── a page that fills the card's slots with parent-scoped content ──
component('cardpage', `
<div import="card">
  <span slot="title">{heading}</span>
  <p class="content">Count is {count}</p>
  <button class="inc" onclick="{inc}">+</button>
</div>
<div import="card"></div>
<script>
  let heading = 'Hello';
  let count = 0;
  function inc() { count++; }
</script>
`);

// ── deep reactivity ──
component('deeptest', `
<p class="len">{items.length}</p>
<p class="first">{items[0].n}</p>
<button class="push" onclick="{add}">add</button>
<button class="bump" onclick="{bump}">bump</button>
<script>
  let items = [{ n: 1 }];
  function add() { items.push({ n: items.length + 1 }); }
  function bump() { items[0].n = 99; }
</script>
`);

// ── regression: a script ending in a // line comment must still parse ──
// (the with(){} wrapper's closing brace must not be swallowed by the comment)
component('trailingcomment', `
<p class="tc">{msg}</p>
<script>
  let msg = 'parsed';
  function noop() { msg = 'changed'; } // trailing line comment with no newline
</script>`);

// ── regression: a SCRIPT-LESS component still renders its props ──
// (pure-UI components "render what they receive"; the no-script boot path
// used to install an empty scope and drop the props on the floor)
component('purecard', `<p class="pc">{label}</p>`);

// ── regression: an HTML comment mentioning <script> must not start an
// extraction that swallows the markup up to the real </script> ──
component('commented', `
<!-- prose that mentions <script> tags and even </script> in passing -->
<p class="cm">{msg}</p>
<script>
  let msg = 'intact';
</script>`);

// ── regression: a TOP-LEVEL (non-loop) import prop reading its OWN
// enclosing component's state must evaluate, not render literal braces.
// resolveImports() resolves the whole tree before any bootComponent() runs,
// so at the moment this prop is first read there's no scope yet to read
// `author` from — the fix retries once the parent (here: `navhost`) boots.
component('navchild', `<a class="brand">{blog}</a>`);

// ── regression: a server-baked '∅' prop (spark-ssr/spark-prerender's
// escape for a real empty STRING) must coerce to '', not boolean true.
// coerce() alone can't tell a bare attribute (<div import x>, HTML's
// "present with no value" convention == true) from one explicitly set to
// '' (a value a {expr} legitimately evaluated to) — both attributes read
// back identically as ''. The escape breaks that tie.
component('emptypropcard', `<p class="epc">{typeof label}:{JSON.stringify(label)}</p>`);
component('navhost', `
<div import="navchild" blog="{author.name}"></div>
<script>
  let author = { name: 'Ada' };
</script>`);

// ── regression: a whole-value `{expr}` import prop (no surrounding literal
// text) must preserve its REAL evaluated type. `items="{rows}"` used to
// always round-trip through interpolate()'s String(v) + coerce()'s
// JSON.parse — for an array of OBJECTS that produces the useless
// "[object Object],[object Object],…" (each element's own toString, joined
// by Array.prototype.toString's commas), and for a function, its own
// source text. A mixed literal+expr template (`class="on-{name}"`) still
// goes through the string path, unaffected.
component('listchild', `
<p class="count">{typeof rows}:{Array.isArray(rows)}:{rows.length}</p>
<p class="cbtype">{typeof onpick}</p>
<button class="fire" onclick="{onpick(rows[0])}">fire</button>
`);
component('listhost', `
<div import="listchild" rows="{items}" onpick="{handlePick}"></div>
<p class="picked">{picked}</p>
<script>
  let items = [{ n: 1 }, { n: 2 }];
  let picked = '';
  function handlePick(row) { picked = 'n=' + row.n; }
</script>`);

parseHTML('<div import="cardpage"></div><div import="deeptest"></div><div import="trailingcomment"></div><div import="purecard" label="From props"></div><div import="commented"></div><div import="navhost"></div><div import="emptypropcard" label="∅"></div><div import="listhost"></div>', body);
await mount();
await tick();

console.log('\nslots');
await test('default slot content renders (in parent scope)', () => {
  const content = body.querySelector('[name="cardpage"] .content');
  assert.ok(content, 'projected content should exist inside the card');
  assert.equal(content.childNodes[0].textContent, 'Count is 0');
});
await test('named slot content renders', () => {
  const hd = body.querySelectorAll('[name="cardpage"] .hd')[0];
  assert.equal(hd.textContent.trim(), 'Hello');
});
await test('fallback content shows when a slot is not filled', () => {
  // second card has no provided content → fallbacks
  const cards = body.querySelectorAll('[name="cardpage"] [name="card"]');
  assert.equal(cards.length, 2);
  const empty = cards[1];
  assert.equal(empty.querySelector('.body').textContent.trim(), 'nothing here');
  assert.equal(empty.querySelector('.hd').textContent.trim(), 'Untitled');
});
await test('slot handler runs in parent scope and re-renders slot content', async () => {
  fire(body.querySelector('[name="cardpage"] .inc'), 'click');
  await tick();
  const content = body.querySelector('[name="cardpage"] .content');
  assert.equal(content.childNodes[0].textContent, 'Count is 1');
});

console.log('\ndeep reactivity');
await test('initial values', () => {
  assert.equal(body.querySelector('[name="deeptest"] .len').textContent, '1');
  assert.equal(body.querySelector('[name="deeptest"] .first').textContent, '1');
});
await test('array.push() re-renders without replacing the array', async () => {
  fire(body.querySelector('[name="deeptest"] .push'), 'click');
  await tick();
  assert.equal(body.querySelector('[name="deeptest"] .len').textContent, '2');
});
await test('nested object property mutation re-renders', async () => {
  fire(body.querySelector('[name="deeptest"] .bump'), 'click');
  await tick();
  assert.equal(body.querySelector('[name="deeptest"] .first').textContent, '99');
});

console.log('\nrobustness');
await test('script ending in a // comment still parses and renders', () => {
  const el = body.querySelector('[name="trailingcomment"] .tc');
  assert.equal(el.textContent, 'parsed');
});
await test('a script-less component renders its props (props ARE its scope)', () => {
  const el = body.querySelector('[name="purecard"] .pc');
  assert.equal(el.textContent, 'From props');
});
await test('a "∅"-escaped prop coerces to an empty string, not boolean true', () => {
  const el = body.querySelector('[name="emptypropcard"] .epc');
  assert.equal(el.textContent, 'string:""', 'a real empty string, not the bare-attribute true');
});
await test('a comment mentioning <script> never swallows markup', () => {
  // (the dom-shim drops comment nodes at parse time, so only the markup
  // integrity is assertable here — spark-ssr's suite covers survival)
  const host = body.querySelector('[name="commented"]');
  assert.equal(host.querySelector('.cm').textContent, 'intact', 'script extracted, markup kept');
});
await test('a top-level import prop reading its own component\'s state evaluates', () => {
  const el = body.querySelector('[name="navhost"] [name="navchild"] .brand');
  assert.equal(el.textContent, 'Ada', 'must not render the literal "{author.name}"');
});
await test('a whole-value {expr} prop passes a real array, not its stringified toString()', () => {
  const el = body.querySelector('[name="listhost"] [name="listchild"] .count');
  assert.equal(el.textContent, 'object:true:2', 'rows must stay a real array, not "[object Object],[object Object]"');
});
await test('a whole-value {expr} prop passes a real function, not its source text', async () => {
  const host = body.querySelector('[name="listhost"] [name="listchild"]');
  assert.equal(host.querySelector('.cbtype').textContent, 'function', 'onpick must stay callable, not a string of its own source');
  fire(host.querySelector('.fire'), 'click');
  await tick();
  assert.equal(body.querySelector('[name="listhost"] .picked').textContent, 'n=1', 'the real callback ran against the real row');
});

// ── reactive props: a whole-value {expr} prop re-evaluates when the
// parent's scope key changes (M2.1) ──────────────────────────────────
component('reactchild', `
<p class="msg">{msg}</p>
`);
component('reactparenthost', `
<div import="reactchild" msg="{label}"></div>
<div import="reactchild" msg="{staticVal}"></div>
<button class="update" onclick="{update}">change</button>
<script>
  let label = 'initial';
  let staticVal = 'fixed';
  function update() { label = 'updated'; }
</script>
`);

parseHTML('<div import="reactparenthost"></div>', body);
await mount();
await tick();

console.log('\nreactive props');
await test('initial prop value renders', () => {
  const msgs = body.querySelectorAll('[name="reactparenthost"] [name="reactchild"] .msg');
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].textContent, 'initial');
  assert.equal(msgs[1].textContent, 'fixed');
});
await test('changing parent state re-evaluates the {expr} prop and updates child', async () => {
  const msgs = body.querySelectorAll('[name="reactparenthost"] [name="reactchild"] .msg');
  fire(body.querySelector('[name="reactparenthost"] .update'), 'click');
  await tick();
  const updated = body.querySelectorAll('[name="reactparenthost"] [name="reactchild"] .msg');
  assert.equal(updated[0].textContent, 'updated', 'reactive prop re-evaluated and child re-rendered');
  assert.equal(updated[1].textContent, 'fixed', 'unrelated prop unchanged');
});
await test('another write to the same parent key re-evaluates again', async () => {
  body.querySelector('[name="reactparenthost"]').__sparkScope.label = 'second';
  await tick();
  const msgs = body.querySelectorAll('[name="reactparenthost"] [name="reactchild"] .msg');
  assert.equal(msgs[0].textContent, 'second');
});

// ── props are visible while the child's script runs (1.10) ──────────────
// `let total = items.length` at the top of a script used to see the default:
// props were applied after the script had run once. Every way a child can be
// placed has to agree, an owner that is still importing included.
component('snapkid', `<i class="snap">{total}|{label}|{seen}|{items.length}</i>
<script>
  export let items = [];
  export let label = 'none';
  export let unset;
  let total = items.length;
  let seen = typeof unset + ':' + props.extra;
</script>`);
component('snap-static', `<div import="snapkid" items="{list}" label="{name}" unset="{name}" extra="{name}"></div>
<script> let list = [1, 2, 3]; let name = 'A'; </script>`);
component('snap-literal', `<div import="snapkid" items='[1,2]' label="lit" unset="u" extra="e"></div>`);
component('snap-each', `<template each="g in groups"><div import="snapkid" items="{g.items}" label="{g.n}" unset="{g.n}" extra="{g.n}"></div></template>
<script> let groups = [{ n: 'x', items: [1] }, { n: 'y', items: [1, 2] }]; </script>`);
component('snap-if', `<template if="on"><div import="snapkid" items="{list}" label="{name}" unset="{name}" extra="{name}"></div></template>
<script> let list = [1, 2, 3, 4]; let name = 'I'; let on = true; </script>`);
component('snap-async', `<div import="snapkid" items="{list}" label="{name}" unset="{name}" extra="{name}"></div>
<script>
  const m = await new Promise((r) => setTimeout(() => r({ v: 5 }), 10));
  let list = [1, 2, 3, 4, m.v]; let name = 'S';
</script>`);
component('snap-nested', `<div import="snap-async"></div>`);
component('snap-default', `<div import="snapkid"></div>`);
component('snap-private', `<div import="privkid" secret="{v}" open="{v}"></div><script> let v = 'passed'; </script>`);
component('privkid', `<i class="priv">{secret}|{open}|{copy}</i>
<script>
  let secret = 'private';
  export let open = 'default';
  let copy = secret + '/' + open;
</script>`);
const snaps = async (name) => {
  body.innerHTML = `<div import="${name}"></div>`;
  await mount(body);
  await new Promise((r) => setTimeout(r, 60));
  return [...body.querySelectorAll('.snap, .priv')].map((e) => e.textContent).join(' ');
};
await test('a script sees its props: placeholder beside state', async () => {
  assert.equal(await snaps('snap-static'), '3|A|string:A|3');
});
await test('a script sees its props: literal attributes', async () => {
  assert.equal(await snaps('snap-literal'), '2|lit|string:e|2');
});
await test('a script sees its props: inside an each row', async () => {
  assert.equal(await snaps('snap-each'), '1|x|string:x|1 2|y|string:y|2');
});
await test('a script sees its props: inside an if block', async () => {
  assert.equal(await snaps('snap-if'), '4|I|string:I|4');
});
await test('a script sees its props: an owner whose script is still awaiting', async () => {
  assert.equal(await snaps('snap-async'), '5|S|string:S|5');
});
await test('a script sees its props: under an awaiting owner, one level down', async () => {
  assert.equal(await snaps('snap-nested'), '5|S|string:S|5');
});
await test('no prop passed: the defaults stand', async () => {
  assert.equal(await snaps('snap-default'), '0|none|undefined:undefined|0');
});
await test('a private let is still never set by a prop, during the script or after', async () => {
  assert.equal(await snaps('snap-private'), 'private|passed|private/passed');
});
await test('the prop still updates after boot (and the snapshot, by design, does not)', async () => {
  await snaps('snap-static');
  body.querySelector('[name="snap-static"]').__sparkScope.list = [1];
  await tick(); await tick();
  assert.equal(body.querySelector('.snap').textContent, '3|A|string:A|1');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
