import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const NO_SELECT = ['none', '-webkit-none'];

const userSelect = (locator: Locator): Promise<string> =>
  locator.evaluate((el) => getComputedStyle(el).userSelect);

const selectAllInFrame = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const frame = document.querySelector('iframe');
    const doc = frame?.contentDocument;
    if (!doc?.body) return 0;
    const range = doc.createRange();
    range.selectNodeContents(doc.body);
    const selection = doc.getSelection();
    if (!selection) return 0;
    selection.removeAllRanges();
    selection.addRange(range);
    return selection.toString().length;
  });

test('the whole three-pane shell is not selectable', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const parts = [
    page.getByRole('complementary').getByRole('button', { name: /^All/ }),
    page.getByRole('button', { name: /First post/ }),
    page.getByRole('region', { name: 'Reader' }).locator('header'),
  ];

  const selects = await Promise.all(parts.map((part) => userSelect(part)));
  for (const select of selects) {
    expect(NO_SELECT).toContain(select);
  }
});

test('the article body stays selectable', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  await page.frameLocator('iframe').locator('body').waitFor();

  expect(NO_SELECT).not.toContain(await userSelect(page.frameLocator('iframe').locator('body')));
  expect(await selectAllInFrame(page)).toBeGreaterThan(0);
});

test('selecting the entire shell yields no characters', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  await page.frameLocator('iframe').locator('body').waitFor();

  const selected = await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.body);
    const selection = window.getSelection();
    if (!selection) return -1;
    selection.removeAllRanges();
    selection.addRange(range);
    const text = selection.toString();
    selection.removeAllRanges();
    return text.length;
  });

  expect(selected).toBe(0);
});

test('inputs stay selectable and the data panel shows no filesystem path', async ({ page }) => {
  await openApp(page, baseFixtures);

  await page.keyboard.press('Meta+n');
  const field = page.getByRole('textbox');
  await expect(field).toBeVisible();
  expect(await userSelect(field)).toBe('text');

  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();
  await expect(dialog.getByText('Storage limit')).toBeVisible();
  // The library path and schema version are internal: the panel never prints a path.
  await expect(dialog.locator('code')).toHaveCount(0);
});
