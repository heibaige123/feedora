import type { Frame, Page } from '@playwright/test';

import type { Fixtures } from './fixtures';
import { feedTemplate } from './fixtures';
import { installArticleBackend } from './article-backend';
import { installEventBackend } from './event-backend';
import { installFakeBackend } from './fake-backend';
import { installTrayBackend } from './tray-backend';
import { installAgentBackend } from './agent-backend';
import { installBackupBackend } from './backup-backend';
import { installStorageBackend } from './storage-backend';

export type Call = { cmd: string; args: Record<string, unknown> };

declare global {
  interface Window {}
}

export async function openApp(
  page: Page,
  fixtures: Fixtures,
  options: { delays?: Record<string, number> } = {},
): Promise<void> {
  await page.addInitScript(installFakeBackend, {
    ...structuredClone(fixtures),
    template: structuredClone(feedTemplate),
  });
  // Run after the core backend, extending its command table.
  await page.addInitScript(installArticleBackend);
  await page.addInitScript(installEventBackend);
  await page.addInitScript(installTrayBackend);
  await page.addInitScript(installBackupBackend);
  await page.addInitScript(installStorageBackend);
  await page.addInitScript(installAgentBackend);
  // Registered last, so the delay table exists before the app's first command and
  // a test can hold the boot queries back without touching the real handlers.
  if (options.delays) {
    await page.addInitScript((delays: Record<string, number>) => {
      if (window.__E2E__) window.__E2E__.delays = delays;
    }, options.delays);
  }
  await page.goto('/');
  await page.getByRole('complementary').waitFor();
}

// Mirrors `DEFAULT_PREFERENCES`: the parser accepts only a complete current
// shape, so a test seed has to carry every key, not just the one it changes.
const DEFAULT_TEST_PREFERENCES = {
  theme: 'system',
  density: 'comfortable',
  codeWrap: false,
  showCodeLanguage: true,
  highlightCode: true,
  openMode: 'reader',
  refreshUnit: 'off',
  refreshCount: 1,
  locale: 'system',
  translateTarget: 'app',
  translateReplace: false,
  articleSummary: true,
  sidebarWidth: 256,
  listWidth: 380,
  trayShowIcon: true,
  trayShowCount: true,
  trayShowZero: false,
  trayClick: 'menu',
};

export async function seedPreferences(
  page: Page,
  overrides: Record<string, unknown> = {},
): Promise<void> {
  await page.addInitScript(
    (value: string) => localStorage.setItem('feedora.preferences.v1', value),
    JSON.stringify({ ...DEFAULT_TEST_PREFERENCES, ...overrides }),
  );
}

export async function chooseOption(page: Page, label: string, option: string): Promise<void> {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

export function bodyFrame(page: Page): Frame {
  const frames = page.frames().filter((candidate) => candidate !== page.mainFrame());
  const frame = frames.find((candidate) => candidate.url().startsWith('blob:')) ?? frames[0];
  if (!frame) throw new Error('reader iframe not found');
  return frame;
}

/// Delivers a Rust event to the window, as the backend would.
export async function emitEvent(page: Page, event: string, payload: unknown): Promise<void> {
  await page.evaluate(
    (message: { event: string; payload: unknown }) => {
      window.__E2E__?.emit?.(message.event, message.payload);
    },
    { event, payload },
  );
}

export function callsOf(page: Page): Promise<Call[]> {
  return page.evaluate(() => window.__E2E__?.calls ?? []);
}

/**
 * Lets the browser apply and paint what the last action did. Two frames, not a fixed
 * sleep: a handler that reacts synchronously to the gesture has run by then, while a
 * `waitForTimeout` costs the same hundreds of milliseconds on a passing run.
 */
export async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}
