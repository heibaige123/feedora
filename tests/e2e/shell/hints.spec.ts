import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

test('the top-bar icon buttons explain themselves in the same bubble the reader uses', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const hint = page.locator('.hint-tip');
  await expect(hint).toHaveCount(0);

  // One button per row of the shell: sidebar, article list, reader.
  await page.getByRole('button', { name: 'Add feed', exact: true }).hover();
  await expect(hint).toHaveText('Add feed');

  await page.getByRole('button', { name: 'Mark all as read', exact: true }).hover();
  await expect(hint).toHaveText('Mark all as read');

  await page.getByRole('button', { name: 'Star', exact: true }).hover();
  await expect(hint).toHaveText('Star');

  await page.getByRole('button', { name: 'Open original in browser', exact: true }).hover();
  await expect(hint).toHaveText('Open original in browser');

  // One bubble at a time, and it is not a native `title` bubble: those carry the
  // attribute and ignore both the theme and the placement below the button.
  await expect(hint).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Star', exact: true })).not.toHaveAttribute(
    'title',
  );

  await page.locator('h1').first().hover();
  await expect(hint).toHaveCount(0);
});
