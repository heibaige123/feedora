import { defineConfig, devices } from '@playwright/test';

// Serving the production build costs a ~1.3s `vite build` but halves the run:
// the dev server answers ~250 module requests (15MB with inline source maps)
// per page load, and every test boots the app. `FEEDORA_E2E_DEV=1 pnpm test:e2e`
// switches back to the dev server.
const devServer = process.env.FEEDORA_E2E_DEV === '1';

// The preview gets its own port so a running `pnpm dev` (port 1420) does not
// block the suite, and a stale preview can never be reused by accident.
const port = devServer ? 1420 : 1421;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  // Half the cores (Playwright's default) leaves the machine half idle: 188 tests on 12
  // cores measured 48s at 6 workers, 28s at 12, and 36s at 16 — this box peaks at one
  // worker per core.
  workers: process.env.CI ? 2 : '100%',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  // A ceiling, not a wait: one worker per core starves a test that would take 200ms
  // alone, and 5s is where a loaded machine starts failing assertions it would pass.
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${port}`,
    // Tracing every test costs ~30% of the run and is only read after a
    // failure; CI records it on the retry. Locally: `pnpm test:e2e --trace on`.
    trace: 'on-first-retry',
    // Pin the UI language so assertions do not depend on the host locale.
    locale: 'en-US',
  },
  projects: [
    {
      name: 'chromium',
      // Use the system Chrome; no `playwright install` needed in CI.
      use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    },
  ],
  webServer: {
    // `scripts/e2e/build.ts` hashes every build input and skips `vite build` when
    // `dist/` already matches them.
    command: devServer
      ? 'pnpm dev:vite'
      : `node scripts/e2e/build.ts && pnpm exec vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    // A reused preview server would silently serve the previous build.
    reuseExistingServer: devServer && !process.env.CI,
    timeout: 120_000,
  },
});
