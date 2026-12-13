// Structural fuzzer with an INDEPENDENT reference renderer.
// fuzz.js asks "does a patched render equal a fresh one?" — which a render
// that is wrong both ways passes (the 1.5.0 nested-each regression shipped
// with that oracle green). This one builds random component trees — nested
// each / if / wrappers / imports (whole, mixed, array and loop-variable props;
// slots; script-less; nested imports) — and for every construct also emits
// the HTML it MUST render, computed in plain JS. Each scenario is then
// mutated in place and by replacement and checked three ways against that
// reference: first render, patched render, fresh mount of the final state,
// and hydration over a prerender-shaped host.
// A scenario that logs a [spark] warning fails too.
// usage: node packages/spark/test/fuzz2.js [N=500] [seed=1] [--verbose]
import { body, parseHTML } from './dom-shim.js';
import { mount, component } from '../src/index.js';
const N = parseInt(process.argv[2] || '500', 10);
const SEED = parseInt(process.argv[3] || '1', 10);
const VERBOSE = process.argv.includes('--verbose');

function mulberry32(a) { return () => { let t = a += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const int = (rng, n) => Math.floor(rng() * n);
const settle = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 3)); };

// ── generator ──────────────────────────────────────────────────────────
// Every construct yields [html, ref]: the Spark markup AND an independent
// reference renderer (plain JS over the state) producing the serialization
// the DOM must show. Two oracles follow from it: patched === reference and
// fresh === reference — so a render that is CONSISTENTLY wrong (patched and
// fresh agreeing on a wrong answer) is caught too.
const evalIn = (src) => new Function('S', 'r', 's', 'g', `with (S) { return (${src}); }`);
const str = (v) => (v == null ? '' : String(v));
const txt = (v) => { const t = str(v).trim(); return t ? ['T:' + t] : []; };
function makeGen(rng, sid) {
  const kids = {}; // child component name → source
  const reg = (base, src) => { const name = `${base}${sid}`; kids[name] = src; return name; };
  const leaf = () => reg('leaf', `<b class="lf">{p}|{q}</b><script>export let p = 'dp'; export let q = 'dq';</script>`);
  const bare = () => reg('bare', `<b class="sl">{p}</b>`);
  const list = () => reg('list', `<ul><template each="x in arr" key="x.id"><li class="li">{x.t}:{x.done ? 'y' : 'n'}</li></template></ul><i class="ln">{arr.length}</i><script>export let arr = [];</script>`);
  const sub = () => reg('subl', `<template each="x in arr"><u class="su">{x.t}</u></template><script>export let arr = [];</script>`);
  const der = () => reg('der', `<b class="dv">{label}</b><script>export let p = 0; $: label = 'v' + p;</script>`);
  const box = () => reg('box', `<section class="bx"><slot></slot><em class="bp">{p}</em></section><script>export let p = '';</script>`);
  const nest = () => { const l = leaf(); return reg('nest', `<div class="nw"><div import="${l}" p="{p}" q="n-{p}"></div></div><script>export let p = 0;</script>`); };

  const E = (ctx) => { const src = pick(rng, [
    ...(ctx.g ? ['g'] : []),
    ...(ctx.s ? ['s.t', 's.id'] : []),
    ...(ctx.r ? ['r.t', "r.done ? 'y' : 'n'", 'r.id', 'r.sub.length', 'r.tags.length'] : []),
    'a', 'b', 'flag ? a : b', 'cfg.n', 'cfg.nested.m', 'rows.length',
  ]); const f = evalIn(src); return [src, (c) => f(c.S, c.r, c.s, c.g)]; };
  const C = (ctx) => { const src = pick(rng, [...(ctx.r ? ['r.done', 'r.id % 2', 'r.sub.length > 1'] : []), 'flag', 'a > 50', 'cfg.nested.m % 2']); const f = evalIn(src); return [src, (c) => f(c.S, c.r, c.s, c.g)]; };
  const seq = (parts) => [parts.map((p) => p[0]).join(''), (c) => parts.flatMap((p) => p[1](c))];

  function node(ctx, depth) {
    const opts = ['text', 'text', 'wrap', 'if', 'leaf', 'bare', 'der', 'nest', 'box'];
    if (!ctx.r) opts.push('eachRows', 'eachRows', 'list');
    if (ctx.r && !ctx.s && !ctx.g) opts.push('eachSub', 'eachTags', 'sub');
    const text = () => { const [e, f] = E(ctx); return [`<span class="tx">{${e}}</span>`, (c) => ['<tx', ...txt(f(c)), '>']]; };
    if (depth <= 0) return text();
    const k = pick(rng, opts);
    const kidsOf = (c, d) => { const parts = []; for (let i = 1 + int(rng, 2); i--;) parts.push(node(c, d)); return seq(parts); };
    switch (k) {
      case 'text': return text();
      case 'wrap': { const [h, f] = kidsOf(ctx, depth - 1); return [`<div class="w">${h}</div>`, (c) => ['<w', ...f(c), '>']]; }
      case 'if': {
        const [cs, cf] = C(ctx); const [h, f] = kidsOf(ctx, depth - 1);
        if (rng() < 0.5) { const [eh, ef] = node(ctx, depth - 1); return [`<template if="${cs}">${h}</template><template else>${eh}</template>`, (c) => (cf(c) ? f(c) : ef(c))]; }
        return [`<template if="${cs}">${h}</template>`, (c) => (cf(c) ? f(c) : [])];
      }
      case 'eachRows': {
        const key = rng() < 0.6 ? ' key="r.id"' : ''; const wrapRow = rng() < 0.5; const [h, f] = kidsOf({ ...ctx, r: 1 }, depth - 1);
        return [`<template each="r in rows"${key}>${wrapRow ? `<div class="row">${h}</div>` : h}</template>`,
          (c) => c.S.rows.flatMap((r) => (wrapRow ? ['<row', ...f({ ...c, r }), '>'] : f({ ...c, r })))];
      }
      case 'eachSub': { const key = rng() < 0.5 ? ' key="s.id"' : ''; const [h, f] = kidsOf({ ...ctx, s: 1 }, depth - 1); return [`<template each="s in r.sub"${key}>${h}</template>`, (c) => c.r.sub.flatMap((x) => f({ ...c, s: x }))]; }
      case 'eachTags': { const [h, f] = kidsOf({ ...ctx, g: 1 }, depth - 1); return [`<template each="g in r.tags">${h}</template>`, (c) => c.r.tags.flatMap((x) => f({ ...c, g: x }))]; }
      case 'leaf': { const [e1, f1] = E(ctx); const [e2, f2] = E(ctx); return [`<div import="${leaf()}" p="{${e1}}" q="q-{${e2}}"></div>`, (c) => ['<div', '<lf', 'T:' + str(f1(c)) + '|q-' + str(f2(c)), '>', '>']]; }
      case 'bare': { const [e, f] = E(ctx); return [`<div import="${bare()}" p="{${e}}"></div>`, (c) => ['<div', '<sl', ...txt(f(c)), '>', '>']]; }
      case 'der': { const [e, f] = E(ctx); return [`<div import="${der()}" p="{${e}}"></div>`, (c) => ['<div', '<dv', 'T:v' + f(c), '>', '>']]; }
      case 'nest': { const [e, f] = E(ctx); return [`<div import="${nest()}" p="{${e}}"></div>`, (c) => ['<div', '<nw', '<div', '<lf', 'T:' + str(f(c)) + '|n-' + str(f(c)), '>', '>', '>', '>']]; }
      case 'list': return [`<div import="${list()}" arr="{rows}"></div>`, (c) => ['<div', '<ul', ...c.S.rows.flatMap((x) => ['<li', 'T:' + x.t + ':' + (x.done ? 'y' : 'n'), '>']), '>', '<ln', 'T:' + c.S.rows.length, '>', '>']];
      case 'sub': return [`<div import="${sub()}" arr="{r.sub}"></div>`, (c) => ['<div', ...c.r.sub.flatMap((x) => ['<su', 'T:' + x.t, '>']), '>']];
      case 'box': { const [e, f] = E(ctx); const [h, kf] = kidsOf(ctx, depth - 1); return [`<div import="${box()}" p="{${e}}">${h}</div>`, (c) => ['<div', '<bx', ...kf(c), '<bp', ...txt(f(c)), '>', '>', '>']]; }
    }
  }
  let nid = 1;
  const newSub = () => ({ id: nid++, t: pick(rng, ['s1', 's2', 's3']) });
  const newRow = () => ({ id: nid++, t: pick(rng, ['aa', 'bb', 'cc']), done: rng() < 0.5, sub: Array.from({ length: int(rng, 3) }, newSub), tags: Array.from({ length: int(rng, 3) }, () => pick(rng, ['x', 'y', 'z'])) });
  const state = { a: int(rng, 100), b: int(rng, 100), flag: rng() < 0.5, rows: Array.from({ length: 1 + int(rng, 4) }, newRow), cfg: { n: int(rng, 9), nested: { m: int(rng, 9) } } };
  const top = []; for (let i = 2 + int(rng, 3); i--;) top.push(node({}, 3));
  const [markup, refFn] = seq(top);
  const reference = (S) => refFn({ S }).join(' ');
  const script = (st) => `<script>let a = ${st.a}; let b = ${st.b}; let flag = ${st.flag}; let rows = ${JSON.stringify(st.rows)}; let cfg = ${JSON.stringify(st.cfg)};</script>`;

  // ── mutators (through the root scope proxy, like handler code would) ──
  const muts = [
    ['a=', (S) => { S.a = int(rng, 100); }], ['b=', (S) => { S.b = int(rng, 100); }], ['flag!', (S) => { S.flag = !S.flag; }],
    ['cfg.nested.m=', (S) => { S.cfg.nested.m = int(rng, 9); }], ['cfg.n=', (S) => { S.cfg.n = int(rng, 9); }], ['cfg=', (S) => { S.cfg = { n: int(rng, 9), nested: { m: int(rng, 9) } }; }],
    ['row.t=', (S) => { const r = pick(rng, S.rows); if (r) r.t = pick(rng, ['mm', 'nn', 'oo']); }],
    ['row.done!', (S) => { const r = pick(rng, S.rows); if (r) r.done = !r.done; }],
    ['rows[i]=', (S) => { if (S.rows.length) S.rows[int(rng, S.rows.length)] = newRow(); }],
    ['rows.splice', (S) => { if (S.rows.length) S.rows.splice(int(rng, S.rows.length), 1); }],
    ['rows.push', (S) => { S.rows.push(newRow()); }],
    ['rows.unshift', (S) => { S.rows.unshift(newRow()); }],
    ['rows.reverse', (S) => { S.rows.reverse(); }],
    ['rows swap', (S) => { const n = S.rows.length; if (n > 1) { const i = int(rng, n), j = int(rng, n); const t = S.rows[i]; S.rows[i] = S.rows[j]; S.rows[j] = t; } }],
    ['rows=map', (S) => { const n = S.rows.length; if (n) { const i = int(rng, n); S.rows = S.rows.map((r, k) => k === i ? { ...r, t: pick(rng, ['zz', 'ww']), done: !r.done } : r); } }],
    ['rows=slice(1)', (S) => { S.rows = S.rows.slice(1); }],
    ['rows=[]→new', (S) => { S.rows = rng() < 0.3 ? [] : Array.from({ length: 1 + int(rng, 3) }, newRow); }],
    ['sub.push', (S) => { const r = pick(rng, S.rows); if (r) r.sub.push(newSub()); }],
    ['sub[j].t=', (S) => { const r = pick(rng, S.rows); if (r && r.sub.length) pick(rng, r.sub).t = pick(rng, ['S!', 'S?']); }],
    ['sub.splice', (S) => { const r = pick(rng, S.rows); if (r && r.sub.length) r.sub.splice(int(rng, r.sub.length), 1); }],
    ['sub=', (S) => { const r = pick(rng, S.rows); if (r) r.sub = Array.from({ length: int(rng, 3) }, newSub); }],
    ['tags.push', (S) => { const r = pick(rng, S.rows); if (r) r.tags.push(pick(rng, ['p', 'q'])); }],
    ['tags=', (S) => { const r = pick(rng, S.rows); if (r) r.tags = [pick(rng, ['k', 'l'])]; }],
  ];
  return { kids, state, markup, script, muts, reference };
}

