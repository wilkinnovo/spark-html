/**
 * Regression tests for the 0.27.12-0.27.14 reactivity trilogy.
 *
 * Each bug is exercised by the fuzzer or caught by a dev-mode invariant;
 * these tests confirm the scenario is handled correctly today. If a fix
 * regresses, one of these tests (or the fuzzer) catches it.
 */
import './dom-shim.js';
import { body, parseHTML } from './dom-shim.js';
import { strict as assert } from 'node:assert';

const { mount, component } = await import('../src/index.js');

// --- 0.27.12 - Infinite reactive loop ---------------------------------
// Root cause: analyzeScript rewrote let/const/var declarations INSIDE
// nested function bodies (depth > 0), even when the local shared a name
// with a scope variable. A $: block calling such a function would trigger
// a scope write from INSIDE the function (the rewritten local), causing
// the $: block to re-evaluate -> infinite patch loop (real hang).
// Fixed by: braceDepths() - rewrites only at brace depth 0.
async function test_bug_0_27_12() {
  // The inner `let result = helper()` shares a name with the outer scope
  // `result`. With the bug, it gets rewritten to `result = helper()`,
  // writing to the reactive proxy from inside compute() -> re-triggers
  // $: and creates an infinite loop.
  var src = '<p class="r">{result}</p><script>' +
    "let result = '';\n" +
    "$: result = compute();\n" +
    'function compute() {\n' +
    "  let result = helper();\n" +
    '  return result;\n' +
    '}\n' +
    "function helper() { return 'completed'; }\n" +
    '</script>';

  var timedOut = false;
  var timer = setTimeout(function() { timedOut = true; }, 5000);

  component('bug2712', src);
  body.childNodes = [];
  parseHTML('<div import="bug2712"></div>', body);
  await mount();
  clearTimeout(timer);

  assert.ok(!timedOut, '0.27.12: must not hang (infinite loop without braceDepths)');
  var el = body.querySelector('.r');
  assert.equal(el.textContent, 'completed', '0.27.12: must produce correct value');
  console.log('  0.27.12 -- no infinite loop, value correct');
}

// --- 0.27.13 - Prop stringification -----------------------------------
// Root cause: <div import v="{expr}"> props went through the string
// interpolation code path, so an object prop became "[object Object]".
// Fixed by: evalPropValue evaluates whole-value {expr} directly.
async function test_bug_0_27_13() {
  component('inner2713', '<p class="pv">{typeof v}</p><script>let v = props.v;</script>');
  component('bug2713', '<div import="inner2713" v="{obj}"></div><script>let obj = { a: 1, b: 2 };</script>');
  body.childNodes = [];
  parseHTML('<div import="bug2713"></div>', body);
  await mount();
  await new Promise(r => setTimeout(r, 10));
  var pv = body.querySelector('.pv');
  assert.equal(pv.textContent, 'object', '0.27.13: prop must be object, not stringified');
  console.log('  0.27.13 -- object prop is not stringified');
}

// --- 0.27.14 - each-in-if permanently dead ----------------------------
// Root cause: withSink CLEARED the outer directive's dep set before every
// run instead of accumulating, so an unrelated sibling mutation could
// corrupt an outer if's recorded deps and a nested each silently stopped
// reconciling.
// Fixed by: dep sets only grow within a run (invariant at index.js:1034).
async function test_bug_0_27_14() {
  component('bug2714', '<template if="show">' +
    '<template each="x in items"><span class="ie">{x}</span></template>' +
    '</template>' +
    '<p class="ct">{count}</p>' +
    '<script>' +
    'let show = true;\n' +
    "let items = ['a', 'b'];\n" +
    'let count = 0;\n' +
    '</script>');
  body.childNodes = [];
  parseHTML('<div import="bug2714"></div>', body);
  await mount();
  await new Promise(r => setTimeout(r, 10));
  var scope = body.querySelector('[name="bug2714"]').__sparkScope;
  assert.ok(scope, '0.27.14: component must boot');
  scope.items = ['x', 'y', 'z'];
  scope.count = 5;
  await new Promise(r => setTimeout(r, 10));
  var spans = body.querySelectorAll('.ie');
  assert.equal(spans.length, 3, '0.27.14: each must reconcile after sibling mutation');
  assert.equal(spans[0].textContent, 'x', '0.27.14: first item');
  assert.equal(spans[1].textContent, 'y', '0.27.14: second item');
  assert.equal(spans[2].textContent, 'z', '0.27.14: third item');
  var ct = body.querySelector('.ct');
  assert.equal(ct.textContent, '5', '0.27.14: sibling count must also update');
  console.log('  0.27.14 -- nested each-in-if reconciles after sibling mutation');
}

