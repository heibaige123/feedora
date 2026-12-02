import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

// Bigger than the viewport once zoomed: a picture that still fits cannot pan.
const IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1600' height='1000'%3E%3Crect width='1600' height='1000' fill='%23b08968'/%3E%3C/svg%3E";

const fixtures: Fixtures = {
  ...baseFixtures,
  details: {
    ...baseFixtures.details,
    a1: {
      ...baseFixtures.details.a1!,
      contentHtml: `${baseFixtures.details.a1!.contentHtml}<p><img id="diagram" src="${IMAGE}" alt="Diagram" width="1600" height="1000"></p>`,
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

async function openZoom(page: import('@playwright/test').Page): Promise<{
  dialog: import('@playwright/test').Locator;
  image: import('@playwright/test').Locator;
}> {
  await openArticle(page);
  await page.frameLocator('section[aria-label="Reader"] iframe').locator('#diagram').click();
  const dialog = page.getByRole('dialog', { name: 'Image preview' });
  await expect(dialog).toBeVisible();
  return { dialog, image: dialog.locator('img') };
}

// The library puts the zoom transform on the content box it wraps the picture
// in, not on the picture itself.
async function zoomOf(
  dialog: import('@playwright/test').Locator,
): Promise<{ scale: number; x: number; y: number }> {
  const value = await dialog
    .locator('.lightbox-canvas')
    .evaluate((node) => getComputedStyle(node).transform);
  const matrix = /matrix\(([^)]+)\)/.exec(value);
  const parts = matrix ? matrix[1]!.split(',').map(Number) : [1, 0, 0, 1, 0, 0];
  return { scale: parts[0]!, x: parts[4] ?? 0, y: parts[5] ?? 0 };
}

async function zoomPercent(dialog: import('@playwright/test').Locator): Promise<number> {
  return Math.round((await zoomOf(dialog)).scale * 100);
}

test('the wheel zooms around the cursor and the reset chip restores the fit', async ({ page }) => {
  const { dialog, image } = await openZoom(page);
  const box = (await image.boundingBox())!;

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -240);

  await expect.poll(() => zoomPercent(dialog)).toBeGreaterThan(100);
  const chip = dialog.getByRole('button', { name: 'Reset zoom' });
  await expect(chip).toBeVisible();

  await chip.click();
  await expect(chip).toHaveCount(0);
  await expect.poll(() => zoomPercent(dialog)).toBe(100);
});

test('dragging pans a zoomed image without closing the overlay', async ({ page }) => {
  const { dialog, image } = await openZoom(page);
  const box = (await image.boundingBox())!;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  await page.mouse.move(center.x, center.y);
  await page.mouse.wheel(0, -480);
  await expect.poll(() => zoomPercent(dialog)).toBeGreaterThan(150);

  const before = await zoomOf(dialog);

  await page.mouse.down();
  await page.mouse.move(center.x - 30, center.y - 20, { steps: 5 });
  await page.mouse.up();

  await expect.poll(async () => (await zoomOf(dialog)).x).not.toBe(before.x);
  await expect.poll(async () => (await zoomOf(dialog)).y).not.toBe(before.y);
  await expect(dialog).toBeVisible();

  await page.mouse.dblclick(center.x, center.y);
  await expect.poll(() => zoomPercent(dialog)).toBe(100);
});
