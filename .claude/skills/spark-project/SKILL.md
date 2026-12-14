---
name: spark-project
description: Working knowledge of the Spark monorepo (spark-html reactive runtime, spark-ssr, spark-prerender, and 17 companion packages). Use when doing ANY work in this repo — architecture questions, bug fixes, releases, size-budget decisions, SSR/hydration issues, or planning. Contains the repo map, hard invariants, and pointers to deep references.
---

# Spark project knowledge

Spark ("spark-html" on npm) is a no-build reactive HTML framework: the file
you write is the file that runs — no compiler, no virtual DOM, no build step
for users. **Identity rule: anything that would require a user-side
compilation step is out of scope by definition.** The stated mission (Wilkin,
2026-07-06): be the *simplest* way to write SSR, prerender, and client-only
apps while staying fast — "built for humans who want to code themselves."

Knowledge here is accurate as of 2026-07-11 — **core 1.7.0 current**
(the fifth speed program's release, BY OWNER OVERRIDE over its own <1.20
bar — see the roadmap paragraph at the bottom: definitive count=15
windowed geomean **1.223×** vanilla (was 1.239 — within the run band, so
the geomean is NOT the 1.7.0 claim), **run-memory 1.45×** (held), ready
1.75×; the release's claim is the warm battery running strictly
post-paint AND pre-interaction — rAF→setTimeout(0) slot in index.js —
killing the ~13 ms mid-click tier-up on the first big op, plus E1
path-op call elision, E3 identity pre-trim, swap 1.23/remove 1.13; past
Vue (1.31) and past Angular (1.45) on the reference frame (cross-machine
caveat attaches to every external claim; per-op wobble is real — clear
0.96 at 1.6.0 vs 1.14 at 1.7.0, geomean is the currency); gzip
**18,432/18,432 bytes = 18.00 KB — the ceiling to the byte, ZERO
headroom** under the 18.00 ALL-IN ceiling, frozen for 1.x.
1.6.0 levers (the architecture of record), all self-funded: terser two-pass dist, in-row whitespace
drop, moveBefore reorders, G4 row-pass shortcut, G5 positional stamp
recipes — buildStampRecipe/stampFast in index.js: static row cells
carry ZERO __spark* expandos; push order = preorder = sweepEach's
column invariant — and N4 single-root span unbox (block.nodes is the
bare clone for shallow single-root rows; lastOf/eachOf branch on
.nodeType). The fp A/B oracle vs prior release: fp rides the
`--benchmark 40_` sizes group, never 43_ standalone.) **First-paint
honesty (2026-07-10): the 1.2.0 "0.86× beats vanilla" headline is RETIRED**
— windowed single-sample fp spreads 0.92–1.61× per run; a same-night
headless A/B (published 1.3.0 vs P1-P3 tree, 3 alternating pairs) measured
Δ+0.6 ms = no program regression; fp claims are now defended by A/B vs
prior release in the stable regime + the CI ≤2.30 tripwire (benchmarks.md
environment note is the source). P1 = table-row whitespace drop +
clear-as-one-wipe (`wipeAll`) + ONE shared reactify proxy handler per
(onMutate,cache). P2 = keyed-equality selector index (`classifySel` /
`__sparkKeyMap` in sweepEach: `key === scalar` points patch exactly the
row losing + gaining the value; bail-to-full-sweep on any doubt). P3 =
idle self-warmup (`warmEach`, post-ready rIC, detached template clone,
warm flag silences sinks/lifecycle/warnings; rIC is NOT strictly
post-paint — measured fp-neutral, comment at the site; since 1.5.0 the
battery also runs the reorder passes — far swap and reverse — so
direct-permutation and map+LIS reconciles tier up before first use). 1.3.0 was doctor
v2 (runtime bytes identical to 1.2.x). Companions (registry-verified,
2026-07-09): spark-ssr 1.2.0, spark-html-bun 1.1.0, spark-html-devtools
1.1.0, language-server 1.4.0, test-utils 1.0.1. Speed program history (ALL CLOSED
2026-07-10): round 1 (spark-speed-up.md → 1.1.0) 3.46× → 1.53×; round 2
(spark-speed-up-max.md → 1.2.0 "the dispatch release") → 1.496×; round 3
(spark-speed-up-max-pro.md → 1.4.0 checkpoint 1.313×, then 1.5.0 FINAL
1.286×; deleted per convention, verdict archived in benchmarks.md). 1.5.0
shipped: warm-reorder battery (warmEach also drives a far swap → direct
permutation and a reverse → map+LIS at idle) + P4t1 row diet (shared
loop-scope proto per anchor, box merged into block, shared per-template
handler maps — 1k-row JS heap −18%, run-memory 2.08 → 1.95×). P4t2
flat-live PARKED at the design kill-switch, P5 JIT + P6 split DESCOPED at
the ALL-IN rule; memory residual ~1.9× attributed (per-row span/live
arrays + __spark* expandos — revive parked designs only with funding). The core now has: LIS keyed reconciler, per-row identity/ext-key
skip gates, fast no-`with` expression variants (capture-derived destructure
prelude + ReferenceError self-heal), clone recipes (`stampTree` — analysis
cached on the template, static marking at stamp time), **live-node row
recipes** (shallow keyed rows patch a collected dynamic-node list, no tree
descent — `block.live`/`patchLive`), and **shared per-template listeners**
(handler attrs stripped from the template; one listener fn per handler via
`e.currentTarget`; zero per-clone closures). The gzip budget was raised
2026-07-08 (15.0 → 16.0, speed program), 2026-07-09 (16.0 → 16.5, F1 stop
rule), then to an **ALL-IN 17.25 ceiling covering the whole speed-max
program** (Wilkin, 2026-07-09; exceed ⇒ descope, never fund), and finally
to **18.00 ALL-IN for speed-max-pro** (Wilkin, 2026-07-09 late) — now
18.00 used, ZERO headroom: further core work self-funds via deletions. **Speed-max F1+F2+F3 shipped in 1.2.0
(6f12dd1, 2026-07-09, registry-verified); F4 clear-wipe DESCOPED
(+0.08 KB didn't fit — design recorded in patchEach at the descope site):**
F1 = template dependency dispatch —
shallow keyed rows dispatch dirty keys as column sweeps over live-recipe
points (`sweepEach`/`patchPoint`; no per-row ext Sets, no per-node dep Sets,
rows after the first capture-free; heals re-learn via the runExpr tier-2
`__fast === null` gate); absent attribute ≡ '' in runElementPlan compares;
plan-op kinds numeric (1 bind / 2 attr / 3 interp). F2 = trim-first
reconcile (prefix/suffix trim; windows classify no-op / pure-insert /
≤4-mismatch direct permutation / map+LIS; raw-array scan via
`arr[REACTIVE_RAW]`; `rowFn` key fast-variant with loop vars as real
params) + **document delegation for stamped rows** (supersedes the G5
+0.232 rejection, under the ALL-IN budget): row clones carry `__sparkH` +
ONE document capture listener per event type — zero per-row listeners;
`e.currentTarget` is patched per dispatch; input/change stay direct so
bind write-back ordering is preserved. F3 = chunked creates
(`insertChunk`: pristine ×64 fragment cached per anchor, one clone + one
insert per group; G=64 won the profiler sweep; create1k scripted 68→53 ms).
Count=8 paired headless geomean ~1.47–1.54 (run wobble; F0 baseline
1.531); creates moved −5..−9% absolute; swap/remove/update floors are
cold-JIT (fresh page per iteration), not scan work — see
spark-speed-up-max.md §9.
Internal boolean `__spark*` flags are set as `1`/truthy, never
compared `=== true`. V1-API-FREEZE.md governs semver (stable surface =
fixes only; experimental surfaces may move in minors) per spark-brain
section 8. 1.0.0 shipped 2026-07-07 (all 21 packages, commit 4b26738); the
docs#limits audit shipped post-1.0 (7ba0986). Function names are stable
anchors; line numbers drift.

**spark-ssr 1.1.0 shipped 2026-07-09** (registry-verified, tag `ssr-v1.1.0`,
commit 6e65be6) — unrelated to the core's own 1.1.0 speed release (different
package, same version number, don't conflate). Adds an ambient `navigate()`
helper (hydrate.js): click-delegates same-path `<a>` links through
`history.pushState` + `refresh()` instead of a full reload — docs at
website `#ssr-navigate`. Shipped with a real bug fix found dogfooding it in
examples/spark-chat: `handlerRoles()` was picking ambient names (`refresh`,
`navigate`, `api_*`) as auto-CRUD synthesis candidates and clobbering them
with a duplicate synthesized handler; see pitfalls.md "Generated-code rules"
for the fix and the component-scope-isolation finding that came with it.

**M3 complete (0.30.0 / 0.8.0).** spark-ssr `serve()` decomposed into
`src/{session,jobs,static,screens,request,crud,page,cache,routes}.js` (server.js
807 lines, was 1,870) under byte-parity. Release-gating security pass:
`Secure` cookies over HTTPS (trusted `X-Forwarded-Proto`, `req.secure`),
`localPath()` closes open-redirect + header-injection via `_redirect`/`?next`,
`maxRequestBodySize` (config.maxBodyMb, default 10 MB → 413), per-IP login
rate-limit (429), production fail-hard when auth has no secret, and the static
server never serves server-only trees (`SERVER_DIRS` = node_modules/jobs/lib/
api/dist in `src/static.js`). Posture is documented in
`packages/spark-ssr/SECURITY.md`; pinned by `test/security.js` (13 cases, each
removal-sensitive). Core dual-package guard: `globalThis.__SPARK_CORE__` in
`reactivity.js` warns loud on a second copy (+0.12 KB → 14.39/15.0). New
`npx spark-html doctor` (`packages/spark/bin/cli.js`, `test/doctor.js`):
duplicate-install scan, companion range checks, stale-SW heuristic. The
peerDeps flip shipped in the 1.0 wave (`"spark-html": ">=1.0.0 <2"` —
verified in the tree). M4 and the 1.0.0 release are complete.

This skill holds the **facts**. The judgment layer — value ordering, decision
gates, change protocols — is the `spark-brain` skill; load it alongside this
one. The fourth speed program RELEASED as 1.6.0 (2026-07-11, tag v1.6.0):
`post-spark-speed-pro-max.md` stays at repo root as the ledger of record,
and per Wilkin the speed program **remains OPEN for NEW proposals only**
— every candidate enters through spark-brain §5's new-lever bar, the
identity gates are non-negotiable, the 18 KB ceiling never moves, and
the N5 JIT path is permanently denied (brain §5 records the full
proposed-then-denied arc).

## Repo map

```
packages/spark/              spark-html — THE core runtime; src/ split into modules (index.js + script/css/expr/reactivity/directives/component.js, 0 deps); ships single-file dist/spark.js (scripts/build-dist.mjs)
packages/spark-ssr/          Bun-first SSR server (pages/, sessions, DB inference, jobs, cache, streaming)
packages/spark-prerender/    static-site prerendering + hydration
packages/spark-html-bun/     dev/build/preview tooling (replaced Vite 2026-07-03; spark.config.js)
packages/create-spark-html-app/  scaffolder — templates: client=counter, ssr=blog, prerender=showcase
packages/spark-html-*/       companions: router, head, theme, persist, query, motion, devtools,
                             offline, image, font, manifest, sri, websocket, language-server
packages/prettier-plugin-spark/
examples/                    basic, jsimports, no-build, pinterest, tabtube (tabtube = the big real-world one)
website/                     spark-html.dev site; docs live in website/public/components/docs-body.html
                             (concept/API reference) and components/ssr.html (spark-ssr guide).
                             website/public/llms.txt is comprehensive by design (0345dd9).
e2e/                         Playwright: `examples` (tabtube, spark-chat, spark-share run on the
                             dev server from a fresh copy and USED — sign-in, live messages,
                             store-driven UI; any console error / 4xx / [spark] warning fails;
                             scripts/serve-example-for-e2e.mjs) + `chromium` (site) + `templates` (4 scaffolds) +
                             `relocation` (the I2a gate — one page, three modes; now also
                             exercises store/derived-in-component-script and script-local
                             template-await, both fixed 2026-07-09); fixtures/cookbook/ =
                             the 10 runnable recipes (checked by scripts/cookbook-check.mjs)
scripts/size-check.mjs       THE gzip budget gate (part of npm test)
scripts/check-snippets.mjs   doc-snippet syntax gate — every fenced/`<pre>` block in
                             READMEs + website docs (npm test; skip=<reason> is the only opt-out)
scripts/cookbook-check.mjs   runs the 10 cookbook fixtures at declared depth (bun chain)
scripts/ecosystem-check.mjs  21-package coherence gate (peerDeps, tests wired, API freeze)
.github/workflows/speed-gate.yml  nightly krausest ratio gate (1.65/2.30) + fuzz 5000;
                             bench.yml ends with per-push SSR floor gate (bench-gate.mjs)
graphify-out/                knowledge graph of this repo — `graphify query "<question>"` works
benchmarks.md                the committed perf ledger (definitive krausest tables + method +
                             the CI first-paint environment note); tracked alongside README and
                             V1-API-FREEZE.md (the API contract ecosystem-check enforces) —
                             every other root .md is an untracked design note
(no active program doc — improvements.md completed IN FULL 2026-07-09 and was
deleted per convention: I1 debt→0, I2 promise gates (relocation/speed/fuzz/
ssr-floor/size, all red-verified), I3 fail-loud dev layer, I4 snippet harness
+ 10-recipe cookbook, I5 ecosystem coherence + audit. Released that day:
core 1.3.0 (doctor v2), spark-ssr 1.2.0 (script-local await pass-through +
dev events + types), spark-html-bun 1.1.0 (production import map + diagnose
injection), spark-html-devtools 1.1.0 (diagnose), lsp 1.4.0 (directive
typos), test-utils 1.0.1 (types) — all registry-verified. Lineage: v1 plan →
spark-improvements.md → improvements.md, each completed and deleted.)
```

## Hard invariants — violating any of these has caused real shipped bugs

1. **Gzip budget is law.** `scripts/size-check.mjs` gates the core at
   **18.00 KB ALL-IN** (history 13.5 → 15.0 → 16.0 → 16.5 → 17.25 → 18.00,
   each step Wilkin-itemized; 18.00 used — ZERO headroom: doesn't fit ⇒
   descope, delete-to-fund in the same commit, or sibling package — never
   a further ask).
   Dedup is gzip-neutral; *unique entropy* (new identifiers, strings, logic)
   is what costs. Measure every candidate edit empirically (esbuild
   bundle+minify+gzipSync) — intuition is unreliable.
2. **Never rename `__spark*` properties.** They look expensive but compress
   well AND are read by sibling packages (devtools, prerender, ssr).
3. **The script rewriter is a string scanner, not a parser** (that stays
   true until post-1.0). Since the M3.1 tail (0.30) every rewrite/scan pass
   is string- and comment-aware (`braceDepths` marks string interiors
   `~depth`; depth-0 gates reject them) — code-like text in string literals
   stays byte-intact. The one unparseable construct is a regex literal
   containing a quote: it warns loudly naming the fix. Guarded by
   `test/scanner-fuzz.js` (known-value oracle).
4. **Reactivity core changes require the full test suite AND extreme care.**
   The capture machinery (`withCapture`/`withSink`/`gDirtyKeys` in
   `packages/spark/src/index.js` ~L935–1027) produced three shipped bugs in
   one week (0.27.12 infinite loop, 0.27.13 prop stringification, 0.27.14
   each-in-if dead reconciliation). Its failure mode is *silence*.
5. **spark-ssr render-path changes: run `packages/spark-ssr/test/bench.js`**
   before and after. The 0.7.0 numbers to defend: big page ~6,900 req/s,
   1000-row render ~4.4 ms.
6. **Release tags: push ≤3 per `git push`** — more and GitHub silently skips
   ALL tag-triggered publish workflows. Verify the npm registry, not CI green.
7. **Docs row lifecycle:** the long-held docs#limits audit shipped post-1.0
   (7ba0986). From here: a fix that closes a limitation deletes its row in
   the same PR; a newly discovered constraint adds its row immediately
   (spark-brain §6).
8. **The core's full export line is de-facto public API.** `index.js` exports
   `mount, unmount, component, store, derived, subscribe, evaluate,
   interpolate, parseSFC, scopeCss, inspectStores, lifecycle` (single
   `export {}` at file end) — and the website playground imports `parseSFC` +
   `scopeCss` directly (`website/src/playground.js:16`). The M3 core split
   must preserve every name on that line, and the M4.1 freeze review must
   bucket each one (stable/experimental/internal) — none are undocumentable
   internals, something already consumes them.

## Known-but-unfixed (don't rediscover these)

(Fixed in 0.29 and pruned from this list: frozen import props and the
hydrating loop-row prop gap — whole-value `{expr}` props are reactive now.
See pitfalls.md "Fixed at v1-prep".)

- **SSR never runs a page's own `<script>`** — compute display fields in the
  MODULE data source, not the page script.
- **Hydration can rebuild a component's host element while detached** — never
  cache `document.querySelector` results in `onMount` for event targets;
  delegate from `document`/`window` + `e.target.closest()`.
- **Dual-package hazard**: duplicate nested `spark-html` installs (lockfile
  drift) → separate `stores` Maps → "store not created" in prod only.
  spark-html-bun 0.1.5 has a resolve-plugin fix; root cause is that some
  companions declare spark-html as a hard `dependency` (router, ssr) instead
  of `peerDependencies` (persist does it right). Since 0.30.0 the core WARNS
  on a second copy (`globalThis.__SPARK_CORE__` in reactivity.js) and
  `npx spark-html doctor` scans for it; the structural fix (peerDeps flip)
  shipped in the 1.0 wave. The same drift bites the test suite: a stale nested copy
  can mask a failure that a clean CI install exposes (see the release-checklist
  memory) — dedupe before tagging.

(spark-ssr's own list shortened by the San-App audit: **live-on-raw-writes**
shipped in ssr 1.3.1, **auth-table-as-SSR-source scoping** + **dev-analyzer
false positive** in ssr 1.3.2 — see pitfalls.md "San-App port audit".)

- **`bind:value` in `display:none` container (bugs.md #11) and bound `<svg>`
  width/height wiped on hydrate (bugs.md #1) are UNCONFIRMED** — 2026-07-15
  repro attempts on 1.7.0/1.8.0/1.8.1 all pass (client-only, prerender
  hydrate, spark-ssr hydrate, layout hydrate, template-if-nested, faithful
  San-App wizard shape, real Chromium). Correct behavior is pinned in
  `test/repro-bugs.js` (`test_pin_hidden_bind_and_svg`). Docs rows marked
  "(unconfirmed)". Reopen ONLY with a minimized repro; don't burn hours
  re-attempting — the shapes tried are listed here.
- **`{expr}` in numeric SVG attributes logs browser parse errors** — raw
  templates pass through `innerHTML` before interpolation, and browsers
  validate SVG lengths at parse time, so `<svg width="{size}">` logs
  "Expected length" console errors (value still patches correctly after).
  Cosmetic. Docs row in #known-issues; fix pattern: literal SVG attrs +
  CSS sizing (see San-App components/wordmark.html). Found 2026-07-15.
**This list IS the bug tracker now** (mirrored user-facing in the website docs'
`#known-issues` table). The old repo-root `bugs.md` and `examples/San-App/bugs.md`
were REMOVED (2026-07-14) after consolidating everything here — do not look for
them. The `#N` labels above are historical ids from those files, kept only for
git-history cross-reference. When you fix one of these, delete its bullet here
AND its row in `website/public/components/docs-body.html` (`#known-issues`), per
the row-lifecycle rule. Always verify a "fixed" claim against the actual source
before trusting it — the img-src bug carried a false "fixed" mark for two days.

## Deep references (load on demand)

- `references/architecture.md` — core runtime internals (expression pipeline,
  script rewriter, reactivity/capture, directives, components, CSS scoping)
  and spark-ssr internals (opcode renderer, server, hydration, schema).
- `references/packages.md` — all 22 packages: role, version, dependency shape.
- `references/workflows.md` — test/e2e/size/bench/release/debugging workflows.
- `references/pitfalls.md` — the full bug history with root causes; what each
  one taught; browser-testing setup on this machine.

**spark-ssr API-only program (`improve-spark-ssr.md`, 2026-07-12) — LANDED;
the plan doc is no longer on disk, this paragraph is the record.** spark-ssr
as an API-only backend, an owner-sanctioned override of the §5 "no new
spark-ssr feature domains" denial. In the tree: `api` mode (a page answers
with its data as JSON) by block attribute (`<spark-ssr api>`), CLI
(`--api`, `--api --html`) or `spark.json`, per-page `<spark-ssr render>`, the
branded `GET /` index, `GET /api/health`, declarative rate limits inline
(`rate="100/1m"`, no config needed) and tiered in `spark.json`
(`src/ratelimit.js`), and OpenAPI components + a typed client from the
inferred schema (`src/screens.js`: `schemaComponents`, `tsType`). Spends zero
core budget. Still open: a shared (multi-instance) limiter is a
`middleware.html` job by design; authored `api/` endpoints have open shapes
in OpenAPI.

**Security hardening pass (2026-12-14) — spark-ssr 1.7.0 + core 1.10.2.**
A whole-monorepo audit; posture of record is `packages/spark-ssr/SECURITY.md`
(+ root `SECURITY.md` = reporting policy), every item pinned in
`packages/spark-ssr/test/security.js`. What changed in spark-ssr: (1) ONE
guard check for every door into a page's data — `failedGuard`/`guardJson` in
page.js cover servePage, `/__spark/data`, `/__spark/page` and api-mode JSON
(the data endpoint used to skip guards: an anonymous caller read admin rows);
(2) query-string names are the weakest names in scope (`buildScope` puts
them first; a guard is evaluated without the ones still bare — `__typed`);
(3) auth-table role columns (`is_admin`/`role`) are server-owned (`writable`
in crud.js) and `tableRows` strips `password`; (4) sessions carry `iat` and
expire (`auth.maxAge`, default 30 d — pre-1.7 cookies read as signed out);
(5) `crossSiteWrite` in server.js refuses a cookie-carrying write whose
Origin is not this host (`trustProxy` → X-Forwarded-Host; `cors` list;
`csrf:false`); (6) `harden()` puts nosniff / X-Frame-Options /
Referrer-Policy (+HSTS over https) on every response, `"headers"` in
spark.json merges; (7) uploads that a browser could run download in a CSP
sandbox (`INLINE_UPLOAD`); (8) the root static fallback is an extension
ALLOWLIST (`ASSET_EXT` in static.js) and never serves server-only modules
(`app.serverFiles`); path checks use `inside()` (no sibling-prefix match);
(9) `req.ip` ignores X-Forwarded-For unless `trustProxy`; login is limited
per address AND per account, with a dummy hash verify for unknown accounts;
(10) OpenAPI/client.ts run after middleware, `"openapi": false` removes them.
Core 1.10.2: `safeUrl` in index.js — a BOUND href/src/action/formaction that
is a `javascript:` URL renders empty (one regex over name+value; render.js in
spark-ssr carries the identical function — keep in sync). +45 gz →
**18,427/18,432 (5 headroom)**, funded partly by trimming the `:attr` error
message. Test: `test/safe-url.js`. Also: sharp ^0.35.5 (image/manifest
1.0.1), publish workflows refuse refs other than main/tags, read-only
`permissions` on the non-publish workflows, dependabot. esbuild/terser
were left alone in that pass; bumped 2026-12-14 to 0.28.2 / 5.51.4 after
measuring that the built dist is BYTE-IDENTICAL (same md5) under both.

**First paint (2026-12-14) — the instrument and two non-core wins.**
`bench/first-paint/run.mjs` (30 cold loads/page, rotated, paired 95% CI,
`--latency`, `--against <ver>`) replaces single-sample fp reads; result
block in benchmarks.md. Findings: on localhost spark paints ~20 ms after
vanilla (runtime compile + mount + one frame) and nothing outside the core
moves that; on a network the gap was one round trip per component nesting
level. spark-html-bun 1.2.0 `componentPreloads` (build only; static
`import=` outside any `<template>`, followed through nested components, max
16, `preload:false` opts out) emits `<link rel="preload" as="fetch"
crossorigin>` — the runtime's fetch reuses it (same URL + mode; a URL that
differs by escaping, e.g. `@` vs `%40`, silently misses). `async` on the
page's module script (client template, create-app 1.2.1) lets it run before
the stylesheets finish — `mount()` already waits for DOMContentLoaded — and
brings fp level with vanilla at 40/100 ms latency. Not auto-added by the
build: it changes execution order for pages with several scripts.

**Core 1.10.3 (2026-12-14) — the two reserved deletions + the loop-row
literal-src fix, 18,282/18,432 (150 headroom).** A brace-bearing
`src`/`poster` is now dropped in `analyzeElement` (it used to be dropped only
in `resolveImportNode`, for an import's own markup): a row template kept the
raw attribute, so the pristine ×64 chunk fragment (`insertChunk`, also built
by the idle warm-up for an EMPTY list) sat in the live document and the
browser requested `/%7Bt.thumbnail%7D`. Found by `e2e/examples.spec.js` on
its first run (tabtube); pinned in repro-bugs.js `test_bug_loop_row_literal_src`
(+13 gz). No other behavior a documented page relies on changed. (1) The
undocumented legacy inline-component form is gone: an element is a component
only through `import=` / `component()` (`isSparkComponent` no longer scans
children for `<script>`/`<style>`, `bootComponent` no longer reads
`:scope > script|style`) — −94 gz. (2) The "dep set shrank" console.error in
`withSink` moved out of the runtime into `test/fuzz.js` (`depSetShrank`,
checked after every mutation; red-verified by adding `set.clear()`) — −64 gz.
The headroom is for FIXES; the 25-byte rule and delete-to-fund still apply.

**spark-ssr 1.7.1 (2026-12-14) — 1.7.0 REGRESSION, same day.** 1.7.0's
buildScope let a planned source replace an ambient. dataPlan can hold a
fallback entry named `session` (the ssr template's admin page: table="users"
+ {session.email}); before 1.7.0 the `scope[p.var] !== undefined` check hid
it because session was already null. With it running, signed-out `session`
became `[]` (truthy) and guard="session" let every visitor into /admin
("Signed in as" empty, sign-out and posting dead). Rule now, in buildScope:
a source never replaces the page script's values, `path`/`flash`/`session`,
or a route param — only a bare query-string name yields. Lesson: the 1.7.0
guard tests all used `session && session.is_admin`, which `[]` fails by
luck; the suite now drives the REAL scaffolded template (security.js
"template: the database blog…") and e2e/templates.spec.js asserts signed-out
/admin lands on /login, then posts and signs out.

**1.10.1 (2026-12-14) — a cross-origin import no longer blocks its page.**
`resolveImports` (index.js) does not await an import whose path is
`http(s)://…`: the placeholder waits cloaked (walk kind 7 skips it), and when
the fetch lands the host is placed and, if its owner has booted, booted there
plus `scheduleRerender`. The prerenderer still awaits. Before this, a
component was placed only after EVERY nested import resolved
(`await Promise.all([...inSlots, resolveImports(host)])`), so the site's one
jsdelivr import (home.html URL-import tab) left `/` blank after a client
navigation for as long as the CDN took, and on first load kept `mount()`
from booting anything. Present since long before 1.10 (same on 1.9.1). Test:
`test/remote-import.js`. gzip 18,382/18,432 (50 headroom). The 1.10.0
definitive (owner, same system as 1.9.1): CPU geomean 1.172×, run memory
1.46× — no change; published tables carry it.

**1.10 (2026-12-13) — the three items 1.9 deferred, decided and landed:**
(1) CORE 1.10.0 — props are visible WHILE the child's script runs (was the
"Props are applied after the script runs" limit, corpus `hn-…`). Two parts,
both in component.js: `makeScope` seeds passed values into `raw` and the
set trap swaps the passed value in for the default on an `export let`'s
first write (`init`); `bootComponent` defers a child whose owner's script is
still importing (`a.__sparkScriptReady.then(() => bootComponent(el))`) so
the answer does NOT depend on whether the parent has an import — the half
fix proposal-1.9 §11 warned against. A private `let` is still never set by a
prop. `let total = items.length` is now a snapshot of the FIRST value, not
of the default; `$:` is still how to follow a prop (the LSP hint says so).
+67 gz → 18,330/18,432. (2) spark-ssr 1.6.0 — ONE RULE for a page script: a
handler-free page runs it on the server as the same code the browser would
run: static `import` is rewritten to an awaited import (`serverImports` /
`importFor` in page.js; `/x.js` = public/ then root, `./x` = pages/, else a
package), `useStore()` is an empty per-request object, `onMount` never runs.
A layout script with import/useStore no longer 500s handler-free pages.
(3) spark-ssr 1.6.0 — D5 resolved the non-scanner way: every returned
let/const/var goes through a `typeof` guard, so a line-leading `let` inside a
callback is just undefined instead of discarding the script. The scanner is
untouched. e2e also runs the corpus + relocation gate in Firefox and WebKit
(`E2E_BROWSER`, e2e.yml `browsers` job).

**spark-ssr 1.5.0** (2026-12-13): OpenAPI `components.schemas`
(`<Name>` row + `<Name>Input` per table; auth `password` is input-only),
inserts documented `201`, `client.ts` exports the types and returns
`TypedResponse<T>` (still a `Response`); the CLI accepts `--api` / `--html`
(it rejected them, though the guide documented `start --api`); an inline
`rate=` creates the limiter on demand (it was ignored unless `spark.json` set
`rateLimit`). Tests: ssr.js "rate limit:" ×3, "cli: --api", OpenAPI schema
asserts. Website: shell imports are absolute (`/components/…`), so a blog post
opened by its URL hydrates — do NOT add `<base href="/">` there, the docs'
58 `href="#…"` links would then resolve to `/`. e2e pins it. Root `LICENSE`
(+ one per package) added.
Previously **1.4.1** (2026-12-13, released with core 1.9.0): a string
prop that the client's coerce() would re-type is serialized JSON-quoted
(`serializeProp`; spark-prerender 1.0.1 carries the same fix), top-level
functions of a server-run page script reach the template (typeof-guarded), a
page script that does not compile on the server gets a 500 that names the
fix, and a hydrated page keeps `<form redirect= flash=>`.
Previously **1.4.0** (2026-07-15): `_layout.css` pairs like page css —
every `_layout.css` on a page's layout chain is linked (outermost first, page
css last so the page wins ties). Found in the San-App redesign: layout css was
silently ignored (shell() only paired `page.key + '.css'`), so `_layout.css`
rules (e.g. the nav badge positioning) never applied. Pinned in test/ssr.js
"layouts (§2)". Bench after: big 9.1k req/s, 1000-row 4.75 ms — floors held.
Previously **1.3.5** (same day): jobs run with a liveDb-wrapped handle - writes broadcast live + invalidate caches, HOOKLESS (flushLive(1): never chains further job hooks, so a job writing its own trigger table cannot loop). Found removing San-App's workarounds: notify-payout inserted notifications no open tab ever saw. **1.3.4** (same day): falsy non-boolean boolean-attr
omitted server-side (mirrors core BOOL_ATTRS in render.js — keep lists in
sync); an interactive page with ZERO data sources now hydrates
(shouldHydrate no longer gates on plan.length — was a silent dead page);
liveDb `writeEvent` classifies CTE-led (`WITH … INSERT/UPDATE/DELETE`) and
comment-led writes (the 1.3.1 feature reviewed 2026-07-15: design sound —
per-request coalescing, finally-flush, opt-in gating, spread-safe handles —
these two classifier gaps were the only real findings). 1.3.3 = upload EXIF
orientation. **spark-html core CURRENT: 1.9.1** (2026-12-13, `1827ee2`; published by
running publish-npm.yml by hand on main — there is NO `v1.9.1` tag unless the
owner pushes one, and pushing it re-runs a publish that fails on "version
exists"): same-day fix of two 1.9.0 regressions. (1) A placeholder no
component authored reads its `{…}` attributes as values again — 1.9.0 never
delivered them, so server-rendered object props hydrated to nothing (the
generated SSR blog's post cards). (2) A child's render before its owner has
pushed props is provisional and reports nothing — 1.9.0 logged "x is not
defined" for script-less children on hydrated interactive pages. gzip
18,263/18,432. spark-ssr / spark-prerender needed no release.
**1.9.0** (2026-12-13, PR #3, tag at
`a691d87`): convergence — no new feature, syntax or API. Of 43 defects the
audit reproduced on 1.8.2, 38 are fixed, 4 are documented limits and 1 is a
warning plus a docs fix; props/slots follow one rule; the dev overlay is the
on-demand `dist/overlay.js`; gzip 18,223/18,432. Released with it and
registry-verified (every published file identical to `a691d87`): spark-ssr
1.4.1, spark-prerender 1.0.1, language-server 1.5.0, devtools 1.2.0
(spark-html-bun 1.1.1 went out first, from `49f3077`). NO definitive windowed
run was made for 1.9.0, so perf claims stay the 1.8.0 definitive. The PR
check named `bench` is the spark-ssr floor gate, NOT client speed. The client
gate (speed-gate.yml: CI runner, count=8, xvfb) was run by hand after the
releases: CPU geomean 1.190× on 1.9.0 and 1.212× / 1.236× on 1.9.1, inside
the 1.191–1.251 band of the eleven 1.8.2 nightlies — no change. First paint
read 1.55× (1.9.0), then 2.41× = GATE FAIL and 1.67× on 1.9.1; a headless
A/B over 60 alternating rounds put 1.8.2 / 1.9.0 / 1.9.1 at 86.5 / 86.8 /
87.4 ms, so the fail was the single-sample noise benchmarks.md documents
(1.8.2 itself read 2.27× once). The owner then ran the 1.9.1 DEFINITIVE
(2026-12-13, count=25 windowed, Omarchy + the distro's Chromium — a
different system from every earlier ledger block): CPU geomean 1.170×, run
memory 1.47×, first paint 2.06× single-sample. README, core README, docs
Performance and the home page carry that table; first paint is left out of
it on purpose and the old "first paint at parity" line is retired (it
described the previous system). bench/krausest/run.sh now finds the
distro's `chromium` when there is no snap and stops early when no browser
exists. Lessons: pitfalls.md "1.9
convergence"; release post: website blog `1-9-0-what-you-write-is-what-renders`.
Previously **1.8.2** (2026-07-15, three fixes):
(1) BOOL_ATTRS presence-toggle for falsy non-booleans in runElementPlan
(`disabled|checked|selected|readonly|required|multiple|hidden|open` — the
SSR render.js list must match); (2) resolveImportNode blanks brace-bearing
src/poster after innerHTML (plan pre-built via buildElementPlan) — no more
literal %7Burl%7D fetch; (3) claim-once gate on resolveImportNode (rides
__sparkImportPath) kills the nested-block double-resolve that evaluated
loop-var props against the outer scope ("h is not defined" in an each
inside a template-if). Regression tests: repro-bugs.js + loop-imports.js +
ssr.js; gzip refunded to exactly 18,432/18,432 via message trims. San-App
(untracked) runs workaround-free + live-only on the published packages —
pitfalls.md "Known-issues sweep" has the root causes, the harness traps
(size gate = gzip level 6; dom-shim selector/brace quirks), and the
live-vs-refresh() rule.
Previously: **1.3.2** (registry-verified 2026-07-14). Post-1.3.0
patches, both from the `examples/San-App` port audit (pitfalls.md "San-App
port audit"): **1.3.1** = `live` broadcast on custom-endpoint raw
`db.query()` writes; **1.3.2** = auth-table-as-SSR-source scoping (security) +
dev-analyzer JS-globals false positive. Tags `ssr-v1.3.1` / `ssr-v1.3.2`.

Prior roadmap: NO ACTIVE PROGRAM — `speed-up-extended.md` (the FIFTH
speed program) closed 2026-07-11 as **core 1.7.0, released by owner
override**: the definitive (count=15 windowed) read **1.223×, OVER the
pre-registered <1.20 SHIP bar**; it parked per beat-or-no-release, then
Wilkin overrode same day for the release's real content — the warm
battery now runs in the rAF→setTimeout(0) slot, strictly post-paint AND
pre-interaction (bare rIC failed the fp A/B +13 ms ×3; rAF→rIC lost the
idle race, update10th 1.37), killing the ~13 ms mid-click tier-up on the
first big op — plus E1 path-op call elision, E3 identity pre-trim, swap
1.23 / remove 1.13. Run-mem holds 1.45×, ready 1.75×, gzip
**18,432/18,432 — the ceiling to the byte, ZERO headroom**. Standing
Wilkin order at close: **the <1.20 bar stays OPEN — new proposals
welcome**, entering via spark-brain §5; the one designed-but-unfunded
lever is E2 inert rows (needs ≥150 gz ⇒ harvest or deletion first; doc
§9). `benchmarks.md` holds the 1.7.0 CURRENT verdict; the geomean is
NOT the 1.7.0 claim (within band of 1.239) — the battery fix is.
The SIXTH program (`beat-1-20-speed.md`, untracked root doc = its
ledger) ran 2026-07-11 and **PARKED AT RECEIPTS** per its own
pre-registration: standing count=8 headless receipt geomean **1.192 >
the ≤1.17 fire bar** — the definitive one-shot was NOT burned, no
1.8.0. What landed (commit 75c0b02 on main, UNPUSHED): the W1 pivot —
krausest impl on idiomatic in-place mutators + the **onMutate scope-key
pin fix** (in-place array/object mutation of a top-level scope value now
rides the narrow dirty-key lane instead of forcing a full component
pass; aliases collected; nested/Map/Set still full-pass; alias+nested
convergence tests in loops.js) — update10th receipt 1.36→1.11 (script
Δ18→Δ5 ms), swap parity ~1.23 (its 11.8 ms bench script = the harness's
4× CPU throttle over ~2.9 ms real). Funded in-commit: dual-package
message tightened, MUTATORS Set→object, Reflect.get→t[k], Symbol()
descriptions → gzip **18,402/18,432 (30 headroom)**. W1's full mutator
interceptor stays parked (+119 gz vs ~74 findable); W2/E2 needs ~320 gz
— no named source. **Round 7 (same day) went TERMINAL:** S0' banked −46
more (18,356/18,432, 76 headroom, commit a8f221c); E2 closed by
arithmetic (effective form 300–500 gz vs ≤156 findable; cheap form
thins to noise); W3b.1 prebuild measured flat and reverted. Wilkin then FIRED the
override — **the definitive landed 1.185× (count=25 windowed) < the
1.20 bar → RELEASED as core 1.8.0** (tag v1.8.0, 79c9937,
registry-verified 2026-07-11): in-place mutation pinned to scope keys
(the idiomatic style IS the fast path), update10th 1.36→1.12, gzip
18,356/18,432 (76 headroom). Memory 1.46/1.76 = rounding band; fp A/B
parity (forward-order +18 ms was order bias — reverse drive order).
**Upstream PR #2048 MERGED 2026-07-11** — spark-html is listed in the
official js-framework-benchmark; bump its impl to ^1.8.0 via a fresh
fork PR. benchmarks.md CURRENT = the 1.8.0 block (1.7.0 → FINAL);
beat-1-20-speed.md stays at repo root as the round-6/7 ledger.