// --- 1.0.2 - whole-value {expr} prop coerced '' -> true -----------------
// Root cause: 0.27.13 made a whole-value {expr} prop (v="{obj}") evaluate
// directly via evalPropValue instead of going through the string
// interpolation path, so it stopped being stringified into "[object
// Object]" — but buildProps() still ran EVERY string-typed result through
// coerce(), and coerce('') means "bare boolean attribute" (e.g. <div
// disabled>, attr.value === '' with no {} at all). An {expr} that legally
// evaluates to the empty string — e.g. photo="{c.avatar}" inside an
// each-loop where c.avatar is '' — got silently upgraded to `true`, a
// completely different value/type than what the data source produced.
// Found building examples/spark-chat: an avatar component's `if="photo"`
// always took the truthy branch for users with no photo, because `photo`
// arrived as boolean `true`, never the empty string that was actually
// selected. Server-rendered HTML (curl) was unaffected — SSR's page.js
// evaluates page-level data sources independently of buildProps() — only
// client-side hydration/mount of an IMPORTED COMPONENT went through this
// code path, so the SSR-vs-browser split made it easy to misdiagnose as a
// server/client sync issue rather than an attribute-coercion bug.
// Fixed by: buildProps() only calls coerce() on a literal (non-{}) attribute
// or a MIXED interpolation ("{a}-{b}", always a real string) — a WHOLE
// single {expr} result is used exactly as evaluated, string or not.
async function test_bug_1_0_2_empty_string_prop() {
  component('inner102', '<p class="pv">[{typeof photo}:{photo}]</p><script>let photo = props.photo;</script>');
  component('bug102', '<template each="c in items">' +
    '<div import="inner102" photo="{c.photo}"></div>' +
    '</template>' +
    "<script>let items = [{ photo: '' }, { photo: 'x.png' }];</script>");
  body.childNodes = [];
  parseHTML('<div import="bug102"></div>', body);
  await mount();
  await new Promise(r => setTimeout(r, 10));
  var pvs = body.querySelectorAll('.pv');
  assert.equal(pvs.length, 2, '1.0.2: both rows must render');
  assert.equal(pvs[0].textContent, '[string:]', "1.0.2: '' prop must stay the empty string, not become boolean true");
  assert.equal(pvs[1].textContent, '[string:x.png]', '1.0.2: a real string prop must still work');
  console.log('  1.0.2 -- empty-string {expr} prop is not coerced to true');
}

// --- 1.8.2 - Boolean attribute bound to a falsy non-boolean ------------
// Root cause: the kind-2 :attr patcher only presence-toggled real booleans
// and null; any other value went through setAttribute(name, String(v)) — so
// a SQLite 0 rendered disabled="0", which is still disabled. Fixed by:
// BOOL_ATTRS — a falsy non-boolean on a genuine boolean attribute removes
// it. Truthy non-booleans keep their string (hidden="until-found").
async function test_bug_bool_attr_falsy() {
  component('boolattr182', '<button class="z" :disabled="zero">a</button>' +
    '<button class="o" :disabled="one">b</button>' +
    '<input class="v" :value="zero">' +
    '<p class="h" :hidden="mode">t</p>' +
    "<script>let zero = 0; let one = 1; let mode = 'until-found';</script>");
  body.childNodes = [];
  parseHTML('<div import="boolattr182"></div>', body);
  await mount();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(body.querySelector('.z').getAttribute('disabled'), null, ':disabled="0" must remove the attribute');
  assert.equal(body.querySelector('.o').getAttribute('disabled'), '1', ':disabled="1" stays present');
  assert.equal(body.querySelector('.v').getAttribute('value'), '0', ':value="0" is NOT a boolean attr — string kept');
  assert.equal(body.querySelector('.h').getAttribute('hidden'), 'until-found', 'truthy string on hidden keeps its value');
  console.log('  bool-attr -- falsy non-boolean removes a genuine boolean attribute');
}

