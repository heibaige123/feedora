import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='100'%3E%3Crect width='160' height='100' fill='%23b08968'/%3E%3C/svg%3E";

const fixtures: Fixtures = {
  ...baseFixtures,
  details: {
    ...baseFixtures.details,
    a1: {
      ...baseFixtures.details.a1!,
      contentHtml: `${baseFixtures.details.a1!.contentHtml}<p><img id="diagram" src="${IMAGE}" alt="Diagram" width="160" height="100"></p>`,
    },
  },
};

async function openArticle(page: import('@playwright/test').Page): Promise<void> {
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  await page.frameLocator('section[aria-label="Reader"] iframe').locator('#diagram').waitFor();
}

test('clicking a body image opens a zoom overlay that Escape closes', async ({ page }) => {
  await openArticle(page);

  await page.frameLocator('section[aria-label="Reader"] iframe').locator('#diagram').click();

  const dialog = page.getByRole('dialog', { name: 'Image preview' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('img')).toHaveAttribute('src', IMAGE);

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('clicking the backdrop closes the zoom overlay', async ({ page }) => {
  await openArticle(page);

  await page.frameLocator('section[aria-label="Reader"] iframe').locator('#diagram').click();
  const dialog = page.getByRole('dialog', { name: 'Image preview' });
  await expect(dialog).toBeVisible();

  await dialog.click({ position: { x: 8, y: 8 } });
  await expect(dialog).toHaveCount(0);
});
