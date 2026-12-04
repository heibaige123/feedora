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

test(
  'a fast scope switch keeps the rows and never paints the skeleton',
  { tag: '@smoke' },
  async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openApp(page, baseFixtures);
    await page.evaluate(() => {
      window.__E2E__!.delays = { articles_list: 100 };
    });

    const frames = page.evaluate(async () => {
      const seen = { skeleton: 0, blank: 0 };
      const start = performance.now();
      await new Promise<void>((resolve) => {
        const tick = (): void => {
          if (document.querySelector('#article-list [aria-busy="true"]')) seen.skeleton += 1;
          if (document.querySelectorAll('#article-list li').length === 0) seen.blank += 1;
          if (performance.now() - start < 260) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      return seen;
    });

    await page
      .getByRole('complementary')
      .getByRole('button', { name: /^Source Two/ })
      .click();

    const sampled = await frames;
    expect(sampled.skeleton).toBe(0);
    expect(sampled.blank).toBe(0);
    await expect(
      page.getByRole('region', { name: 'Article list' }).getByRole('listitem'),
    ).toHaveCount(1);
  },
);

test('the loading skeleton sits in the middle of the list', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page, baseFixtures);
  await page.evaluate(() => {
    window.__E2E__!.delays = { articles_list: 600 };
  });

  await page
    .getByRole('complementary')
    .getByRole('button', { name: /^Source One/ })
    .click();

  const list = page.getByRole('region', { name: 'Article list' });
  const skeleton = list.getByLabel('Loading articles');
  await expect(skeleton).toBeVisible();

  const geometry = await skeleton.evaluate((el) => {
    const rows = [...el.children].map((child) => child.getBoundingClientRect());
    const own = el.getBoundingClientRect();
    const top = Math.min(...rows.map((row) => row.top));
    const bottom = Math.max(...rows.map((row) => row.bottom));
    return {
      above: top - own.top,
      below: own.bottom - bottom,
      contentCenter: (top + bottom) / 2,
      boxCenter: (own.top + own.bottom) / 2,
    };
  });

  expect(geometry.above).toBeGreaterThan(20);
  expect(Math.abs(geometry.above - geometry.below)).toBeLessThanOrEqual(2);
  expect(Math.abs(geometry.contentCenter - geometry.boxCenter)).toBeLessThanOrEqual(2);

  await expect(skeleton).toHaveCount(0);
  await expect(list.getByRole('listitem').first()).toBeVisible();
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
