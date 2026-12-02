import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

const PREFERENCES_KEY = 'feedora.preferences.v1';

const refreshAllCalls = async (page: Parameters<typeof callsOf>[0]): Promise<number> =>
  (await callsOf(page)).filter((call) => call.cmd === 'feeds_refresh_all').length;

test('auto refresh fires for all feeds when due', async ({ page }) => {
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

test('refresh reads as busy without dimming the button', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.evaluate(() => {
    window.__E2E__!.delays = { feeds_refresh_all: 800 };
  });

  const button = page.getByRole('complementary').getByRole('button', { name: 'Refresh all feeds' });
  const icon = button.locator('svg');
  await button.click();

  await expect(button).toHaveAttribute('aria-busy', 'true');
  await expect(icon).toHaveCSS('animation-name', 'refresh-turn');
  await expect(button).toHaveCSS('opacity', '1');

  // Not natively disabled, so the click still reaches Base UI: it must swallow it.
  const started = await refreshAllCalls(page);
  await button.dispatchEvent('click');
  await page.waitForTimeout(150);
  expect(await refreshAllCalls(page)).toBe(started);

  await expect(button).not.toHaveAttribute('aria-busy', 'true');
  await expect(icon).toHaveCSS('animation-name', 'none');
});

test('auto refresh does not fire when turned off', async ({ page }) => {
  await page.clock.install();
  await openApp(page, baseFixtures);

  await page.clock.fastForward(48 * 60 * 60_000);
  await page.waitForTimeout(100);

  expect(await refreshAllCalls(page)).toBe(0);
});
