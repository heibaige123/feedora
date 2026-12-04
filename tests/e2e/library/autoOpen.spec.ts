import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

test('clicking a feed opens its first article in three panes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page, baseFixtures);

  await page
    .getByRole('complementary')
    .getByRole('button', { name: /^Source Two/ })
    .click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(
    reader.frameLocator('iframe').getByRole('heading', { name: 'Third post' }),
  ).toBeVisible();
});

test('the same click leaves the reader closed below three panes', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await openApp(page, baseFixtures);

  await page
    .getByRole('complementary')
    .getByRole('button', { name: /^Source Two/ })
    .click();

  await expect(
    page.getByRole('region', { name: 'Article list' }).getByRole('listitem'),
  ).toHaveCount(1);
  // Below 1080px the reader is a full-screen overlay: opening it would hide the
  // list the reader just asked for.
  await expect(page.getByRole('region', { name: 'Reader' })).toBeHidden();
});

test('clicking the scope already on screen opens its first article again', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page, baseFixtures);

  const sidebar = page.getByRole('complementary');
  const reader = page.getByRole('region', { name: 'Reader' });
  await sidebar.getByRole('button', { name: /^Source Two/ }).click();
  await expect(
    reader.frameLocator('iframe').getByRole('heading', { name: 'Third post' }),
  ).toBeVisible();

  // Esc empties the reader on a scope that is still selected: picking that same
  // row again has to be the way back to the first article, or the pane stays
  // "pick one" until another scope is chosen.
  await page.keyboard.press('Escape');
  await expect(reader.getByText('No article selected')).toBeVisible();

  await sidebar.getByRole('button', { name: /^Source Two/ }).click();
  await expect(
    reader.frameLocator('iframe').getByRole('heading', { name: 'Third post' }),
  ).toBeVisible();
});
