import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 4321);

// E2E_BROWSER=firefox|webkit runs the two browser-independent gates (the 1.9
// corpus and the relocation gate) in that engine instead of Chromium. Spark
// ships uncompiled to every browser, so its fallbacks (no moveBefore, other
// parsers, other event timing) need a real engine, not only Chrome. One
// engine per run: the relocation gate owns fixed ports. The site and
// template specs stay Chromium-only.
const ENGINE = { firefox: 'Desktop Firefox', webkit: 'Desktop Safari' }[process.env.E2E_BROWSER];

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'line' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: ENGINE
    ? [
        { name: 'corpus', testMatch: 'corpus.spec.js', use: { ...devices[ENGINE] } },
        { name: 'relocation', testMatch: 'relocation.spec.js', use: { ...devices[ENGINE] } },
      ]
    : [
        { name: 'chromium', testMatch: 'spark.spec.js', use: { ...devices['Desktop Chrome'] } },
        { name: 'templates', testMatch: 'templates.spec.js', use: { ...devices['Desktop Chrome'] } },
        { name: 'relocation', testMatch: 'relocation.spec.js', use: { ...devices['Desktop Chrome'] } },
        { name: 'corpus', testMatch: 'corpus.spec.js', use: { ...devices['Desktop Chrome'] } },
        { name: 'examples', testMatch: 'examples.spec.js', use: { ...devices['Desktop Chrome'] } },
      ],
  // The website is only needed by the Chromium site spec.
  ...(ENGINE ? {} : {
    webServer: {
      command: `bun run site:build && cd website && bunx spark preview --port ${PORT} --strict-port`,
      url: `http://localhost:${PORT}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  }),
});
