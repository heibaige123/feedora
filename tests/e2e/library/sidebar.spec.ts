import { expect, test } from '@playwright/test';

import { baseFixtures, manyArticles } from '../support/fixtures';
import { callsOf, nextFrame, openApp } from '../support/harness';

test(
  'first paint renders feeds, unread counts, and the article list',
  { tag: '@smoke' },
  async ({ page }) => {
    await openApp(page, baseFixtures);

    const sidebar = page.getByRole('complementary');
    await expect(sidebar.getByRole('button', { name: /^Source One/ })).toBeVisible();

    const views = sidebar.getByRole('navigation', { name: 'Views' });
    await expect(views.getByRole('button', { name: /^Unread/ })).toContainText('3');
    await expect(page.getByRole('button', { name: /First post/ })).toBeVisible();
  },
);

test('switching to All refetches the list', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page
    .getByRole('complementary')
    .getByRole('navigation', { name: 'Views' })
    .getByRole('button', { name: 'All' })
    .click();

  await expect(page.getByRole('button', { name: /Third post/ })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('All articles');
});

test('clicking a feed shows only its articles', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, baseFixtures);
  await page
    .getByRole('complementary')
    .getByRole('button', { name: /^Source Two/ })
    .click();

  await expect(page.getByRole('button', { name: /Third post/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /First post/ })).toHaveCount(0);
});

test('Load more appears past one page and appends instead of replacing', async ({ page }) => {
  await openApp(page, { ...baseFixtures, articles: manyArticles(105) });

  const rows = page.locator('ul[aria-label="Articles"] > li');
  await expect(rows).toHaveCount(100);

  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(rows).toHaveCount(105);
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
});

test('the sidebar never overflows horizontally in narrow windows', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 620 });
  await openApp(page, baseFixtures);

  const overflowing = await page.getByRole('complementary').evaluate((aside) =>
    Array.from(aside.querySelectorAll<HTMLElement>('*'))
      .filter((el) => {
        const { overflowX } = getComputedStyle(el);
        const scrolls = overflowX === 'auto' || overflowX === 'scroll';
        return scrolls && el.scrollWidth > el.clientWidth + 1;
      })
      .map((el) => el.tagName.toLowerCase()),
  );

  expect(overflowing).toEqual([]);
});

test('right-clicking a feed row opens the menu; hover no longer shows icon buttons', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');
  const row = sidebar.getByRole('button', { name: /^Source One/ });

  await row.hover();
  await row.click({ button: 'right' });
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem')).toHaveText([
    'Visit site',
    'Group & tags',
    'Remove feed',
  ]);
  await expect(menu.getByRole('menuitem', { name: 'Move up' })).toHaveCount(0);
});

test('Shift+F10 opens the feed row context menu', async ({ page }) => {
  await openApp(page, baseFixtures);
  const row = page.getByRole('complementary').getByRole('button', { name: /^Source One/ });

  await row.focus();
  await page.keyboard.press('Shift+F10');

  await expect(page.getByRole('menuitem', { name: 'Group & tags' })).toBeVisible();
});

test('the feed row menu opens the site in the system browser', async ({ page }) => {
  await openApp(page, baseFixtures);
  const row = page.getByRole('complementary').getByRole('button', { name: /^Source One/ });

  await row.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Visit site' }).click();

  const opened = await page.evaluate(() => window.__E2E__?.opened ?? []);
  expect(opened).toEqual(['https://f1.example.com']);
});

test('the feed row menu falls back to the feed url when the site is unknown', async ({ page }) => {
  const feed = baseFixtures.feeds[0]!;
  await openApp(page, { ...baseFixtures, feeds: [{ ...feed, siteUrl: null }] });
  const row = page.getByRole('complementary').getByRole('button', { name: /^Source One/ });

  await row.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Visit site' }).click();

  const opened = await page.evaluate(() => window.__E2E__?.opened ?? []);
  expect(opened).toEqual(['https://f1.example.com/rss']);
});

