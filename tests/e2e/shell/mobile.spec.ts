import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

test.use({ viewport: { width: 360, height: 780 } });

test(
  'on narrow screens the sidebar starts closed and the menu button opens the drawer',
  { tag: '@smoke' },
  async ({ page }) => {
    await openApp(page, baseFixtures);

    const sidebar = page.getByRole('complementary');
    await expect(sidebar).not.toBeInViewport();

    await page.getByRole('button', { name: 'Open sidebar' }).click();
    await expect(sidebar).toBeInViewport();
  },
);

test('picking a view closes the drawer', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Open sidebar' }).click();

  const sidebar = page.getByRole('complementary');
  await sidebar
    .getByRole('navigation', { name: 'Views' })
    .getByRole('button', { name: 'All' })
    .click();

  await expect(sidebar).not.toBeInViewport();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('All articles');
});

test('767px still uses the drawer instead of a full-width sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 767, height: 900 });
  await openApp(page, baseFixtures);

  const sidebar = page.getByRole('complementary');
  await expect(sidebar).not.toBeInViewport();
  expect(
    await sidebar.evaluate((element) => Math.round(element.getBoundingClientRect().width)),
  ).toBeLessThan(300);

  await page.getByRole('button', { name: 'Open sidebar' }).click();
  await expect(sidebar).toBeInViewport();
});

test('a closed drawer is unreachable; open, it is modal and Esc restores focus', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');

  expect(await sidebar.evaluate((element) => element.closest('[inert]') !== null)).toBe(true);
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('aside')))).toBe(false);

  const trigger = page.getByRole('button', { name: 'Open sidebar' });
  await trigger.click();
  const drawer = page.getByRole('dialog', { name: 'Sidebar' });
  await expect(drawer).toHaveAttribute('aria-modal', 'true');

  const focusables = await page.evaluate(() => {
    const panel = document.querySelector('[role="dialog"]');
    const items = [
      ...(panel?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
      ) ?? []),
    ].filter((element) => element.getClientRects().length > 0);
    items[items.length - 1]?.focus();
    return items.length;
  });
  expect(focusables).toBeGreaterThan(2);

  await page.keyboard.press('Tab');
  expect(
    await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))),
  ).toBe(true);

  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('the drawer has its own close button that returns focus to the menu button', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Open sidebar' }).click();

  await page.getByRole('button', { name: 'Close sidebar' }).click();
  await expect(page.getByRole('complementary')).not.toBeInViewport();
  await expect(page.getByRole('button', { name: 'Open sidebar' })).toBeFocused();
});
