import type { Frame, Page } from '@playwright/test';

import type { Fixtures } from './fixtures';
import { feedTemplate } from './fixtures';
import { installArticleBackend } from './article-backend';
import { installEventBackend } from './event-backend';
import { installFakeBackend } from './fake-backend';
import { installTrayBackend } from './tray-backend';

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
