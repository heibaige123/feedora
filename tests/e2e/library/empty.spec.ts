import { expect, test } from '@playwright/test';

import { openApp } from '../support/harness';

const emptyLibrary = { feeds: [], groups: [], tags: [], articles: [], details: {} };

test('empty database: list and reader tell the same story', async ({ page }) => {
  await openApp(page, emptyLibrary);

  const list = page.getByRole('region', { name: 'Article list' });
  await expect(list.getByText('No feeds yet')).toBeVisible();
  await expect(list.getByRole('button', { name: /Add feed/ })).toBeVisible();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.getByText('Nothing here yet')).toBeVisible();
  await expect(reader.getByText('Add your first feed and its articles land here.')).toBeVisible();
  await expect(reader.getByText(/Pick one/)).toHaveCount(0);
  await expect(page.getByText(/left/)).toHaveCount(0);
});

test('after the first feed, the reader switches to an empty view message', async ({ page }) => {
  await openApp(page, emptyLibrary);

  await page
    .getByRole('region', { name: 'Article list' })
    .getByRole('button', { name: /Add feed/ })
    .click();
  await page.getByRole('textbox').fill('https://first.example.com');
  await page.getByRole('textbox').press('Enter');
  await page.getByRole('button', { name: 'Open feed' }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.getByText('Nothing in this view')).toBeVisible();
  await expect(reader.getByText('Try another view, or refresh your feeds.')).toBeVisible();
});
