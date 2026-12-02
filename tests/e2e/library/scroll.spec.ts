import { expect, test } from '@playwright/test';

import { baseFixtures, manyArticles } from '../support/fixtures';
import { openApp } from '../support/harness';

function fixtures(): typeof baseFixtures {
  const clone = structuredClone(baseFixtures);
  clone.articles = manyArticles(60);
  return clone;
}

const listHost = 'section[aria-label] .overlay-scroll';
const listScrollbar = `${listHost} .os-scrollbar-vertical`;
const listHandle = `${listScrollbar} .os-scrollbar-handle`;
const listViewport = `${listHost} [data-overlayscrollbars-viewport]`;

test('the native scrollbar takes no width; content fills the list', async ({ page }) => {
  await openApp(page, fixtures());
  const gutter = await page
    .locator(listViewport)
    .first()
    .evaluate((el) => el.getBoundingClientRect().width - el.clientWidth);
  expect(Math.round(gutter)).toBe(0);
});

test('the thumb appears only when the pointer enters the list', async ({ page }) => {
  await openApp(page, fixtures());
  const bar = page.locator(listScrollbar).first();
  await expect(bar).toHaveCount(1);
  await expect(bar).toHaveCSS('opacity', '0');

  await page.getByRole('region', { name: 'Article list' }).hover();
  await expect(bar).toHaveCSS('opacity', '1');

  await page.getByRole('region', { name: 'Reader' }).hover();
  await expect(bar).toHaveCSS('opacity', '0');
});

test('dragging the thumb scrolls the list', async ({ page }) => {
  await openApp(page, fixtures());
  const handle = page.locator(listHandle).first();
  const viewport = page.locator(listViewport).first();

  await page.getByRole('region', { name: 'Article list' }).hover();
  const box = await handle.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 200, { steps: 8 });
  await page.mouse.up();

  const scrollTop = await viewport.evaluate((el) => el.scrollTop);
  expect(scrollTop).toBeGreaterThan(0);
});

test('no thumb is drawn when content fits one screen', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('region', { name: 'Article list' }).hover();
  await expect(page.locator(listScrollbar).first()).toHaveClass(/os-scrollbar-unusable/);
  await expect(page.locator(listHandle).first()).toHaveCSS('opacity', '0');
});
