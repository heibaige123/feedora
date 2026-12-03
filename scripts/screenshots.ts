// Regenerates the README screenshots: the real UI against the in-memory demo backend, served by the Vite
// dev server. Run `pnpm screenshots`; the dev server is started and stopped automatically.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { chromium, type Browser, type Page } from '@playwright/test';

import { installFakeBackend } from '../tests/e2e/support/fake-backend.ts';
import { installArticleBackend } from '../tests/e2e/support/article-backend.ts';
import { installBackupBackend } from '../tests/e2e/support/backup-backend.ts';
import { installTrayBackend } from '../tests/e2e/support/tray-backend.ts';
import { demoLibrary } from './demo-library.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = `${ROOT}docs/screenshots`;
const APP_URL = 'http://localhost:1420/';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function reachable(): Promise<boolean> {
  try {
    const response = await fetch(APP_URL);
    return response.ok;
  } catch {
    return false;
  }
}

async function startServer(): Promise<ChildProcess | null> {
  if (await reachable()) return null;
  const child = spawn('pnpm', ['dev:vite'], { cwd: ROOT, stdio: 'ignore' });
  for (let attempt = 0; attempt < 120; attempt += 1) {
    await sleep(500);
    if (await reachable()) return child;
  }
  child.kill();
  throw new Error('vite dev server did not come up on :1420');
}

interface PageOptions {
  width: number;
  height: number;
  scale: number;
  dark?: boolean;
}

async function openPage(browser: Browser, options: PageOptions): Promise<Page> {
  const page = await browser.newPage({
    viewport: { width: options.width, height: options.height },
    deviceScaleFactor: options.scale,
    locale: 'en-US',
    colorScheme: options.dark ? 'dark' : 'light',
    reducedMotion: 'reduce',
  });
  await page.addInitScript(installFakeBackend, structuredClone(demoLibrary()));
  // The base backend no longer carries `article_get`; the article tail installs it
  // (and the summary commands) the same way the reader suites do.
  await page.addInitScript(installArticleBackend);
  await page.addInitScript(installTrayBackend);
  await page.addInitScript(installBackupBackend);
  await page.goto(APP_URL);
  await page.getByRole('complementary').waitFor();
  return page;
}

async function openHeroArticle(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^All/ }).click();
  await page.getByRole('button', { name: /Async Rust in 2026/ }).click();
  // The body lands in a blob iframe; wait for its first paragraph to be laid out.
  await page.waitForTimeout(900);
}

function bodyFrame(page: Page): ReturnType<Page['frames']>[number] {
  const frame = page.frames().find((candidate) => candidate.url().startsWith('blob:'));
  if (!frame) throw new Error('reader iframe not found');
  return frame;
}

async function scrollArticle(page: Page, top: number): Promise<void> {
  await bodyFrame(page).evaluate((offset) => window.scrollTo(0, offset), top);
  await page.waitForTimeout(400);
}

async function captureDesktop(browser: Browser): Promise<void> {
  const page = await openPage(browser, { width: 1600, height: 1000, scale: 1.5 });
  await openHeroArticle(page);
  await page.screenshot({ path: `${OUT}/desktop.png` });
  await page.close();
}

async function captureDark(browser: Browser): Promise<void> {
  const page = await openPage(browser, { width: 1600, height: 1000, scale: 1.5, dark: true });
  await openHeroArticle(page);
  await scrollArticle(page, 700);
  await page.screenshot({ path: `${OUT}/desktop-dark.png` });
  await page.close();
}

async function captureSettings(browser: Browser): Promise<void> {
  const page = await openPage(browser, { width: 1600, height: 1000, scale: 1.5 });
  await openHeroArticle(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('dialog').getByText('List density').waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/settings.png` });
  await page.close();
}

async function captureMobile(browser: Browser): Promise<void> {
  const page = await openPage(browser, { width: 414, height: 896, scale: 2 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/mobile-list.png` });
  // The narrow layout opens the reader full width once an article is picked.
  await page.getByRole('button', { name: /Async Rust in 2026/ }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/mobile.png` });
  await page.close();
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const server = await startServer();
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    await captureDesktop(browser);
    await captureDark(browser);
    await captureSettings(browser);
    await captureMobile(browser);
  } finally {
    await browser.close();
    server?.kill();
  }
  process.stdout.write(`screenshots written to ${OUT}\n`);
}

await main();
