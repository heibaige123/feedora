import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

test('the edit dialog is wide enough and never scrolls sideways', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page
    .getByRole('complementary')
    .getByRole('button')
    .filter({ hasText: 'Source One' })
    .first()
    .click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Group & tags/ }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect
    .poll(() => dialog.evaluate((node) => Math.round(node.getBoundingClientRect().width)))
    .toBe(480);
  await page.screenshot({ path: '/tmp/edit-dialog.png' });

  // Keep the scroll host from growing a horizontal rail at the bottom of the sheet.
  expect(await dialog.locator('.os-scrollbar-horizontal.os-scrollbar-visible').count()).toBe(0);
});
