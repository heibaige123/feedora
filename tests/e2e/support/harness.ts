import type { Frame, Page } from '@playwright/test';

import type { Fixtures } from './fixtures';
import { feedTemplate } from './fixtures';
import { installFakeBackend } from './fake-backend';

export type Call = { cmd: string; args: Record<string, unknown> };

declare global {
  interface Window {}
}

export async function openApp(page: Page, fixtures: Fixtures): Promise<void> {
  await page.addInitScript(installFakeBackend, {
    ...structuredClone(fixtures),
    template: structuredClone(feedTemplate),
  });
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

export function callsOf(page: Page): Promise<Call[]> {
  return page.evaluate(() => window.__E2E__?.calls ?? []);
}