// --- 1.8.2 - Interpolated src/poster fetches the literal {expr} --------
// Root cause: resolveImportNode set host.innerHTML with the raw markup, so
// an <img src="{url}"> issued a real request for /%7Burl%7D (eager loads
// fire even detached once a task boundary passes). Fixed by: pre-building
// the element plan and blanking brace-bearing src/poster until first patch.
// The microtask poll below interleaves with mount()'s awaits — if a
// connected img ever carries a literal-brace src, the regression is back.
async function test_bug_eager_literal_src() {
  component('imgsrc182', '<img class="im" src="{url}" alt="">' +
    "<script>let url = ''; onMount(() => { url = '/pic.png'; });</script>");
  body.childNodes = [];
  parseHTML('<div import="imgsrc182"></div>', body);
  var sawLiteral = false;
  var poll = (async function () {
    for (var i = 0; i < 200; i++) {
      var im = body.querySelector('.im');
      var s = im && im.getAttribute('src');
      if (s && s.includes('{')) sawLiteral = true;
      await Promise.resolve();
    }
  })();
  await mount();
  await poll;
  await new Promise(r => setTimeout(r, 10));
  assert.ok(!sawLiteral, 'a literal {url} src must never be observable');
  assert.equal(body.querySelector('.im').getAttribute('src'), '/pic.png', 'src patched to the real value');
  console.log('  eager-src -- literal {expr} never reaches src; final value patched');
}

// --- pinned good behavior (repro attempts 2026-07-15, not reproducible) -
// bind:value inside a display:none-toggled container, and interpolated
// width/height on <svg>: both reported from the San-App port, neither
// reproduces on 1.7.0+. Pin the correct behavior so a future regression
// is caught by suite, not by an app port.
async function test_pin_hidden_bind_and_svg() {
  component('pin182', '<div class="wrap" :style="step === 1 ? \'\' : \'display:none\'">' +
    '<input class="inp" bind:value="v"></div>' +
    '<button class="nx" onclick="{next}">n</button>' +
    '<svg class="sv" width="{big ? \'40\' : \'30\'}" height="{big ? \'40\' : \'30\'}"></svg>' +
    "<script>let step = 1; let v = ''; let big = true; function next() { step = 2; }</script>");
  body.childNodes = [];
  parseHTML('<div import="pin182"></div>', body);
  await mount();
  await new Promise(r => setTimeout(r, 10));
  var inp = body.querySelector('.inp');
  inp.value = 'kept';
  var e = { type: 'input', target: inp, currentTarget: inp };
  (inp._listeners.input || []).forEach(function (fn) { fn(e); });
  await new Promise(r => setTimeout(r, 10));
  var btn = body.querySelector('.nx');
  var c = { type: 'click', target: btn, currentTarget: btn };
  (btn._listeners.click || []).forEach(function (fn) { fn(c); });
  await new Promise(r => setTimeout(r, 10));
  assert.equal(body.querySelector('.wrap').getAttribute('style'), 'display:none', 'container hidden after toggle');
  assert.equal(inp.value, 'kept', 'bound value survives the display:none toggle');
  assert.equal(body.querySelector('.sv').getAttribute('width'), '40', 'svg width stays interpolated');
  console.log('  pinned -- hidden-container bind keeps value; svg width/height stay');
}

