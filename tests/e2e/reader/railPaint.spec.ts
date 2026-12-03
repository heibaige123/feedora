import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const SLOW_IMAGE = 'https://slow.example/pic.png';

const fixtures: Fixtures = {
  ...baseFixtures,
  details: {
    ...baseFixtures.details,
    a1: {
      ...baseFixtures.details['a1']!,
      contentHtml: `<h2>Section one</h2><p>Body paragraph the reader can already read.</p><img src="${SLOW_IMAGE}" alt="">`,
    },
  },
};

test('the rail appears with the body, not with its slowest image', async ({ page }) => {
  // The image never resolves, so the iframe's `load` event never fires: the rail,
  // the percentage and the to-top glyph have to arrive on the first paint.
  await page.route(SLOW_IMAGE, () => {
    // Intentionally never fulfilled.
  });

  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const nav = page.getByRole('navigation', { name: 'Article sections' });
  await expect(nav).toBeVisible({ timeout: 3000 });
  await expect(nav.getByRole('button', { name: 'Section one' })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Back to top' })).toBeVisible();
});
