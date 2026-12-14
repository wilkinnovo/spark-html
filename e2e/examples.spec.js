/**
 * The real example apps, opened in a browser and used.
 *
 * The fuzzers and the corpus exercise the runtime one feature at a time. An
 * app combines them the way an author does: a store shared by four
 * components, a keyed loop inside a hydrated page, live data, forms that
 * redirect. The 1.9.0 regressions and the CDN freeze of 1.10.0 were both
 * that kind of bug, and the first run of this file found a third (TabTube
 * asked the server for an image literally named "{t.thumbnail}").
 *
 * Each app runs on the spark-ssr dev server from a fresh copy
 * (scripts/serve-example-for-e2e.mjs), on the packages in this tree.
 * Nothing here needs the network: TabTube's search (YouTube) is not driven.
 *
 * Every test fails on any of: an uncaught page error, a console error, a
 * [spark] warning, or a response with status 400 or higher.
 */
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

test.describe.configure({ mode: 'serial' });

const HELPER = join(process.cwd(), 'scripts', 'serve-example-for-e2e.mjs');
const APPS = { tabtube: 5200, 'spark-chat': 5201, 'spark-share': 5202 };
const url = (app, path = '/') => `http://127.0.0.1:${APPS[app]}${path}`;

function start(name, port) {
  return new Promise((resolve, reject) => {
    const child = spawn('bun', [HELPER, name, String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
    let ready = false;
    const t = setTimeout(() => { if (!ready) { child.kill(); reject(new Error(`${name} did not start in 60 s`)); } }, 60_000);
    const check = (chunk) => {
      const text = chunk.toString();
      process.stdout.write(`[${name}] ${text}`);
      if (!ready && /spark-ssr serving/.test(text)) { ready = true; clearTimeout(t); resolve(child); }
    };
    child.stdout.on('data', check);
    child.stderr.on('data', check);
    child.on('exit', (code) => { if (!ready) { clearTimeout(t); reject(new Error(`${name} exited ${code} before it was ready`)); } });
    child.on('error', (e) => { clearTimeout(t); reject(e); });
  });
}

const children = [];
test.beforeAll(async () => {
  children.push(...await Promise.all(Object.entries(APPS).map(([name, port]) => start(name, port))));
});
test.afterAll(() => {
  for (const c of children) { try { c.kill('SIGTERM'); } catch {} }
});

// Everything a healthy page never does. Call problems() at the end of a test.
function watch(page) {
  const seen = [];
  page.on('pageerror', (e) => seen.push(`page error: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || /\[spark/.test(m.text()) && m.type() === 'warning') seen.push(`console ${m.type()}: ${m.text()} (${m.location().url})`);
  });
  page.on('response', (r) => { if (r.status() >= 400) seen.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
  return () => seen;
}

async function signIn(page, app, email) {
  await page.goto(url(app, '/login'));
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'spark');
  await page.click('form button');
}

test('tabtube: the page hydrates, the shared store drives every component', async ({ page }) => {
  const problems = watch(page);
  await page.goto(url('tabtube'));
  await expect(page).toHaveTitle(/TabTube/);
  // tab-strip reads the store that the page and the player write.
  await expect(page.locator('.tabstrip-empty')).toBeVisible();
  await expect(page.locator('.results-list .empty').first()).toContainText('Search for videos above');

  // A click reaches the page script, and the class binding follows the store.
  const lists = page.getByRole('button', { name: /My Lists/ });
  await lists.click();
  await expect(lists).toHaveClass(/\bon\b/);
  await lists.click();
  await expect(lists).not.toHaveClass(/\bon\b/);

  // The theme toggle is its own component on the spark-html-theme store.
  const before = await page.locator('html').getAttribute('data-theme');
  await page.locator('.toggle').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', before);

  // The idle warm-up has run by now (it follows first paint).
  await page.waitForTimeout(300);
  expect(problems()).toEqual([]);
});

test('spark-chat: a signed-out visitor is sent to /login', async ({ page }) => {
  await page.goto(url('spark-chat'));
  await expect(page).toHaveURL(/\/login$/);
});

test('spark-chat: sign in, open a conversation, send a message, the other tab gets it live', async ({ browser }) => {
  const miloCtx = await browser.newContext();
  const adaCtx = await browser.newContext();
  const milo = await miloCtx.newPage();
  const ada = await adaCtx.newPage();
  const miloProblems = watch(milo);
  const adaProblems = watch(ada);

  await signIn(milo, 'spark-chat', 'milo@spark-html.com');
  await expect(milo.locator('.contact')).toHaveCount(5);
  await expect(milo.locator('.me-name')).toHaveText('Milo Reyes');

  // A contact is a plain link that navigate() turns into a same-page update.
  await milo.locator('.contact', { hasText: 'Ada Spark' }).click();
  await expect(milo).toHaveURL(/\?with=\d+$/);
  await expect(milo.locator('.thread-head strong')).toHaveText('Ada Spark');
  await expect(milo.locator('.bubble').first()).toBeVisible();
  const seeded = await milo.locator('.bubble').count();

  // Ada opens the same conversation from her side.
  await signIn(ada, 'spark-chat', 'me@spark-html.com');
  await ada.locator('.contact', { hasText: 'Milo Reyes' }).click();
  await expect(ada.locator('.bubble')).toHaveCount(seeded);

  const text = `hello from e2e ${Date.now()}`;
  const send = milo.locator('.composer button');
  await expect(send).toBeDisabled();
  await milo.locator('.composer input.grow').fill(text);
  await expect(send).toBeEnabled();
  await send.click();
  await expect(milo.locator('.bubble.mine', { hasText: text })).toBeVisible();
  await expect(milo.locator('.composer input.grow')).toHaveValue('');

  // No reload on Ada's side: `live` delivers it.
  await expect(ada.locator('.bubble.theirs', { hasText: text })).toBeVisible();

  // The demo auto-reply arrives in both tabs the same way.
  await expect(milo.locator('.bubble')).toHaveCount(seeded + 2);
  await expect(ada.locator('.bubble')).toHaveCount(seeded + 2);

  expect(miloProblems()).toEqual([]);
  expect(adaProblems()).toEqual([]);
  await miloCtx.close();
  await adaCtx.close();
});

test('spark-share: public files are listed, a share link opens, a private file stays private', async ({ page }) => {
  const problems = watch(page);
  await page.goto(url('spark-share'));
  await expect(page.locator('.doc-card').first()).toBeVisible();
  await expect(page.locator('body')).toContainText('Vacation Photo.jpg');

  // Ava's profile lists her public files only.
  await page.goto(url('spark-share', '/u/1'));
  await expect(page.locator('body')).toContainText('Q3 Roadmap.pdf');
  await expect(page.locator('body')).not.toContainText('Personal Notes.txt');

  await page.goto(url('spark-share', '/s/roadmapq3demo01'));
  await expect(page.locator('body')).toContainText('Q3 Roadmap.pdf');
  expect(problems()).toEqual([]);
});

test('spark-share: sign in, change a file from private to public, the profile shows it', async ({ page }) => {
  const problems = watch(page);
  await signIn(page, 'spark-share', 'ava@sparkshare.dev');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.doc-row')).toHaveCount(3);

  const row = page.locator('.doc-row', { hasText: 'Personal Notes.txt' });
  await expect(row.locator('.pill')).toHaveText('private');
  await row.getByRole('button', { name: 'Make public' }).click();
  await expect(row.locator('.pill')).toHaveText('public');
  await expect(row.getByRole('button', { name: 'Make private' })).toBeVisible();

  await page.goto(url('spark-share', '/u/1'));
  await expect(page.locator('body')).toContainText('Personal Notes.txt');
  expect(problems()).toEqual([]);
});
