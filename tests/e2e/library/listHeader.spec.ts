import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

const LIST = 'section[aria-label="Article list"]';

async function selectSourceOne(page: Page): Promise<void> {
  await page
    .getByRole('complementary')
    .getByRole('button', { name: /^Source One/ })
    .click();
}

test('the list header refreshes the selected feed', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, baseFixtures);
  await selectSourceOne(page);

  await page.locator(LIST).getByRole('button', { name: 'Refresh feed' }).click();

  await expect
    .poll(async () =>
      (await callsOf(page)).some(
        (call) => call.cmd === 'feeds_refresh' && call.args['feedId'] === 'f1',
      ),
    )
    .toBe(true);
});

test('unread only hides read articles in the current feed', async ({ page }) => {
  // Selecting the feed opens its first article and marks it read: the fixture
  // starts it read so the toggle has a stable set to hide, plus one unread row.
  const fixtures: Fixtures = {
    ...baseFixtures,
    articles: [
      ...baseFixtures.articles.map((article) =>
        article.id === 'a1' || article.id === 'a2' ? { ...article, isRead: true } : article,
      ),
      {
        ...baseFixtures.articles[0]!,
        id: 'a4',
        title: 'Fourth post',
        summary: 'Summary of Fourth post.',
      },
    ],
  };
  await openApp(page, fixtures);
  await selectSourceOne(page);

  const toggle = page.locator(LIST).getByRole('button', { name: 'Unread only' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: /Second post/ })).toBeVisible();

  await toggle.click();

  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /Second post/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /First post/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Fourth post/ })).toBeVisible();
});

test('mark all as read only touches the selected feed', async ({ page }) => {
  await openApp(page, baseFixtures);
  await selectSourceOne(page);

  await page.locator(LIST).getByRole('button', { name: 'Mark all as read' }).click();

  await expect
    .poll(async () =>
      (await callsOf(page)).some(
        (call) =>
          call.cmd === 'articles_mark_all_read' &&
          call.args['feedId'] === 'f1' &&
          call.args['categoryId'] === null &&
          Array.isArray(call.args['tagIds']) &&
          call.args['tagIds'].length === 0,
      ),
    )
    .toBe(true);

  const sidebar = page.getByRole('complementary');
  await expect(sidebar.getByRole('button', { name: /^Source Two/ })).toContainText('1');
  await expect(sidebar.getByRole('button', { name: /^Source One/ })).not.toContainText('2');
});
