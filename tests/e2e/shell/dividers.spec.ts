import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const SIDEBAR = 'aside';
const LIST = 'section[aria-label="Article list"]';
const READER = 'section[aria-label="Reader"]';
const READER_COLUMN = 'div:has(> section[aria-label="Reader"])';

const box = (page: Page, selector: string) => page.locator(selector);

const sides = (
  page: Page,
  selector: string,
): Promise<Record<'left' | 'right' | 'top' | 'bottom', number>> =>
  box(page, selector).evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      left: Number.parseFloat(style.borderLeftWidth),
      right: Number.parseFloat(style.borderRightWidth),
      top: Number.parseFloat(style.borderTopWidth),
      bottom: Number.parseFloat(style.borderBottomWidth),
    };
  });

test('columns are separated by a single 1px line', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 720 });
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  // The width reaches the app through a resize observer, so the three-pane decision
  // lands a frame or two after mount: read the borders once it has.
  await expect
    .poll(async () => {
      const [sidebar, list, reader] = await Promise.all(
        [SIDEBAR, LIST, READER_COLUMN].map((selector) => sides(page, selector)),
      );
      return [sidebar?.right, list?.left, list?.right, reader?.left];
    })
    .toEqual([0, 0, 0, 0]);

  const separators = page.locator('[role="separator"][aria-orientation="vertical"]');
  await expect(separators).toHaveCount(2);
  const widths = await separators.evaluateAll((nodes) =>
    nodes.map((node) => Number.parseFloat(getComputedStyle(node).width)),
  );
  expect(widths).toEqual([1, 1]);
});

test('two-pane layout (<1080) has no separator; the sidebar draws the single line', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 720 });
  await openApp(page, baseFixtures);

  await expect(page.locator('[role="separator"][aria-orientation="vertical"]')).toHaveCount(0);
  const sidebarColumn = page
    .getByRole('complementary')
    .evaluate((el) => Number.parseFloat(getComputedStyle(el.parentElement ?? el).borderRightWidth));
  expect(await sidebarColumn).toBe(1);
});

test('all three panes share one background; lines alone separate them', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const colors = await page.evaluate(
    (selectors) =>
      selectors.map((selector) => {
        const element = document.querySelector(selector);
        return element ? getComputedStyle(element).backgroundColor : '';
      }),
    [SIDEBAR, LIST, READER_COLUMN],
  );
  const pageBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

  expect(colors.every((color) => color === pageBackground)).toBe(true);
});

test('list and reader headers both keep a 1px bottom border', async ({ page }) => {
  await openApp(page, baseFixtures);

  const emptyReader = await box(page, `${READER} > div[data-tauri-drag-region]`).evaluate((el) =>
    Number.parseFloat(getComputedStyle(el).borderBottomWidth),
  );
  expect(emptyReader).toBe(1);
  expect((await sides(page, `${LIST} > header`)).bottom).toBe(1);

  await page.getByRole('button', { name: /First post/ }).click();
  expect((await sides(page, `${LIST} > header`)).bottom).toBe(1);
  expect((await sides(page, `${READER} > header`)).bottom).toBe(1);
});

test('article rows are separated by 1px lines, with none after the last row', async ({ page }) => {
  await openApp(page, baseFixtures);

  const rows = box(page, `${LIST} li`);
  const count = await rows.count();
  expect(count).toBeGreaterThan(1);

  const bottoms = await rows.evaluateAll((nodes) =>
    nodes.map((node) => Number.parseFloat(getComputedStyle(node).borderBottomWidth)),
  );
  expect(bottoms.slice(0, -1).every((width) => width === 1)).toBe(true);
  expect(bottoms.at(-1)).toBe(0);
});
