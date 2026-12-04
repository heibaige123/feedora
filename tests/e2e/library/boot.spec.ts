import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const BOOT_DELAY = 600;

// Every launch paints the shell before the first list lands. With the three boot
// queries held back, that frame must read as loading, never as an empty library.
test('the boot frame shows skeletons, not the empty copy', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page, baseFixtures, {
    delays: {
      feeds_list: BOOT_DELAY,
      articles_list: BOOT_DELAY,
      groups_list: BOOT_DELAY,
      tags_list: BOOT_DELAY,
    },
  });

  const sidebar = page.getByRole('complementary');
  const list = page.getByRole('region', { name: 'Article list' });

  await expect(sidebar.getByLabel('Loading feeds')).toBeVisible();
  await expect(list.getByLabel('Loading articles')).toBeVisible();
  await expect(page.getByText('No feeds yet')).toHaveCount(0);

  await expect(sidebar.getByLabel('Loading feeds')).toHaveCount(0);
  await expect(list.getByRole('listitem').first()).toBeVisible();
  await expect(sidebar.getByRole('button', { name: /^Source One/ })).toBeVisible();
});

test(
  'a loaded but genuinely empty library still explains itself',
  { tag: '@smoke' },
  async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openApp(page, { ...baseFixtures, feeds: [], groups: [], tags: [], articles: [] });

    await expect(page.getByRole('complementary').getByText(/^No feeds yet/)).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Article list' }).getByText('No feeds yet'),
    ).toBeVisible();
  },
);