// --- 1.9.0 - Server-rendered object props dropped on hydration ---------
// Root cause: props v2 classified EVERY {…} attribute as dynamic (evaluated in
// the scope that authored the placeholder). A placeholder nobody authored in a
// scope — what spark-ssr / spark-prerender emit for a non-interactive page, or
// a top-level <div import post='{"a":1}'> — has no such scope, so its JSON
// props were never delivered: the generated SSR blog hydrated to empty cards
// ("post is not defined"). Contract, as before 1.9: no authoring scope ⇒ the
// attribute text IS the value, read by coerce().
async function test_bug_1_9_0_ownerless_json_props() {
  component('card191', '<article><a class="l" href="/blog/{post.slug}">{post.title}</a><i class="n">{items.length}</i><b class="t">{note}</b></article>');
  component('card191s', '<p class="s">{post.title}</p><script>export let post = null;</script>');
  body.childNodes = [];
  parseHTML('<div import="card191"></div><div import="card191" name="card191"><article><a class="l">stale</a></article></div><div import="card191s"></div>', body);
  var hosts = body.childNodes.filter(function (n) { return n.getAttribute; });
  hosts[0].setAttribute('post', JSON.stringify({ title: 'Zero', slug: 'zero' }));
  hosts[0].setAttribute('items', JSON.stringify([{ n: 1 }, { n: 2 }]));
  hosts[0].setAttribute('note', 'Use {curly} braces');
  hosts[1].setAttribute('post', JSON.stringify({ title: 'Hydrated', slug: 'hy' }));
  hosts[1].setAttribute('items', '[]');
  hosts[1].setAttribute('note', 'x');
  hosts[2].setAttribute('post', JSON.stringify({ title: 'Scripted' }));
  await mount();
  await new Promise(r => setTimeout(r, 20));
  var links = body.querySelectorAll('.l');
  assert.equal(links[0].textContent, 'Zero', '1.9.0: a JSON object attribute on an ownerless placeholder is the prop');
  assert.equal(links[0].getAttribute('href'), '/blog/zero', '1.9.0: and it feeds attribute interpolation');
  assert.equal(body.querySelector('.n').textContent, '2', '1.9.0: an array of objects arrives as an array');
  assert.equal(body.querySelector('.t').textContent, 'Use {curly} braces', '1.9.0: a brace-bearing string stays the literal string');
  assert.equal(links[1].textContent, 'Hydrated', '1.9.0: the prerendered (import + name) form hydrates with its JSON prop');
  assert.equal(body.querySelector('.s').textContent, 'Scripted', '1.9.0: same for a component with a script');
  console.log('  1.9.0 -- ownerless placeholders read JSON / brace attributes as values');
}

// --- 1.10.3 - a loop row's <img src="{…}"> was requested as literal text --
// Found by opening examples/tabtube in a browser: GET /%7Bt.thumbnail%7D on
// every page load, with zero tabs open. The 1.8.2 fix above covered an
// import's own markup, but not a row template: the pristine ×64 fragment a
// chunked create clones from (and the idle warm-up builds, even for an empty
// list) sits in the live document with the raw attribute, and an <img> there
// fetches. Fixed in analyzeElement: a brace-bearing src/poster is dropped
// from the node it was read off, so no copy of a row is born with it.
async function test_bug_loop_row_literal_src() {
  var rows = [];
  for (var i = 0; i < 70; i++) rows.push({ id: i, u: '/p' + i + '.png' });
  component('rowsrc1103', '<template each="t in tabs" key="t.id"><div class="row"><img class="th" src="{t.u}" alt=""><video poster="{t.u}"></video></div></template>' +
    '<script>let tabs = ' + JSON.stringify(rows) + ';</script>');
  body.childNodes = [];
  parseHTML('<div import="rowsrc1103"></div>', body);
  await mount();
  await new Promise(r => setTimeout(r, 10));
  var anchor = body.querySelector('template[each]');
  var literal = function (root) {
    var bad = 0;
    (function visit(n) {
      if (n.getAttribute && /\{/.test((n.getAttribute('src') || '') + (n.getAttribute('poster') || ''))) bad++;
      for (var c of n.childNodes || []) visit(c);
    })(root);
    return bad;
  };
  assert.ok(anchor.__sparkEachChunkTpl, 'sanity: 70 rows took the chunked path');
  assert.equal(literal(anchor.__sparkEachChunkTpl), 0, 'the pristine chunk fragment carries no literal {…} src/poster');
  for (var t of anchor.__sparkEachTemplate) assert.equal(literal(t), 0, 'the row template carries no literal {…} src/poster');
  var imgs = body.querySelectorAll('.th');
  assert.equal(imgs.length, 70);
  assert.equal(imgs[0].getAttribute('src'), '/p0.png');
  assert.equal(imgs[69].getAttribute('src'), '/p69.png');
  assert.equal(body.querySelectorAll('video')[69].getAttribute('poster'), '/p69.png');
  console.log('  loop-row-src -- no copy of a row carries a literal {expr} src/poster');
}

// --- Run ---------------------------------------------------------------
var passed = 0, failed = 0;
var fns = [test_bug_0_27_12, test_bug_0_27_13, test_bug_0_27_14, test_bug_1_0_2_empty_string_prop,
  test_bug_bool_attr_falsy, test_bug_eager_literal_src, test_pin_hidden_bind_and_svg,
  test_bug_1_9_0_ownerless_json_props, test_bug_loop_row_literal_src];
for (var i = 0; i < fns.length; i++) {
  try {
    await fns[i]();
    passed++;
  } catch (e) {
    failed++;
    console.log('  X ' + fns[i].name + ': ' + e.message);
  }
}
console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