function ser(el, out = []) {
  for (const n of el.childNodes) {
    if (n.nodeType === 3) { const t = n.textContent.trim(); if (t) out.push('T:' + t); }
    else if (n.nodeType === 1) {
      const tag = n.tagName.toLowerCase();
      if (tag === 'template') continue;
      out.push('<' + (n.getAttribute('class') || tag));
      ser(n, out);
      out.push('>');
    }
  }
  return out.join(' ');
}

async function scenario(seed, sid) {
  const rng = mulberry32(seed);
  const g = makeGen(rng, sid);
  for (const [n, src] of Object.entries(g.kids)) component(n, src);
  const noise = [];
  const ow = console.warn, oe = console.error;
  console.warn = (...a) => noise.push(a.join(' ')); console.error = (...a) => noise.push(a.join(' '));
  try {
    // Hydration leg: the same component over a prerender-shaped host (import
    // AND name already present → resolveImportNode boots it DETACHED, then
    // swaps it in). It must render exactly what a plain client mount does.
    const hname = `hz${sid}`;
    component(hname, g.markup + g.script(g.state));
    body.childNodes = [];
    parseHTML(`<div import="${hname}" name="${hname}"><p>prerendered</p></div>`, body);
    await mount(body, { quiet: true });
    await settle(); await settle();
    const hydrated = ser(body.querySelector(`[name="${hname}"]`));
    const name = `fz${sid}`;
    component(name, g.markup + g.script(g.state));
    body.childNodes = [];
    parseHTML(`<div import="${name}"></div>`, body);
    await mount(body, { quiet: true });
    await settle();
    const host = body.querySelector(`[name="${name}"]`);
    const S = host.__sparkScope;
    const first = ser(host); // the very first render, before any mutation
    const log = [];
    for (let m = 1 + int(rng, 6); m--;) {
      const k = rng() < 0.25 ? 2 : 1; // sometimes two writes in one tick
      for (let i = 0; i < k; i++) { const [d, f] = pick(rng, g.muts); log.push(d + (k > 1 ? '*' : '')); f(S); }
      await settle();
    }
    await settle();
    const patched = ser(host);
    const final = JSON.parse(JSON.stringify({ a: S.a, b: S.b, flag: S.flag, rows: S.rows, cfg: S.cfg }));
    const fname = `fr${sid}`;
    component(fname, g.markup + g.script(final));
    body.childNodes = [];
    parseHTML(`<div import="${fname}"></div>`, body);
    await mount(body, { quiet: true });
    await settle(); await settle();
    const fresh = ser(body.querySelector(`[name="${fname}"]`));
    const want = g.reference(final);
    const init = g.reference(g.state);
    return { ok: patched === want && fresh === want && hydrated === init, okPatched: patched === want, okFresh: fresh === want, okInit: first === init, okHyd: hydrated === init, hydrated, patched, fresh, want, log, noise, markup: g.markup };
  } finally { console.warn = ow; console.error = oe; }
}

