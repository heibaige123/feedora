import { expect, test } from '@playwright/test';

import { baseFixtures } from './fixtures';
import type { Fixtures } from './fixtures';
import { openApp } from './harness';

const LONG = 'Encoding JSON in Go 1.27';

const longFixtures: Fixtures = {
  ...baseFixtures,
  articles: [
    {
      ...baseFixtures.articles[0]!,
      title: Array.from({ length: 6 }, () => LONG).join(' '),
      summary: Array.from(
        { length: 6 },
        () => 'Go 1.27 introduces new encoding/json/v2 and encoding/json/jsontext packages.',
      ).join(' '),
    },
  ],
};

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

test('title takes at most two lines, summary one, both ellipsized', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page, longFixtures);

  const row = page.getByRole('region', { name: 'Article list' }).locator('li').first();
  const title = await lineCount(page, `${LIST} li:first-child h2`);
  const summary = await lineCount(page, `${LIST} li:first-child p`);

  expect(title.clamp).toBe('2');
  expect(title.lines).toBeLessThanOrEqual(2);
  expect(title.clipped).toBe(true);

  expect(summary.clamp).toBe('1');
  expect(summary.lines).toBe(1);
  expect(summary.clipped).toBe(true);

  const tail = await row.locator('p').evaluate((el) => {
    const style = getComputedStyle(el);
    return { orient: style.webkitBoxOrient, overflow: style.overflow };
  });
  expect(tail).toEqual({ orient: 'vertical', overflow: 'hidden' });
});
