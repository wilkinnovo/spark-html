import { test, expect } from '@playwright/test';

// End-to-end through a real browser: hydration over prerendered HTML, SPA
// routing (no full reload, active link), and theming (data-theme toggle).
test('mount → hydrate → router → theme', async ({ page }) => {
  await page.goto('/');

  // ── hydrate ──────────────────────────────────────────────────────────
  // The prerendered hero is there, and the theme package applied a data-theme
  // before paint (proving the no-flash init ran and the app booted).
  await expect(page.locator('h1')).toContainText(/HTML that\s+reacts/i);
  const startTheme = await page.locator('html').getAttribute('data-theme');
  expect(['dark', 'light']).toContain(startTheme);

  // Tag the window; a full page reload would wipe this, letting us prove the
  // navigation below is a client-side route change.
  await page.evaluate(() => {
    window.__sparkNoReload = true;
  });

  // ── router ───────────────────────────────────────────────────────────
  await page.locator('a[href$="/docs"]').first().click();
  await expect(page).toHaveURL(/\/docs$/);
  // content actually swapped (the home <h1> is now the docs <h1>)…
  await expect(page.locator('h1')).toContainText(/Spark documentation/i);
  // …it was an SPA navigation, not a reload…
  expect(await page.evaluate(() => window.__sparkNoReload)).toBe(true);
  // …and the active link is reflected for CSS/a11y.
  await expect(page.locator('a[href$="/docs"][aria-current="page"]').first()).toHaveCount(1);

  // ── theme ────────────────────────────────────────────────────────────
  await page.locator('.logo[title="Toggle theme"]').first().click();
  await expect
    .poll(() => page.locator('html').getAttribute('data-theme'))
    .not.toBe(startTheme);
});

// The /playground multi-file REPL: the default project runs in the result
// iframe (components + a JS-module import), the console pane captures the
// frame's console.*, the JS/CSS output tabs show extracted + scoped source,
// and files can be added.
test('playground: REPL runs, console captures, outputs + files work', async ({ page }) => {
  await page.goto('/playground');

  // default project mounted in the result iframe (app.html + card.html + utils.js)
  await expect(page.locator('.ftab')).toHaveCount(3);
  const frame = page.frameLocator('#pg-frame-host iframe');
  await expect(frame.locator('h1')).toContainText('Hello world!');
  await expect(frame.locator('[name="card"] b')).toContainText('multi-file');

  // clicking in the result logs through the JS-module import → console pane
  await frame.locator('button').click();
  await expect(page.locator('.crow').first()).toContainText('HELLO WORLD! · clicks: 1');

  // JS output = extracted <script>; CSS output = the runtime's scoped CSS
  await page.locator('button[data-v="js"]').click();
  await expect(page.locator('#pg-js')).toContainText('let count = 0');
  await page.locator('button[data-v="css"]').click();
  await expect(page.locator('#pg-css')).toContainText('[name="card"] .card');

  // add a file: + → name it → Enter → new tab selected
  await page.locator('.fadd').click();
  await page.fill('.fnew', 'extra.html');
  await page.press('.fnew', 'Enter');
  await expect(page.locator('.ftab')).toHaveCount(4);
  await expect(page.locator('.ftab.on .fbtn')).toHaveText('extra.html');
});

// The /tutorials live editor: prerendered shell hydrates, the store-fed
// lesson list renders, the preview mounts a REAL component, lesson switching
// re-mounts, and typing re-runs the source through component()/mount().
test('tutorials: live editor mounts, switches, and re-runs lessons', async ({ page }) => {
  await page.goto('/tutorials');

  // hydration: lesson nav + first lesson mounted for real
  await expect(page.locator('button.lesson')).toHaveCount(15);
  await expect(page.locator('#tut-preview h1')).toContainText('Hello World');

  // switching lessons re-mounts the preview; its handlers are live
  await page.locator('button.lesson', { hasText: '2. Events' }).click();
  await expect(page.locator('#tut-preview button')).toContainText('+1');
  await page.locator('#tut-preview button').click();
  await expect(page.locator('#tut-preview b')).toHaveText('1');

  // editing the source re-runs it (debounced) — the edit is what renders
  await page.fill('.editor', '<h1>E2E {name}</h1>\n<script>\n  let name = "live";\n</script>');
  await expect(page.locator('#tut-preview h1')).toContainText('E2E live');
});

// A deep route opened by its URL boots like any other page: the shell's
// imports are absolute (/components/…), so they do not resolve under /blog/.
test('a blog post opened by its URL hydrates and routes client-side', async ({ page }) => {
  const missing = [];
  page.on('response', (r) => { if (r.status() === 404) missing.push(new URL(r.url()).pathname); });
  await page.goto('/blog/1-9-0-what-you-write-is-what-renders');
  await expect(page.locator('h1')).toContainText('1.9.0');
  await page.evaluate(() => { window.__sparkNoReload = true; });
  await page.locator('a[href$="/blog"]').first().click();
  await expect(page).toHaveURL(/\/blog$/);
  await expect(page.locator('h1')).toHaveText(/Blog/);
  expect(await page.evaluate(() => window.__sparkNoReload)).toBe(true);
  expect(missing).toEqual([]);
});

// The sidebar's rotated rail is a strip about 670px wide across the middle of
// the page. It must not take clicks, or every button in that band is dead —
// which is how a tutorials lesson "sometimes" did nothing.
test('sidebar rail never swallows clicks on the page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/tutorials');
  await expect(page.locator('button.lesson')).toHaveCount(15);
  const blocked = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('button.lesson, nav.rail a')) {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      for (const [x, y] of [[r.left + 3, r.top + 3], [r.left + r.width / 2, r.top + r.height / 2], [r.right - 3, r.bottom - 3]]) {
        const hit = document.elementFromPoint(x, y);
        if (hit !== el) out.push(`${el.textContent.trim()} → ${hit ? hit.tagName + '.' + hit.className : 'nothing'}`);
      }
    }
    return out;
  });
  expect(blocked).toEqual([]);
  // every lesson answers a click on its left edge, where the strip used to lie
  for (const i of [4, 5, 6, 7]) {
    const btn = page.locator('button.lesson').nth(i);
    await btn.click({ position: { x: 4, y: 4 } });
    await expect(page.locator('.lesson-title')).toHaveText((await btn.textContent()).trim());
  }
});

// The home page imports one component from a CDN. While that host is slow or
// unreachable the page around it must still render and stay usable: before
// 1.10.1 the home route stayed blank after a client-side navigation for as
// long as the CDN took, and on first load nothing booted at all.
test('an unreachable CDN import never blanks the page', async ({ page }) => {
  await page.route('**cdn.jsdelivr.net/**', () => {}); // never answers
  await page.goto('/docs');
  await expect(page.locator('main.routes h1').first()).toBeVisible();
  await page.locator('nav.rail a[href="/"]').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('main.routes .fp-title')).toBeVisible({ timeout: 3000 });
  // first load: the app still boots and routes client-side
  await page.goto('/');
  await page.evaluate(() => { window.__sameDoc = true; });
  await page.locator('nav.rail a[href="/docs"]').click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page.locator('main.routes #perf')).toBeAttached({ timeout: 3000 });
  expect(await page.evaluate(() => window.__sameDoc)).toBe(true);
});
