import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

declare global {
  interface Window {
    vtCount?: number;
  }
}

// The transition itself is a browser API, not a DOM change: counting the calls is
// the only way to tell "it faded" from "it snapped".
async function installCounter(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.vtCount = 0;
    const original = document.startViewTransition.bind(document);
    document.startViewTransition = (options) => {
      window.vtCount = (window.vtCount ?? 0) + 1;
      return original(options);
    };
  });
}

const count = (page: Page): Promise<number> => page.evaluate(() => window.vtCount ?? 0);

test('switching views runs a view transition on the list', async ({ page }) => {
  await installCounter(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page, baseFixtures);
  await expect(page.getByRole('button', { name: /First post/ })).toBeVisible();

  const before = await count(page);
  const nav = page.getByRole('navigation', { name: 'Views' });
  await nav.getByRole('button', { name: 'All' }).click();
  await expect(nav.getByRole('button', { name: 'All' })).toHaveAttribute('aria-current', 'page');
  await expect.poll(() => count(page)).toBeGreaterThan(before);
});

test('picking the view that is already open stays silent', async ({ page }) => {
  await installCounter(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page, baseFixtures);
  await expect(page.getByRole('button', { name: /First post/ })).toBeVisible();
  // The silence has a precondition: the reader holds an article, which is the state
  // where re-picking must not jump. With an empty reader that click legitimately
  // reloads the list to its first row, so the transition it runs would make the
  // round trip below read 2 and the assertion pass or fail on timing alone.
  await page.getByRole('button', { name: /First post/ }).click();
  await expect(
    page
      .getByRole('region', { name: 'Reader' })
      .frameLocator('iframe')
      .getByRole('heading', { name: 'First post' }),
  ).toBeVisible();

  const before = await count(page);
  const nav = page.getByRole('navigation', { name: 'Views' });
  await nav.getByRole('button', { name: 'Unread' }).click();
  // Picking a different view does transition, so its counter is the round trip: the
  // silent click before it added nothing.
  await nav.getByRole('button', { name: 'All' }).click();
  await expect.poll(() => count(page)).toBe(before + 1);
});
