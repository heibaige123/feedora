import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { chooseOption, openApp, seedPreferences } from '../support/harness';

test('follows the browser locale by default', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, baseFixtures);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Unread');
});

test('persists an explicit language choice across reloads', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await chooseOption(page, 'Language', 'English');

  const stored = await page.evaluate(() => localStorage.getItem('feedora.preferences.v1'));
  expect(stored).toContain('"locale":"en"');

  await page.reload();
  await page.getByRole('complementary').waitFor();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Unread');
});

test('a stored Chinese preference switches the document language', async ({ page }) => {
  await seedPreferences(page, { locale: 'zh' });
  await openApp(page, baseFixtures);

  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Unread');
});
