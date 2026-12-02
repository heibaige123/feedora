import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

test('toolbar icons carry their own collection tag', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  const reader = page.getByRole('region', { name: 'Reader' });

  // styles.css thickens only [data-icon='mingcute']; a hardcoded tag would add
  // the hairline stroke to stroke-based sets and render them too bold.
  await expect(
    reader.getByRole('button', { name: 'Preview page in app' }).locator('svg'),
  ).toHaveAttribute('data-icon', 'tabler');
  await expect(reader.getByRole('button', { name: 'Star' }).locator('svg')).toHaveAttribute(
    'data-icon',
    'mingcute',
  );
});
