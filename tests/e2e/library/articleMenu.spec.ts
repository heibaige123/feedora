import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

const LIST = 'section[aria-label="Article list"]';

function row(page: import('@playwright/test').Page, title: string) {
  return page.getByRole('region', { name: 'Article list' }).getByRole('button', { name: title });
}

async function openMenu(page: import('@playwright/test').Page, title: string): Promise<void> {
  await row(page, title).click({ button: 'right' });
  await expect(page.getByRole('menu')).toBeVisible();
}

test('right-clicking an article row opens the row menu', async ({ page }) => {
  await openApp(page, baseFixtures);
  await openMenu(page, 'First post');

  await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText([
    'Star',
    'Open in browser',
    'Regenerate summary',
    'Mark as read',
  ]);
});

test(
  'the row menu stars the article and then offers to unstar it',
  { tag: '@smoke' },
  async ({ page }) => {
    await openApp(page, baseFixtures);
    await openMenu(page, 'First post');
    await page.getByRole('menuitem', { name: 'Star' }).click();

    await expect
      .poll(async () => (await callsOf(page)).filter((call) => call.cmd === 'article_set_starred'))
      .toEqual([{ cmd: 'article_set_starred', args: { articleId: 'a1', starred: true } }]);

    await openMenu(page, 'First post');
    await expect(page.getByRole('menuitem', { name: 'Unstar' })).toBeVisible();
  },
);

test('the row menu opens the article in the system browser', async ({ page }) => {
  await openApp(page, baseFixtures);
  await openMenu(page, 'First post');
  await page.getByRole('menuitem', { name: 'Open in browser' }).click();

  const opened = await page.evaluate(() => window.__E2E__?.opened ?? []);
  expect(opened).toEqual(['https://a.example.com/a1']);
  await expect(page.getByRole('menu')).toBeHidden();
});

test('the row menu marks the article read without opening it', async ({ page }) => {
  await openApp(page, baseFixtures);
  await openMenu(page, 'First post');
  await page.getByRole('menuitem', { name: 'Mark as read' }).click();

  await expect
    .poll(async () => (await callsOf(page)).filter((call) => call.cmd === 'article_set_read'))
    .toEqual([{ cmd: 'article_set_read', args: { articleId: 'a1', read: true } }]);

  // Marking read from the menu must not open the article in the reader.
  expect((await callsOf(page)).some((call) => call.cmd === 'article_get')).toBe(false);
  await expect(page.locator(`${LIST} h2`).first()).toHaveClass(/text-muted-foreground/);

  await openMenu(page, 'First post');
  await expect(page.getByRole('menuitem', { name: 'Mark as unread' })).toBeVisible();
});

test('the row menu keeps an article without a url unfillable but listed', async ({ page }) => {
  const [first] = baseFixtures.articles;
  await openApp(page, {
    ...baseFixtures,
    articles: [{ ...first!, url: null }],
  });
  await openMenu(page, 'First post');

  await expect(page.getByRole('menuitem', { name: 'Open in browser' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
});

test('Shift+F10 opens the row menu from the focused row', async ({ page }) => {
  await openApp(page, baseFixtures);
  await row(page, 'First post').focus();
  await page.keyboard.press('Shift+F10');

  await expect(page.getByRole('menuitem', { name: 'Mark as read' })).toBeVisible();
});
