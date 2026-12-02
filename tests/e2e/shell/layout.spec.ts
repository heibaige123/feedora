import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const RESIZE_LABEL = 'Resize sidebar (double-click to reset)';
const LIST_RESIZE_LABEL = 'Resize article list (double-click to reset)';
const LIST = 'section[aria-label="Article list"]';

async function sidebarWidth(page: Page): Promise<number> {
  return page
    .getByRole('complementary')
    .evaluate((element) => Math.round(element.getBoundingClientRect().width));
}

async function listWidth(page: Page): Promise<number> {
  return page
    .locator(LIST)
    .evaluate((element) => Math.round(element.getBoundingClientRect().width));
}

async function dragSplitter(page: Page, delta: number, label = RESIZE_LABEL): Promise<void> {
  const box = await page.getByRole('separator', { name: label }).boundingBox();
  if (!box) throw new Error('separator has no layout box');
  const x = box.x + box.width / 2;
  const y = box.y + 200;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + delta, y, { steps: 4 });
  await page.mouse.up();
}

test('sidebar width is 256px (the Folo default)', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await openApp(page, baseFixtures);

  expect(await sidebarWidth(page)).toBe(256);
});

test('dragging the separator resizes the sidebar, clamps to 256–300, and persists', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await openApp(page, baseFixtures);

  expect(await sidebarWidth(page)).toBe(256);

  await dragSplitter(page, 30);
  expect(await sidebarWidth(page)).toBe(286);

  await dragSplitter(page, 300);
  expect(await sidebarWidth(page)).toBe(300);

  await dragSplitter(page, -300);
  expect(await sidebarWidth(page)).toBe(256);

  await dragSplitter(page, 30);
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('feedora.preferences.v1') ?? '{}'),
  );
  expect(stored.sidebarWidth).toBe(286);

  await page.reload();
  await page.getByRole('complementary').waitFor();
  expect(await sidebarWidth(page)).toBe(286);
});

test('separator supports keyboard resize and double-click reset', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await openApp(page, baseFixtures);

  const splitter = page.getByRole('separator', { name: RESIZE_LABEL });
  await splitter.focus();

  await page.keyboard.press('ArrowRight');
  expect(await sidebarWidth(page)).toBe(264);

  await page.keyboard.press('End');
  expect(await sidebarWidth(page)).toBe(300);

  await page.keyboard.press('Home');
  expect(await sidebarWidth(page)).toBe(256);

  await dragSplitter(page, 30);
  await page.getByRole('separator', { name: RESIZE_LABEL }).dblclick();
  expect(await sidebarWidth(page)).toBe(256);
});

test('list width defaults to 380px and is draggable only in three-pane mode (≥1080)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await openApp(page, baseFixtures);

  expect(await listWidth(page)).toBe(380);
  await expect(page.getByRole('separator', { name: LIST_RESIZE_LABEL })).toBeVisible();

  await page.setViewportSize({ width: 1000, height: 720 });
  await expect(page.getByRole('separator', { name: LIST_RESIZE_LABEL })).toBeHidden();
  await page.setViewportSize({ width: 1200, height: 720 });
  await expect.poll(() => listWidth(page)).toBe(380);
});

test('dragging the list separator resizes it, clamps to 300–600, and persists', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 720 });
  await openApp(page, baseFixtures);

  expect(await listWidth(page)).toBe(380);

  await dragSplitter(page, 40, LIST_RESIZE_LABEL);
  expect(await listWidth(page)).toBe(420);
  expect(await sidebarWidth(page)).toBe(256);

  await dragSplitter(page, 380, LIST_RESIZE_LABEL);
  expect(await listWidth(page)).toBe(600);

  await dragSplitter(page, -380, LIST_RESIZE_LABEL);
  expect(await listWidth(page)).toBe(300);

  await dragSplitter(page, 120, LIST_RESIZE_LABEL);
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('feedora.preferences.v1') ?? '{}'),
  );
  expect(stored.listWidth).toBe(420);

  await page.reload();
  await page.getByRole('complementary').waitFor();
  expect(await listWidth(page)).toBe(420);
});

test('narrow windows lower the list ceiling so the reader keeps at least 360px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await openApp(page, baseFixtures);

  await dragSplitter(page, 380, LIST_RESIZE_LABEL);
  expect(await listWidth(page)).toBe(584);

  await dragSplitter(page, 44, RESIZE_LABEL);
  expect(await sidebarWidth(page)).toBe(300);
  expect(await listWidth(page)).toBe(540);
  const reader = await page
    .locator('div:has(> section[aria-label="Reader"])')
    .evaluate((element) => Math.round(element.getBoundingClientRect().width));
  expect(reader).toBe(360);

  await page.setViewportSize({ width: 1600, height: 720 });
  await expect.poll(() => listWidth(page)).toBe(584);
});

test('list separator supports keyboard resize and double-click reset', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 720 });
  await openApp(page, baseFixtures);

  const splitter = page.getByRole('separator', { name: LIST_RESIZE_LABEL });
  await splitter.focus();

  await page.keyboard.press('ArrowRight');
  expect(await listWidth(page)).toBe(388);

  await page.keyboard.press('End');
  expect(await listWidth(page)).toBe(600);

  await page.keyboard.press('Home');
  expect(await listWidth(page)).toBe(300);

  await dragSplitter(page, 40, LIST_RESIZE_LABEL);
  await page.getByRole('separator', { name: LIST_RESIZE_LABEL }).dblclick();
  expect(await listWidth(page)).toBe(380);
});
