import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

test(
  'creating a group in the feed dialog adds a group header to the sidebar',
  { tag: '@smoke' },
  async ({ page }) => {
    await openApp(page, baseFixtures);
    const sidebar = page.getByRole('complementary');

    await sidebar.getByRole('button', { name: /^Source One/ }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Group & tags' }).click();
    const dialog = page.getByRole('dialog', { name: 'Source One' });
    await dialog.getByRole('button', { name: /^Group/ }).click();

    const input = page.getByRole('dialog', { name: 'Group' }).getByRole('textbox', {
      name: 'New group name',
    });
    await input.fill('Reading list');
    await input.press('Enter');
    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(sidebar.getByRole('button', { name: /^Reading list/ })).toBeVisible();
  },
);

test('the feeds header carries no new-group button', async ({ page }) => {
  await openApp(page, baseFixtures);

  const sidebar = page.getByRole('complementary');
  await expect(sidebar.getByRole('button', { name: 'New group' })).toHaveCount(0);
  await expect(sidebar.getByRole('heading', { name: 'Feeds' })).toBeVisible();
});

test('assigning a feed to a group raises the group unread count', async ({ page }) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');

  await expect(sidebar.getByRole('button', { name: /^Tech/ })).toContainText('1');

  await sidebar.getByRole('button', { name: /^Source One/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Group & tags' }).click();

  const dialog = page.getByRole('dialog', { name: 'Source One' });
  await dialog.getByRole('button', { name: /^Group/ }).click();
  await page.getByRole('dialog', { name: 'Group' }).getByRole('button', { name: 'Tech' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();

  await expect(sidebar.getByRole('button', { name: /^Tech/ })).toContainText('3');
});

async function tagFeed(page: Page, feed: string, tag: string): Promise<void> {
  await page
    .getByRole('complementary')
    .getByRole('button', { name: new RegExp(`^${feed}`) })
    .click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Group & tags' }).click();
  const dialog = page.getByRole('dialog', { name: feed });
  await dialog.getByRole('button', { name: /^Tags/ }).click();
  const input = page.getByRole('dialog', { name: 'Tags' }).getByRole('textbox', {
    name: 'New tag name',
  });
  await input.fill(tag);
  await input.press('Enter');
  await dialog.getByRole('button', { name: 'Save' }).click();
}

test('the tags row opens a picker that filters, and Clear returns to all', async ({ page }) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');

  await tagFeed(page, 'Source One', 'Frontend');

  const row = sidebar.getByRole('button', { name: 'Tags' });
  await row.click();
  const picker = page.getByRole('dialog', { name: 'Tags' });
  await picker.getByRole('button', { name: /^Frontend/ }).click();

  await expect(picker.getByRole('button', { name: /^Frontend/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('#Frontend');

  await picker.getByRole('button', { name: 'Clear tag filter' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('All articles');
});

test('several tags widen the list to their union', async ({ page }) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');

  await tagFeed(page, 'Source Two', 'Web');

  await sidebar.getByRole('button', { name: 'Tags' }).click();
  const picker = page.getByRole('dialog', { name: 'Tags' });
  await picker.getByRole('button', { name: /^Rust/ }).click();
  await picker.getByRole('button', { name: /^Web/ }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('#Rust #Web');
  await expect(page.locator('ul[aria-label="Articles"] > li')).toHaveCount(3);
  await expect(sidebar.getByRole('button', { name: 'Tags' })).toContainText('2');

  await picker.getByRole('button', { name: /^Rust/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('#Web');
  await expect(page.locator('ul[aria-label="Articles"] > li')).toHaveCount(1);
});

test('the pencil on a tag row opens the rename dialog', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('complementary').getByRole('button', { name: 'Tags' }).click();

  const picker = page.getByRole('dialog', { name: 'Tags' });
  await picker.getByRole('button', { name: 'Rename tag Rust' }).click();

  const rename = page.getByRole('dialog', { name: 'Rename tag' });
  await expect(rename.getByRole('textbox', { name: 'Tag name' })).toHaveValue('Rust');
});

test('clicking a group header folds its feeds and leaves the list alone', async ({ page }) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');
  const head = sidebar.getByRole('button', { name: /^Tech/ });
  const listHeading = page.getByRole('heading', { level: 1 });

  await expect(listHeading).toHaveText('Unread');

  const box = await head.boundingBox();
  if (!box) throw new Error('group header did not render');
  await head.click({ position: { x: 10, y: box.height / 2 } });

  await expect(head).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar.getByRole('button', { name: /^Source Two/ })).toHaveCount(0);
  // A group row is a fold, not a filter: the article list keeps its scope.
  await expect(head).not.toHaveAttribute('aria-current', 'page');
  await expect(listHeading).toHaveText('Unread');
  await expect(page.getByRole('button', { name: /Third post/ })).toBeVisible();

  await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await expect(sidebar.getByRole('button', { name: /^Source Two/ })).toBeVisible();
});

test('feeds indent under their group header, including uncategorized', async ({ page }) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');

  const groupBox = await sidebar.getByRole('button', { name: /^Tech/ }).boundingBox();
  const childBox = await sidebar.getByRole('button', { name: /^Source Two/ }).boundingBox();
  const looseHead = await sidebar.getByRole('button', { name: /^Uncategorized/ }).boundingBox();
  const looseBox = await sidebar.getByRole('button', { name: /^Source One/ }).boundingBox();
  if (!groupBox || !childBox || !looseHead || !looseBox) {
    throw new Error('sidebar rows did not render');
  }

  expect(childBox.x - groupBox.x).toBeCloseTo(12, 0);
  expect(looseBox.x - looseHead.x).toBeCloseTo(12, 0);
});

test('uncategorized folds its feeds without filtering them', async ({ page }) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');
  const head = sidebar.getByRole('button', { name: /^Uncategorized/ });

  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await expect(head).toContainText('2');

  await head.click();

  await expect(head).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar.getByRole('button', { name: /^Source One/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Unread');
  await expect(page.getByRole('button', { name: /Third post/ })).toBeVisible();

  await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await expect(sidebar.getByRole('button', { name: /^Source One/ })).toBeVisible();
});
