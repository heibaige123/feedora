import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { callsOf, openApp, seedPreferences } from '../support/harness';

const callsOfCommand = async (page: Parameters<typeof callsOf>[0], cmd: string): Promise<number> =>
  (await callsOf(page)).filter((call) => call.cmd === cmd).length;

const refreshAllCalls = (page: Parameters<typeof callsOf>[0]): Promise<number> =>
  callsOfCommand(page, 'feeds_refresh_all');

const refreshFeedCalls = (page: Parameters<typeof callsOf>[0]): Promise<number> =>
  callsOfCommand(page, 'feeds_refresh');

const emptyFeedFixtures: Fixtures = {
  ...baseFixtures,
  feeds: [{ ...baseFixtures.feeds[0]!, unread: 0, title: 'Empty Source', tags: [] }],
  groups: [],
  tags: [],
  articles: [],
  details: {},
};

test('auto refresh fires for all feeds when due', async ({ page }) => {
  await page.clock.install();
  await seedPreferences(page, { refreshUnit: 'minute', refreshCount: 5 });
  await openApp(page, baseFixtures);

  await expect.poll(() => refreshAllCalls(page)).toBe(1);
  const first = await refreshAllCalls(page);

  await page.clock.fastForward(5 * 60_000 + 1000);
  await expect.poll(() => refreshAllCalls(page)).toBe(first + 1);
});

test('a single feed refresh reads as busy without dimming its button', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page
    .getByRole('complementary')
    .getByRole('button', { name: /^Source One/ })
    .click();
  await page.evaluate(() => {
    window.__E2E__!.delays = { feeds_refresh: 800 };
  });

  const button = page.locator('#article-list').getByRole('button', { name: 'Refresh feed' });
  const icon = button.locator('svg');
  await button.click();

  await expect(button).toHaveAttribute('aria-busy', 'true');
  await expect(icon).toHaveCSS('animation-name', 'refresh-turn');
  await expect(button).toHaveCSS('opacity', '1');

  // Not natively disabled, so the click still reaches Base UI: it must swallow it.
  const started = await refreshFeedCalls(page);
  await button.dispatchEvent('click');

  // The run ending is what proves the second click was handled: had it been accepted, a
  // new call would be in the backend by now.
  await expect(button).not.toHaveAttribute('aria-busy', 'true');
  await expect(icon).toHaveCSS('animation-name', 'none');
  expect(await refreshFeedCalls(page)).toBe(started);
});

test('refreshing a feed with nothing to show draws skeleton rows, not the empty state', async ({
  page,
}) => {
  await openApp(page, emptyFeedFixtures);
  await page
    .getByRole('complementary')
    .getByRole('button', { name: /^Empty Source/ })
    .click();
  await expect(page.getByText('Nothing here')).toBeVisible();

  await page.evaluate(() => {
    window.__E2E__!.delays = { feeds_refresh: 800 };
  });
  await page.locator('#article-list').getByRole('button', { name: 'Refresh feed' }).click();

  await expect(page.getByLabel('Loading articles')).toBeVisible();
  await expect(page.getByText('Nothing here')).toHaveCount(0);

  // The feed really is empty: once the run ends the empty state comes back.
  await expect(page.getByText('Nothing here')).toBeVisible({ timeout: 5_000 });
  await expect(page.getByLabel('Loading articles')).toHaveCount(0);
});

test('auto refresh does not fire when turned off', async ({ page }) => {
  await page.clock.install();
  await openApp(page, baseFixtures);

  await page.clock.fastForward(48 * 60 * 60_000);
  // The clock is fake, so the timers behind that minute run on demand.
  await page.clock.runFor(100);

  expect(await refreshAllCalls(page)).toBe(0);
});