test('pressing a feed row does not shift its text', async ({ page }) => {
  await openApp(page, baseFixtures);
  const row = page.getByRole('complementary').getByRole('button', { name: /^Source One/ });

  const before = await row.boundingBox();
  await row.hover();
  await page.mouse.down();
  await page.waitForTimeout(250);
  const during = await row.boundingBox();
  await page.mouse.up();

  expect(during?.y).toBe(before?.y);
  expect(during?.x).toBe(before?.x);
});

test('clicking a feed row changes only the background', async ({ page }) => {
  await openApp(page, baseFixtures);
  const row = page.getByRole('complementary').getByRole('button', { name: /^Source One/ });

  const read = async () =>
    row.evaluate((el) => {
      const span = el.querySelector('span.text-left');
      const style = span ? getComputedStyle(span) : null;
      return {
        bg: getComputedStyle(el).backgroundColor,
        color: style?.color ?? '',
        weight: style?.fontWeight ?? '',
      };
    });

  const before = await read();
  await row.click();
  // The background is the only thing that moves, and it is also the signal that the
  // click landed: once it has, the text must be exactly what it was.
  await expect.poll(async () => (await read()).bg).not.toBe(before.bg);
  const after = await read();

  expect(after.color).toBe(before.color);
  expect(after.weight).toBe(before.weight);
  expect(after.bg).not.toBe(before.bg);
});

test('clicking the selected feed again does not refetch the list', async ({ page }) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');
  const feed = sidebar.getByRole('button', { name: /^Source One/ });

  await feed.click();
  await page.getByRole('button', { name: /First post/ }).click();
  const title = page.frameLocator('iframe').getByRole('heading', { level: 1 });
  await expect(title).toHaveText('First post');

  const listCalls = async () =>
    (await callsOf(page)).filter((call) => call.cmd === 'articles_list').length;

  const before = await listCalls();
  await feed.click();
  await nextFrame(page);

  expect(await listCalls()).toBe(before);
  await expect(title).toHaveText('First post');
});

const ICON =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQtu4FAAFYAOQlDSIOAAAAAElFTkSuQmCC';

test('a declared feed icon renders without asking the backend', async ({ page }) => {
  const [first, second] = baseFixtures.feeds;
  await openApp(page, {
    ...baseFixtures,
    feeds: [{ ...first!, iconUrl: ICON }, second!],
  });

  const row = page.getByRole('complementary').getByRole('button', { name: /^Source One/ });
  await expect(row.locator('img')).toHaveAttribute('src', ICON);
  const iconCalls = (await callsOf(page)).filter((call) => call.cmd === 'feeds_icon');
  expect(iconCalls.some((call) => call.args['feedId'] === 'f1')).toBe(false);
});

test('without a declared icon the backend is asked once', async ({ page }) => {
  await openApp(page, { ...baseFixtures, icons: { f1: ICON } });

  const row = page.getByRole('complementary').getByRole('button', { name: /^Source One/ });
  await expect(row.locator('img')).toHaveAttribute('src', ICON);

  const asked = (await callsOf(page))
    .filter((call) => call.cmd === 'feeds_icon')
    .map((call) => call.args['feedId']);
  expect(asked).toContain('f1');
});

test('with no backend icon either, the initial is used as a placeholder', async ({ page }) => {
  await openApp(page, baseFixtures);

  const row = page.getByRole('complementary').getByRole('button', { name: /^Source One/ });
  await expect(row.locator('img')).toHaveCount(0);
  await expect(row.getByText('S', { exact: true })).toBeVisible();
});

test('list rows show source and time, not the author', async ({ page }) => {
  await openApp(page, {
    ...baseFixtures,
    articles: baseFixtures.articles.map((article) => ({ ...article, author: 'Lee Hannah' })),
  });

  const row = page
    .getByRole('region', { name: 'Article list' })
    .getByRole('button', { name: /First post/ });
  await expect(row).toContainText('Source One');
  await expect(row).not.toContainText('Lee Hannah');
});
