import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const LONG = 'Encoding JSON in Go 1.27';

const longFixtures: Fixtures = {
  ...baseFixtures,
  articles: [
    {
      ...baseFixtures.articles[0]!,
      title: Array.from({ length: 6 }, () => LONG).join(' '),
      author: 'Grace Hopper',
      summary: Array.from(
        { length: 6 },
        () => 'Go 1.27 introduces new encoding/json/v2 and encoding/json/jsontext packages.',
      ).join(' '),
    },
  ],
};

const LONG_SUMMARY =
  'A deliberately long summary that cannot fit on one line, so the row has to clamp it and ellipsize the tail.';

const LIST = 'section[aria-label="Article list"]';

async function lineCount(page: import('@playwright/test').Page, selector: string) {
  return page.locator(selector).evaluate((el) => {
    const style = getComputedStyle(el);
    const lineHeight = Number.parseFloat(style.lineHeight);
    return {
      lines: Math.round(el.clientHeight / lineHeight),
      clamp: style.webkitLineClamp,
      clipped: el.scrollHeight > el.clientHeight + 1,
    };
  });
}

test('long titles take three lines and replace the summary with the author', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page, longFixtures);

  const row = page.getByRole('region', { name: 'Article list' }).locator('li').first();
  const title = await lineCount(page, `${LIST} li:first-child h2`);

  expect(title.clamp).toBe('3');
  expect(title.lines).toBe(3);
  await expect(row.locator('p')).toHaveCount(0);
  await expect(row).toContainText('Grace Hopper');
});

test('short titles keep a one-line summary', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const articles = [...baseFixtures.articles];
  articles[0] = { ...articles[0]!, summary: LONG_SUMMARY };
  await openApp(page, { ...baseFixtures, articles });

  const row = page.getByRole('region', { name: 'Article list' }).locator('li').first();
  const title = await lineCount(page, `${LIST} li:first-child h2`);
  const summary = await lineCount(page, `${LIST} li:first-child p`);

  expect(title.clamp).toBe('3');
  expect(title.lines).toBeLessThanOrEqual(2);

  expect(summary.clamp).toBe('1');
  expect(summary.lines).toBe(1);
  expect(summary.clipped).toBe(true);

  const tail = await row.locator('p').evaluate((el) => {
    const style = getComputedStyle(el);
    return { orient: style.webkitBoxOrient, overflow: style.overflow };
  });
  expect(tail).toEqual({ orient: 'vertical', overflow: 'hidden' });
});
