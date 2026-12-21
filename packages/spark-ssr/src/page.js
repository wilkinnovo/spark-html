/**
 * The page render pipeline: scope building (ambients + page <script> + data
 * plan + relations), the HTML shell (importmap/mount/head), source
 * resolution, the response-cache fast path, streaming for list pages, the
 * <spark-flash>/<spark-pager>/<spark-search> post-passes, guards and
 * auto-404 — servePage() end to end.
 *
 * makePage(app) closes over the serve() context bag; the response-cache
 * policy lives in ./cache.js.
 */
import { join, resolve, dirname } from 'node:path';
import { existsSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { renderFragment, renderFragmentTo, evalExpr } from './render.js';
import { urlSource, globSource, moduleSource } from './sources.js';
import { singular } from './parse.js';
import { readFlash, FLASH_COOKIE } from './session.js';
import { escapeHtml } from './screens.js';
import { clientComponent } from './hydrate.js';
import { parseHTML } from 'linkedom';
import { makeCachePolicy } from './cache.js';
import { inside } from './static.js';
import { renderHead } from 'spark-html-head/ssr';

const AsyncFunction = (async () => {}).constructor;

export function makePage(app) {
  const { root, config, db, secret, quiet, live, sourceCache, sseEnc } = app;
  const { pageCacheTtl, pageCacheable, pageTables } = makeCachePolicy(app, shouldHydrate);

  const namesOf = (code) =>
    [...String(code).matchAll(/^\s*(?:let|const|var)\s+([a-zA-Z_$][\w$]*)/gm)].map((m) => m[1]);
  // Top-level functions reach the template too (they silently rendered
  // empty). Same line-anchored scanner, so a NESTED function at a line start
  // is over-matched — returned through a typeof guard, it is just undefined
  // instead of a ReferenceError that discards the whole script.
  const fnNamesOf = (code) =>
    [...String(code).matchAll(/^\s*(?:async\s+)?function\s+([a-zA-Z_$][\w$]*)/gm)].map((m) => m[1]);

  // ONE RULE for a page <script>: it is the same code whether the page
  // hydrates (it runs in the browser) or not (it runs here, per request). So
  // what a client script may write must work here too:
  //   • a static `import` (not legal in a function body) becomes an awaited
  //     dynamic import of the same module, its names declared in place;
  //   • `useStore(name)` is an empty object for the request — stores are
  //     browser state, there is nothing in them on the server;
  //   • `onMount(fn)` never runs — there is no mount.
  // The same line-anchored scanner as namesOf: an import statement starts a
  // line. Returns the rewritten code and the names it declared.
  const IMPORT_RE = /^([ \t]*)import\s+(?:([\w$*{},\s]+?)\s+from\s+)?(['"])([^'"\n]+)\3[ \t]*;?/gm;
  function serverImports(code) {
    const names = [];
    let n = 0;
    const out = String(code).replace(IMPORT_RE, (_, indent, clause, q, spec) => {
      const load = `await __import(${JSON.stringify(spec)})`;
      if (!clause) return `${indent}${load};`;
      const m = `__m${n++}`;
      const parts = [`const ${m} = ${load};`];
      const named = clause.match(/\{([\s\S]*)\}/);
      const rest = clause.replace(/\{[\s\S]*\}/, '').split(',').map((x) => x.trim()).filter(Boolean);
      for (const r of rest) {
        const ns = r.match(/^\*\s+as\s+([\w$]+)$/);
        const name = ns ? ns[1] : r;
        names.push(name);
        parts.push(`const ${name} = ${ns ? m : m + '.default'};`);
      }
      if (named) {
        const pairs = named[1].split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.split(/\s+as\s+/));
        names.push(...pairs.map(([imp, local]) => local || imp));
        parts.push(`const { ${pairs.map(([imp, local]) => (local ? `${imp}: ${local}` : imp)).join(', ')} } = ${m};`);
      }
      return indent + parts.join(' ');
    });
    return { code: out, names };
  }
  // Where a page script's import points on the server. `/x.js` is the URL the
  // browser would fetch: public/ first, then the project root. `./x.js` is
  // relative to the pages folder. Anything else is a package (or node:…),
  // resolved from the project.
  async function importFor(spec) {
    if (/^(node:|bun:|https?:)/.test(spec)) return import(spec);
    let file = null;
    if (spec.startsWith('/')) file = [join(root, 'public', spec), join(root, spec)].find((f) => existsSync(f));
    else if (spec.startsWith('.')) file = resolve(app.pagesDir, spec);
    else {
      try { file = Bun.resolveSync(spec, root); } catch { return import(spec); }
      return import(pathToFileURL(file).href);
    }
    if (!file || !existsSync(file)) throw new Error(`page <script> imports "${spec}", which is not a file under public/ or the project root`);
    if (!inside(root, resolve(file))) throw new Error(`page <script> imports "${spec}", which is outside the project`);
    return import(pathToFileURL(file).href + (live ? '?v=' + statSync(file).mtimeMs : ''));
  }

  // Compiled once per parsed page (§3): pd is the mtime-invalidated cache
  // entry, so hanging the AsyncFunction off it recompiles exactly when the
  // file changes — not on every request.
  async function runPageScript(pd, req) {
    if (!pd.scriptFn) {
      const { code, names: imported } = serverImports(pd.code);
      // Every let/const/var that starts a line is returned to the template (a
      // line scanner, by design). One declared inside a callback is not in
      // scope at the return — through a typeof guard it is just undefined,
      // instead of a ReferenceError that discards the whole script.
      const names = [...new Set(namesOf(code))].filter((n) => !/^__m\d+$/.test(n) && !imported.includes(n))
        .map((n) => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`);
      const fns = fnNamesOf(code).map((n) => `${n}: typeof ${n} === 'function' ? ${n} : undefined`);
      try {
        pd.scriptFn = new AsyncFunction('req', 'db', 'fetch', 'mail', '__import', 'useStore', 'onMount',
          code + '\n;return { ' + [...imported, ...names, ...fns].join(', ') + ' };');
      } catch (e) {
        throw new Error(`page <script> does not compile on the server (${e.message}). A page with no handler and no bind: runs its <script> on the server, per request, as the body of an async function.`);
      }
    }
    const stores = {};
    try {
      return await pd.scriptFn(req, db, app.makeAppFetch(req), app.mail, importFor, (name) => (stores[name] ||= {}), () => {});
    } catch (e) {
      if (!quiet) console.warn(`[spark-ssr] page <script> threw: ${e.message}`);
      if (live) e.__sparkPageScript = true;
      return {};
    }
  }

  // Hydrate any interactive page with data sources — table, SQL, URL, glob or
  // module. Sources that read the database (table/SQL/query) still need `db`;
  // file globs, URLs and modules hydrate without one. A page's own <script> no
  // longer opts out: it becomes the client component's script (ambient helpers
  // injected, missing handlers synthesized), so authored pages hydrate too.
  const DB_SOURCE = new Set(['table', 'query', 'sql']);
  function shouldHydrate(pd) {
    // An interactive page hydrates even with ZERO data sources — it's a
    // client page that happens to live in pages/. Gating on plan.length
    // served a dead page: handlers/binds stripped server-side, no client
    // component, no warning (relocation gate: the same file works client-only).
    if (pd.navigation) return true;
    if (!pd.analysis.interactive) return false;
    const needsDb = pd.plan.some((p) => p.source && DB_SOURCE.has(p.source.kind));
    return !needsDb || !!db;
  }

  // Open Graph completeness (Tier 3): og:title / og:description derive from
  // the lifted <title> and description unless the page overrides them.
  function withOgTags(head) {
    let out = head;
    const title = (head.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
    const desc = (head.match(/<meta\b[^>]*\bname\s*=\s*["']description["'][^>]*\bcontent\s*=\s*["']([^"']*)["']/i) || [])[1]
      || (head.match(/<meta\b[^>]*\bcontent\s*=\s*["']([^"']*)["'][^>]*\bname\s*=\s*["']description["']/i) || [])[1];
    if (title && !/property\s*=\s*["']og:title/i.test(head)) {
      out += `\n<meta property="og:title" content="${title.trim()}">`;
    }
    if (desc && !/property\s*=\s*["']og:description/i.test(head)) {
      out += `\n<meta property="og:description" content="${desc}">`;
    }
    return out;
  }

  // Split point the streaming path (§7) uses to get the shell's prefix and
  // suffix around the body.
  const SHELL_MARK = '\u0000SPARK_BODY\u0000';

  function shell(page, body, { navigation, hydrate, mount, headExtra = '', scripts = '', routeParamsQS = '' }) {
    const title = page.key === 'index' ? 'Spark' : page.key.split('/').pop().replace(/\[|\]/g, '');
    const cssRel = page.key + '.css';
    const hasCss = existsSync(join(app.pagesDir, cssRel));
    // Layout css pairs exactly like page css: every folder on the page's
    // layout chain with a `_layout.css` gets its stylesheet linked,
    // outermost first and BEFORE the page's own css, so a page rule wins
    // ties with its layouts. (Before this, a `_layout.css` sitting next to
    // `_layout.html` was silently ignored — a file-pairing trap.)
    const layoutCss = [];
    {
      const dirs = page.key.split('/').slice(0, -1);
      let rel = '';
      if (existsSync(join(app.pagesDir, '_layout.css'))) layoutCss.push('/_layout.css');
      for (const d of dirs) {
        rel = rel ? rel + '/' + d : d;
        if (existsSync(join(app.pagesDir, rel, '_layout.css'))) layoutCss.push('/' + rel + '/_layout.css');
      }
    }
    // The importmap must precede EVERY module script in document order (a
    // later one is ignored), so the whole module story lives in <head>:
    // importmap → the page's own client scripts → mount. Page scripts are
    // the app's bootstrap (store()/theme() setup) and modules execute in
    // document order, so they run before components boot — same contract as
    // a hand-written main.js that ends with mount().
    const needModules = mount || scripts.includes('<script');
    const imports = {};
    for (const dep of ['spark-html', ...app.familyDeps]) {
      const info = app.moduleEntry(dep);
      if (info) imports[dep] = `/@modules/${dep}/${info.entry}`;
    }
    const importmap = needModules
      ? `<script type="importmap">${JSON.stringify({ imports })}</script>\n`
      : '';
    const mountJs = navigation
      ? '<script type="application/json" id="__spark-route">' + JSON.stringify(navigation).replace(/</g, '\\u003c') +
        '</script>\n<script type="module">import { start } from "/__spark/navigation.js"; start();</script>\n'
      : mount
      ? `<script type="module">import { mount } from 'spark-html'; mount();</script>\n`
      : '';
    // Fail-loud dev layer (live mode ONLY — production responses ship none
    // of this): server-side warnings mirrored into the browser console, and
    // the spark-html-devtools diagnose module (typos, hydration drift,
    // duplicate-core banner). `<` is escaped so no event string can close
    // the script tag early.
    const devDiag = live
      ? `<script type="application/json" id="__spark-dev-events">${JSON.stringify(app.devEvents || []).replace(/</g, '\\u003c')}</script>\n`
        + `<script type="module" src="/__spark/diagnose.js"></script>\n`
      : '';
    const head =
      '<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      (app.themeInit ? app.themeInit + '\n' : '') +
      (/<title\b/i.test(headExtra) ? '' : `<title>${title}</title>\n`) +
      (headExtra ? headExtra + '\n' : '') +
      (app.fontTags ? app.fontTags + '\n' : '') +
      importmap +
      (scripts ? scripts + '\n' : '') +
      mountJs +
      devDiag +
      layoutCss.map((href) => `<link rel="stylesheet" href="${href}">\n`).join('') +
      (hasCss ? `<link rel="stylesheet" href="/${cssRel}">\n` : '');
    // A hydrating page host carries BOTH `import` and `name` — that is the
    // runtime's flash-free hydrate contract (same as spark-prerender's
    // makeHydratable): the pre-rendered content stays visible while the
    // component is fetched and booted detached, then swaps in atomically.
    // `name` missing would make the runtime treat the rendered HTML as SLOT
    // content and project it next to the fresh render — duplicated live UI.
    const compName = page.key.replace(/.*\//, '');
    const pageImportPath = `/__spark/page/${page.key}${routeParamsQS ? '?' + routeParamsQS : ''}`;
    const host = navigation
      ? `<div import="spark-layout" name="spark-layout" data-spark-ssr>${body}</div>`
      : hydrate
      ? `<div import="${pageImportPath}" name="${compName}" data-spark-ssr>${body}</div>`
      : `<div data-spark-ssr>${body}</div>`;
    const reload = live ? app.RELOAD_CLIENT + '\n' : '';
    return `<!doctype html>\n<html>\n<head>\n${head}</head>\n<body>\n${host}\n${reload}</body>\n</html>\n`;
  }

  // Resolve one plan entry — table, query, named SQL, URL, glob, module —
  // honoring the block's cache="…" TTL.
  async function resolveSource(p, req) {
    const src = p.source;
    const ttl = (src.opts && src.opts.cache) || 0;
    if (src.kind === 'table') {
      if (!ttl) return app.tableRows(src.table, req, src.opts || {});
      const key = ['t', src.table, req.session?.id ?? '', req.query.q ?? '', req.query.sort ?? '', req.query.page ?? ''].join('|');
      const hit = sourceCache.get(key);
      if (hit) return hit.value;
      const rows = await app.tableRows(src.table, req, src.opts || {});
      sourceCache.set(key, rows, ttl, new Set([src.table]));
      return rows;
    }
    if (src.kind === 'query' || src.kind === 'sql') {
      const sql = src.kind === 'query' ? src.route.sql : src.binding.sql;
      const rows = await app.runSql(sql, req, ttl);
      return p.shape === 'list' ? [...rows] : rows[0] ?? null;
    }
    if (src.kind === 'url') {
      const key = 'u|' + src.binding.value + '|' + JSON.stringify(req.params) + '|' + (req.query.q ?? '');
      if (ttl) {
        const hit = sourceCache.get(key);
        if (hit) return hit.value;
      }
      const value = await urlSource(src.binding.value, req);
      if (ttl) sourceCache.set(key, value, ttl);
      return value;
    }
    if (src.kind === 'glob') {
      const key = 'g|' + src.binding.value;
      if (ttl) {
        const hit = sourceCache.get(key);
        if (hit) return hit.value;
      }
      const value = await globSource(src.binding.value, root);
      if (ttl) sourceCache.set(key, value, ttl);
      return value;
    }
    if (src.kind === 'module') {
      return moduleSource(src.binding.value, root, req, db, { watch: live });
    }
    return null;
  }

  async function buildScope(pd, req) {
    // `path`, `session` and `flash` are ambient — no query declares them. The
    // layout reads {session} for the signed-in user and {flash} (or the
    // <spark-flash> toast) for the one-shot message from the last redirect.
    // Request input goes in FIRST: a query key or route param is the weakest
    // name in scope. It must never shadow an ambient (`?session=`, `?flash=`,
    // `?path=`) or a declared source — `?owner=1` used to satisfy
    // guard="owner" without the `owner` query ever running.
    const scope = { ...req.query, ...req.params, path: req.path, flash: readFlash(req.headers.cookie, secret), session: req.session };
    const typed = Object.keys(req.query).filter((k) => !(k in req.params));
    // A page's <script> runs on the server (the escape hatch) UNLESS the page
    // hydrates — then it's the client component's script (handlers, not data),
    // so it must not run here. Its data still comes from the <spark-ssr> blocks.
    const own = pd.code && !shouldHydrate(pd) ? await runPageScript(pd, req) : {};
    Object.assign(scope, own);
    // What a source may NOT replace: a value the page <script> set, an
    // ambient, or a route param. The plan can hold a fallback entry under an
    // ambient's name — a page that declares table="users" and reads
    // {session.email} plans `session` from that table — and letting it run
    // turned a signed-out `session` (null) into an empty row list, which is
    // truthy: guard="session" let everyone in (the 1.7.0 regression). Only a
    // bare query-string name gives way to its source.
    const fixed = new Set(['path', 'flash', 'session', ...Object.keys(req.params)]);
    for (const p of pd.plan) {
      if (own[p.var] !== undefined || fixed.has(p.var)) continue;
      scope[p.var] = await resolveSource(p, req);
    }
    // Relations (§): each="c in post.comments" attaches the child rows onto the
    // parent object(s) via the inferred foreign key — no JOIN in the template.
    // Batched (§8): one `WHERE fk IN (…)` for the whole parent list, grouped
    // by FK in memory — a 50-post page is one round-trip, not 50. Identifiers
    // come from the parsed template (word chars only), so they're safe to
    // interpolate.
    for (const r of pd.analysis.relations || []) {
      const parent = scope[r.parent];
      if (parent == null) continue;
      const fk = singular(r.parent) + '_id';
      const targets = (Array.isArray(parent) ? parent : [parent])
        .filter((o) => o && o.id != null && o[r.rel] === undefined);
      if (!targets.length) continue;
      const ids = [...new Set(targets.map((o) => o.id))];
      let byId = new Map();
      try {
        const rows = await db.query(
          `SELECT * FROM ${r.rel} WHERE ${fk} IN (${ids.map(() => '?').join(', ')})`, ids);
        for (const row of rows) {
          const k = row[fk];
          (byId.get(k) || byId.set(k, []).get(k)).push(row);
        }
      } catch { byId = new Map(); }
      for (const o of targets) o[r.rel] = byId.get(o.id) || [];
    }
    // The names that are STILL nothing but a query-string value — what a
    // guard must not be able to read (failedGuard).
    Object.defineProperty(scope, '__typed', { value: typed.filter((k) => scope[k] === req.query[k]) });
    return scope;
  }

  // The dev banner for the silent-blank class of bug: "this page reads
  // {posts} but no source provides it — nearest source: published".
  function unresolvedBanner(unresolved) {
    const items = unresolved.map((u) =>
      `<code>{${escapeHtml(u.name)}}</code>${u.nearest ? ` — nearest source: <code>${escapeHtml(u.nearest)}</code>` : ''}`).join('; ');
    return '<div style="position:fixed;bottom:0;left:0;right:0;background:#7c2d12;color:#fed7aa;'
      + 'font:13px/1.6 monospace;padding:8px 14px;z-index:99999">'
      + `spark-ssr: this page reads ${items} but no source provides it</div>`;
  }

  // The first guard block this request does not satisfy, or null. ONE check
  // for every door into a page's data: the rendered page (servePage), its
  // hydration data (/__spark/data), its client component (/__spark/page) and
  // its api-mode JSON all call this — a guard that only covered the HTML let
  // an anonymous caller read an admin page's rows from the data endpoint.
  //
  // A guard is evaluated WITHOUT the bare query-string names: a guard that
  // names something the page never resolved (`guard="owner"`, `guard="ok"`)
  // would otherwise be satisfied by typing `?owner=1`. Route params, the
  // session, the page <script> and every declared source remain visible; a
  // guard that depends on a query value reads it through a source
  // (`ok = SELECT 1 FROM invites WHERE token = :token`).
  function failedGuard(pd, scope) {
    let g = null;
    for (const b of pd.blocks) {
      if (!b.guard) continue;
      if (!g) { g = { ...scope }; for (const k of scope.__typed || []) delete g[k]; }
      if (!evalExpr(b.guard, g)) return b;
    }
    return null;
  }
  // The same check for the non-HTML doors: null when the caller may read the
  // page, else the JSON refusal (401 anonymous, the guard's status or 403).
  async function guardJson(pd, req) {
    if (!pd.blocks.some((b) => b.guard)) return null;
    const denied = failedGuard(pd, await buildScope(pd, req));
    if (!denied) return null;
    const status = denied.status || (req.session ? 403 : 401);
    return new Response(JSON.stringify({ error: status === 401 ? 'unauthorized' : 'forbidden' }), {
      status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  }

  // Full-page response cache policy → src/cache.js (pageCacheTtl /
  // pageCacheable / pageTables destructured above).
  async function servePage(page, req, extra = null) {
    const pd = app.pageData(page);

    const navigating = req.headers['x-spark-navigate'] === '1' && req.method === 'GET' && !extra;
    const cacheKey = !navigating && !extra && req.method === 'GET' && pageCacheable(pd)
      && !(req.headers.cookie || '').includes('spark_')
      ? 'p|' + req.path + '|' + JSON.stringify(Object.entries(req.query).sort())
      : null;
    if (cacheKey) {
      const hit = sourceCache.get(cacheKey);
      if (hit) {
        return new Response(hit.value.html, {
          status: hit.value.status,
          headers: { 'content-type': 'text/html; charset=utf-8', ...(pd.navigation ? { vary: 'X-Spark-Navigate' } : {}) },
        });
      }
    }

    const scope = await buildScope(pd, req);
    if (extra) Object.assign(scope, extra.scope || {});

    // Declarative guard (§3): <spark-ssr guard="session" redirect="/login" />.
    // With auth configured, a bare `guard="session"` (no redirect, no status)
    // defaults to sending the visitor to /login with a ?next back to here —
    // the built-in login form returns them once they sign in.
    const denied = failedGuard(pd, scope);
    if (denied) {
      if (denied.redirect) return new Response(null, { status: 303, headers: { location: denied.redirect } });
      if (config.auth && !denied.status) {
        return new Response(null, { status: 303, headers: { location: '/login?next=' + encodeURIComponent(req.path) } });
      }
      return app.errorPage(denied.status || 403);
    }

    // Auto-404 (§3): a dynamic [param] page that looks up one row and finds
    // nothing IS a 404 — no need to hand-write <template else status="404">.
    // Only fires when the page reads that row as an object ({post.title}); an
    // explicit if/else branch in the PAGE ITSELF opts out (it renders its own
    // answer) — scanning pd.ownBody rather than the merged pd.html, so a
    // shared layout's own if/else (a nav's logged-in/out branch, say) can't
    // opt every page under it out of this. Form re-renders (extra.status)
    // are left alone regardless.
    if (!extra && page.segs.some((s) => s.startsWith('['))
      && !/<template\b[^>]*\b(?:else|else-if)\b/i.test(pd.ownBody)) {
      for (const p of pd.plan) {
        if (p.shape === 'row' && pd.analysis.memberRoots.has(p.var) && scope[p.var] == null) {
          return app.errorPage(404);
        }
      }
    }

    const hydrate = shouldHydrate(pd);
    // Component imports keep their host (import + name + props) on pages the
    // page host won't rebuild wholesale, so a client mount re-resolves them
    // and their own <script> comes alive (counters, demos, …).
    const hasComponents = /\bimport\s*=\s*"/.test(pd.html);
    const rctx = { loadComponent: app.loadComponent, keepImports: !hydrate, dev: live, hydrating: hydrate };
    let headExtra = pd.head ? renderHead(pd.head, (e) => evalExpr(e, scope)) : '';
    if (headExtra) headExtra = withOgTags(headExtra);
    // A [param] route's :id/:slug never appears in the URL's query string —
    // it's a path segment, matched into req.params by matchPage(). But the
    // client's hydration fetches (the generated `import __init from
    // '/__spark/data/<key>.js'` and its refresh()) are keyed by the page's
    // TEMPLATE path ("pin/[id]"), the same URL for every instance of the
    // route — so without forwarding req.params along as a query string, the
    // client-side data fetch can never know WHICH row this instance is for
    // (:id resolves to null, not "3"). Baked onto the host import path here;
    // threaded through by the /__spark/page/ and /__spark/data/ handlers.
    //
    // req.query rides along too, for the same reason: a data source that
    // reads req.query itself (a module/URL source, or a named SQL binding
    // using a bare :q-less scalar) renders correctly at SSR (this request's
    // real query string) but the client's own __init fetch otherwise carries
    // NONE of it — ?q=... silently became "" the moment hydration's initial
    // boot (not a later refresh(), which already reads location.search live)
    // re-ran the same sources.
    const routeParamsQS = new URLSearchParams({ ...req.query, ...req.params }).toString();
    const shellOpts = { hydrate, mount: hydrate || hasComponents, headExtra, scripts: pd.scripts, routeParamsQS };
    const headers = { 'content-type': 'text/html; charset=utf-8' };
    if (pd.navigation) {
      headers.vary = 'X-Spark-Navigate';
      const nav = pd.navigation;
      const tables = [...new Set(pd.blocks.filter(b=>b.table).map(b=>b.table))];
      const colsByTable = {};
      if (db) for (const t of tables) colsByTable[t] = await app.columnsOf(t);
      const liveTables = tables.filter(t => app.liveTables.has(t));
      const compile = role => clientComponent({ ...nav[role], key:page.key, navigation:role,
        tables, colsByTable, liveTables, auto:pd.blocks.find(b=>b.table && b.auto !== undefined)?.auto });
      const data = Object.fromEntries(pd.plan.map(p=>[p.var,scope[p.var]]));
      if (pd.analysis.needs.has('session')) data.session = req.session;
      const title = page.key === 'index' ? 'Spark' : page.key.split('/').pop().replace(/\[|\]/g, '');
      const { document } = parseHTML('<html><head>'+headExtra+'</head><body></body></html>');
      const managed = [];
      for (const node of document.head.children) {
        const name = node.getAttribute('name'), property = node.getAttribute('property');
        if (node.localName === 'meta' && /^(description|robots|og:.+|twitter:.+)$/i.test(name || property || '')) {
          managed.push({ attr:name?'name':'property', key:name || property, value:node.getAttribute('content') || '' });
        } else if (node.localName === 'link' && node.getAttribute('rel') === 'canonical') {
          managed.push({ attr:'canonical', value:node.getAttribute('href') });
        } else continue;
        node.setAttribute('data-spark-head','');
      }
      shellOpts.headExtra = document.head.innerHTML;
      const payload = { id:app.navigationBuild + nav.id, key:page.key, data, liveTables,
        title:document.querySelector('title')?.textContent ?? title, managed };
      if (req.headers['x-spark-view'] !== encodeURIComponent(page.key) || !navigating) payload.view = nav.view.compiled ??= compile('view');
      if (navigating) {
        // A branch can explicitly set an HTTP error status. In that case
        // fall through to the regular HTML response and browser navigation.
        if (!/<template\b[^>]*\bstatus\s*=/i.test(pd.html)) {
          return Response.json(payload, {
            headers: { 'cache-control': 'no-store', vary: 'X-Spark-Navigate, X-Spark-View' },
          });
        }
      }
      payload.layout = nav.layout.compiled ??= compile('layout');
      payload.routes = app.pages.map(p => p.segs);
      shellOpts.navigation = payload;
    }
    // A shown flash is consumed — clear the cookie so it appears exactly once.
    if (scope.flash) headers['set-cookie'] = FLASH_COOKIE('', { clear: true, secure: req.secure });

    // Streaming (§7): with the precompiled renderer (§1) a big list page can
    // flush its shell + head immediately and stream rows as they render —
    // lower time-to-first-byte and no whole-page string held in memory.
    // Production list pages only, and only when nothing needs the finished
    // body: no <spark-flash/pager/search> post-processing, no declarative
    // status= (a streamed status line is already sent), no cache store.
    if (!cacheKey && streamablePage(pd)) {
      const [shellPre, shellPost] = shell(page, SHELL_MARK, shellOpts).split(SHELL_MARK);
      const status = (extra && extra.status) || 200;
      const path = req.path;
      const stream = new ReadableStream({
        async start(c) {
          try {
            c.enqueue(sseEnc.encode(shellPre)); // head flushes before the first row renders
            let buf = '';
            const sink = {
              push(s) {
                buf += s;
                if (buf.length >= 16384) { c.enqueue(sseEnc.encode(buf)); buf = ''; }
              },
            };
            await renderFragmentTo(sink, pd.html, scope, rctx);
            c.enqueue(sseEnc.encode(buf + shellPost));
          } catch (e) {
            if (!quiet) console.error(`[spark-ssr] stream ${path} — ${e.stack || e.message}`);
            try { c.enqueue(sseEnc.encode('<!-- spark-ssr: render failed mid-stream -->' + shellPost)); } catch { /* client gone */ }
          }
          try { c.close(); } catch { /* already closed */ }
        },
      });
      return new Response(stream, { status, headers });
    }

    let body = await renderFragment(pd.html, scope, rctx);
    // <spark-flash/> — a drop-in styled toast that shows the one-shot {flash}
    // message and nothing when there isn't one. Layout writes it once.
    if (/<spark-flash\b/i.test(body)) {
      body = body.replace(/<spark-flash\b[^>]*>(?:\s*<\/spark-flash>)?/gi, () => flashToast(scope.flash));
    }
    // <spark-pager for="posts"/> and <spark-search/> — the default UI over the
    // list conventions (§10): ?page/?sort links and a ?q search box, no wiring.
    if (/<spark-pager\b/i.test(body)) {
      body = body.replace(/<spark-pager\b([^>]*)>(?:\s*<\/spark-pager>)?/gi, (_m, attrs) => {
        const name = (attrs.match(/\bfor\s*=\s*"([^"]*)"/) || [])[1];
        return pagerHtml(name ? scope[name] : null, req.query);
      });
    }
    if (/<spark-search\b/i.test(body)) {
      body = body.replace(/<spark-search\b([^>]*)>(?:\s*<\/spark-search>)?/gi, (_m, attrs) => {
        const ph = (attrs.match(/\bplaceholder\s*=\s*"([^"]*)"/) || [])[1] || 'Search…';
        return searchHtml(req.query, ph);
      });
    }
    let html = shell(page, body, shellOpts);
    if (live && pd.plan.unresolved && pd.plan.unresolved.length) {
      html = html.replace('</body>', unresolvedBanner(pd.plan.unresolved) + '\n</body>');
    }
    const status = (extra && extra.status) || rctx.status || 200;
    // Store for the next anonymous visitor (§6) — never a response that
    // carries a cookie, never a non-200.
    if (cacheKey && status === 200 && !headers['set-cookie']) {
      sourceCache.set(cacheKey, { html, status }, pageCacheTtl, pageTables(pd));
    }
    return new Response(html, { status, headers });
  }

  // A page the streaming path (§7) can serve: production, has at least one
  // list loop (where streaming pays), and nothing that needs the finished
  // body string before the first byte goes out.
  function streamablePage(pd) {
    if (pd.streamable !== undefined) return pd.streamable;
    return (pd.streamable = !live
      && pd.analysis.eachRoots.size > 0
      && !/<spark-(flash|pager|search)\b/i.test(pd.html)
      && !/<template\b[^>]*\bstatus\s*=/i.test(pd.html));
  }

  // The default flash toast (self-contained, design-system styled). Empty when
  // there's no message, so <spark-flash/> can live permanently in the layout.
  function flashToast(msg) {
    if (!msg) return '';
    return '<div role="status" style="position:fixed;left:50%;bottom:1.25rem;transform:translateX(-50%);'
      + 'z-index:9999;max-width:90vw;background:#ffd24a;color:#000;font-weight:700;'
      + 'font-family:inherit;font-size:.85rem;padding:.6rem 1rem;border-radius:10px;'
      + 'box-shadow:0 6px 24px rgba(0,0,0,.35)">' + escapeHtml(msg) + '</div>';
  }

  // <spark-pager for="posts"/> — numbered prev/next links over a list source's
  // .page/.pages, preserving the current ?q/?sort. Renders nothing for a single
  // page. Server-side only; a plain <a> nav, so it works with JS disabled.
  function pagerHtml(list, query) {
    if (!list || !(list.pages > 1)) return '';
    const cur = Number(list.page) || 1;
    const last = Number(list.pages);
    const base = { ...query };
    delete base.page;
    const href = (p) => {
      const q = new URLSearchParams(base);
      q.set('page', String(p));
      return '?' + q.toString();
    };
    const cell = 'min-width:2rem;text-align:center;padding:.35rem .55rem;border-radius:8px;'
      + 'border:1px solid #333;font-size:.85rem;text-decoration:none;color:inherit';
    const item = (p, label, { on, off } = {}) => off
      ? `<span style="${cell};opacity:.35">${label}</span>`
      : on
        ? `<span aria-current="page" style="${cell};background:#ffd24a;color:#000;border-color:#ffd24a;font-weight:700">${label}</span>`
        : `<a href="${href(p)}" style="${cell}">${label}</a>`;
    const nums = [];
    for (let p = 1; p <= last; p++) {
      if (p === 1 || p === last || Math.abs(p - cur) <= 1) nums.push(p);
      else if (nums[nums.length - 1] !== '…') nums.push('…');
    }
    const parts = [item(cur - 1, '‹', { off: cur <= 1 })];
    for (const n of nums) {
      parts.push(n === '…' ? `<span style="${cell};border-color:transparent">…</span>` : item(n, String(n), { on: n === cur }));
    }
    parts.push(item(cur + 1, '›', { off: cur >= last }));
    return '<nav class="spark-pager" role="navigation" aria-label="Pagination" '
      + 'style="display:flex;gap:.35rem;justify-content:center;align-items:center;flex-wrap:wrap;margin:1.25rem 0">'
      + parts.join('') + '</nav>';
  }

  // <spark-search placeholder="Search…"/> — a no-JS GET search box bound to ?q,
  // carrying the current ?sort so a search doesn't drop the sort order.
  function searchHtml(query, placeholder) {
    const sort = query.sort ? `<input type="hidden" name="sort" value="${escapeHtml(query.sort)}">` : '';
    return '<form method="get" role="search" class="spark-search" style="margin:0 0 1.25rem">'
      + sort
      + `<input type="search" name="q" value="${escapeHtml(query.q || '')}" placeholder="${escapeHtml(placeholder)}" `
      + 'style="width:100%;font:inherit;color:inherit;background:transparent;border:1px solid #333;'
      + 'border-radius:8px;padding:.5rem .7rem"></form>';
  }


  return { servePage, resolveSource, shouldHydrate, guardJson };
}
