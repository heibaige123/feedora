import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

const PREFERENCES_KEY = 'feedora.preferences.v1';

const refreshAllCalls = async (page: Parameters<typeof callsOf>[0]): Promise<number> =>
  (await callsOf(page)).filter((call) => call.cmd === 'feeds_refresh_all').length;

test('auto refresh fires for all unpaused feeds when due', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
    PREFERENCES_KEY,
    JSON.stringify({ refreshUnit: 'minute', refreshCount: 5 }),
  ] as const);
  await openApp(page, baseFixtures);

  await expect.poll(() => refreshAllCalls(page)).toBe(1);
  const first = await refreshAllCalls(page);

  await page.clock.fastForward(5 * 60_000 + 1000);
  await expect.poll(() => refreshAllCalls(page)).toBe(first + 1);
});

test('auto refresh does not fire when turned off', async ({ page }) => {
  await page.clock.install();
  await openApp(page, baseFixtures);

  await page.clock.fastForward(48 * 60 * 60_000);
  await page.waitForTimeout(100);

  expect(await refreshAllCalls(page)).toBe(0);
});
