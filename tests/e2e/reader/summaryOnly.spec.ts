import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

test('a summary-only article centers its excerpt and never mounts an iframe', async ({ page }) => {
  const summaryOnly: Fixtures = {
    ...baseFixtures,
    details: {
      ...baseFixtures.details,
      a1: {
        ...baseFixtures.details['a1']!,
        contentHtml: null,
        contentSource: null,
        wordCount: null,
      },
    },
  };
  await page.setViewportSize({ width: 1600, height: 1000 });
  await openApp(page, summaryOnly);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.getByText('Summary of First post.')).toBeVisible();
  await expect(reader.locator('iframe')).toHaveCount(0);
  await expect(reader.getByRole('navigation', { name: 'Article sections' })).toHaveCount(0);
  await expect(reader.locator('[data-reader-progress]')).toHaveCount(0);

  const host = reader.locator('.overlay-scroll');
  const column = reader.locator('[data-reader-summary]');
  const [hostBox, columnBox] = await Promise.all([host.boundingBox(), column.boundingBox()]);
  if (!hostBox || !columnBox) throw new Error('summary view did not render');

  const above = columnBox.y - hostBox.y;
  const below = hostBox.y + hostBox.height - (columnBox.y + columnBox.height);
  expect(Math.abs(above - below)).toBeLessThan(24);

  const left = columnBox.x - hostBox.x;
  const right = hostBox.x + hostBox.width - (columnBox.x + columnBox.width);
  expect(Math.abs(left - right)).toBeLessThan(4);
});
