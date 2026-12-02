import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const HEADERS = [
  'aside > header',
  'section[aria-label="Article list"] > header',
  'section[aria-label="Reader"] > header',
] as const;

const paddingLeft = (locator: Locator): Promise<string> =>
  locator.evaluate((el) => getComputedStyle(el).paddingLeft);

test('all top bars share one height and sit flush; the list header names the feed', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  await page
    .getByRole('complementary')
    .getByRole('button', { name: /^Source One/ })
    .click();
  await page.getByRole('button', { name: /First post/ }).click();
  await page.locator(HEADERS[2]).waitFor();

  const boxes = await Promise.all(HEADERS.map((selector) => page.locator(selector).boundingBox()));

  expect(boxes.map((box) => box?.y)).toEqual([0, 0, 0]);
  expect(boxes.map((box) => box?.height)).toEqual([44, 44, 44]);

  const listHeader = page.locator(HEADERS[1]);
  await expect(listHeader.getByRole('heading', { level: 1 })).toHaveText('Source One');
  await expect(listHeader.getByRole('button', { name: 'Refresh feed' })).toBeVisible();
  await expect(listHeader.getByRole('button', { name: 'Unread only' })).toBeVisible();
  await expect(listHeader.getByRole('button', { name: 'Mark all as read' })).toBeVisible();
});

test('the sidebar header is three right-aligned buttons, with no logo or wordmark', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  const header = page.locator('aside > header');
  const buttons = header.getByRole('button');

  await expect(buttons).toHaveCount(3);
  await expect(buttons.nth(0)).toHaveAccessibleName('Refresh all feeds');
  await expect(buttons.nth(1)).toHaveAccessibleName('Add feed');
  await expect(buttons.nth(2)).toHaveAccessibleName('Settings');
  await expect(header).toHaveText('');

  const headerBox = await header.boundingBox();
  const first = await buttons.nth(0).boundingBox();
  const last = await buttons.nth(2).boundingBox();

  expect(headerBox!.x + headerBox!.width - (last!.x + last!.width)).toBeCloseTo(8, 0);
  expect(first!.x).toBeGreaterThan(headerBox!.x + headerBox!.width / 2);
});

test('with no article selected the reader top is still a drag region', async ({ page }) => {
  await openApp(page, baseFixtures);
  const strip = page.locator('section[aria-label="Reader"] > [data-tauri-drag-region]');
  await expect(strip).toBeVisible();

  const box = await strip.boundingBox();
  expect(box?.y).toBe(0);
  expect(box?.height).toBe(44);
});

test('on macOS only the header at the window edge makes room for traffic lights', async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 620 });
  await openApp(page, baseFixtures);
  await page.evaluate(() => {
    document.documentElement.dataset['platform'] = 'macos';
  });

  const sidebarHeader = page.locator(HEADERS[0]);
  const listHeader = page.locator(HEADERS[1]);

  await expect.poll(() => paddingLeft(sidebarHeader)).toBe('88px');
  await expect.poll(() => paddingLeft(listHeader)).toBe('88px');

  await page.setViewportSize({ width: 1280, height: 720 });
  await expect.poll(() => paddingLeft(listHeader)).toBe('12px');
  await expect.poll(() => paddingLeft(sidebarHeader)).toBe('88px');
});