let pass = 0, fail = 0, noisy = 0, badInit = 0, badPatched = 0, badFresh = 0, badHyd = 0; const firstFails = []; const byMut = {}; const byClass = {};
for (let i = 0; i < N; i++) {
  let r;
  try { r = await scenario(SEED + i, i); } catch (e) { r = { ok: false, okInit: false, okPatched: false, okFresh: false, okHyd: false, patched: 'THREW ' + e.message, fresh: '', want: '', log: [], noise: [], markup: '' }; }
  if (r.noise.length) { noisy++; if (process.env.SHOW_NOISE && noisy <= 4) console.log('NOISE seed', SEED + i, '\n  markup:', r.markup, '\n  log:', r.log.join(' , '), '\n  ', [...new Set(r.noise)].slice(0, 3).join('\n   ')); }
  { const cls = !/import=/.test(r.markup) ? 'no component imports' : /<template each[^>]*>(?:(?!<\/template>)[\s\S])*import=/.test(r.markup) ? 'import inside an each block' : 'imports outside each blocks'; const c = (byClass[cls] ||= [0, 0, 0]); c[0]++; if (!(r.ok && r.okInit)) c[1]++; if (!r.okInit) c[2]++; }
  if (!r.okInit) badInit++;
  if (!r.okPatched) badPatched++;
  if (!r.okFresh) badFresh++;
  if (!r.okHyd) badHyd++;
  if (r.ok && r.okInit) pass++; else {
    fail++;
    for (const m of new Set(r.log.map((x) => x.replace('*', '')))) byMut[m] = (byMut[m] || 0) + 1;
    if (firstFails.length < (VERBOSE ? 3 : 0)) firstFails.push({ seed: SEED + i, ...r });
  }
}
console.log(`\nfuzz2: ${pass} correct, ${fail} WRONG of ${N} (seed ${SEED})  — wrong first render: ${badInit} · wrong after mutations: ${badPatched} · wrong fresh mount of final state: ${badFresh} · wrong hydration over a prerendered host: ${badHyd} · scenarios logging [spark] warnings: ${noisy}`);
if (process.env.BREAKDOWN) for (const [k, [n, bad, badFirst]] of Object.entries(byClass)) console.log(`  ${k}: ${bad} wrong of ${n} (${badFirst} already wrong on first render)`);
for (const f of firstFails) console.log(`\n  seed ${f.seed}  init:${f.okInit} patched:${f.okPatched} fresh:${f.okFresh}\n  markup:  ${f.markup}\n  log:     ${f.log.join(' , ')}\n  patched: ${f.patched}\n  fresh:   ${f.fresh}\n  want:    ${f.want}\n  noise:   ${f.noise.slice(0, 3).join(' | ')}`);
process.exit(fail || noisy ? 1 : 0);
