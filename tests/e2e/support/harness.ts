import type { Page } from '@playwright/test';

import type { Fixtures } from './fixtures';
import { feedTemplate } from './fixtures';
import { installFakeBackend } from './fake-backend';

export type Call = { cmd: string; args: Record<string, unknown> };

declare global {
  interface Window {
    __E2E__?: { calls: Call[]; opened: string[] };
  }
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

export function callsOf(page: Page): Promise<Call[]> {
  return page.evaluate(() => window.__E2E__?.calls ?? []);
}
