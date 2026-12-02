import { expect, test } from '@playwright/test';

import { baseFixtures } from './fixtures';
import { openApp } from './harness';

test('creating a group adds a group header to the sidebar', async ({ page }) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');

  await sidebar.getByRole('button', { name: 'New group' }).click();
  await page.getByRole('textbox', { name: 'Group name' }).fill('Reading list');
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(sidebar.getByRole('button', { name: /^Reading list/ })).toBeVisible();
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

test('tagging a feed adds a tag chip that filters by tag', async ({ page }) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');

  await sidebar.getByRole('button', { name: /^Source One/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Group & tags' }).click();

  const dialog = page.getByRole('dialog', { name: 'Source One' });
  await dialog.getByRole('button', { name: /^Tags/ }).click();
  const input = page.getByRole('dialog', { name: 'Tags' }).getByRole('textbox', {
    name: 'New tag name',
  });
  await input.fill('Frontend');
  await input.press('Enter');
  await dialog.getByRole('button', { name: 'Save' }).click();

  const chip = sidebar.getByRole('button', { name: 'Frontend', exact: true });
  await expect(chip).toBeVisible();
  await chip.click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('#Frontend');
});

test('clicking a group header filters the group and toggles its feeds', async ({ page }) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');
  const head = sidebar.getByRole('button', { name: /^Tech/ });

  const box = await head.boundingBox();
  if (!box) throw new Error('group header did not render');
  await head.click({ position: { x: 10, y: box.height / 2 } });

  await expect(head).toHaveAttribute('aria-expanded', 'false');
  await expect(head).toHaveAttribute('aria-current', 'page');
  await expect(sidebar.getByRole('button', { name: /^Source Two/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tech');

  await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  await expect(sidebar.getByRole('button', { name: /^Source Two/ })).toBeVisible();
});

test('grouped feeds indent under the header; ungrouped feeds do not', async ({ page }) => {
  await openApp(page, baseFixtures);
  const sidebar = page.getByRole('complementary');

  const headBox = await sidebar.getByRole('button', { name: /^Tech/ }).boundingBox();
  const childBox = await sidebar.getByRole('button', { name: /^Source Two/ }).boundingBox();
  const looseBox = await sidebar.getByRole('button', { name: /^Source One/ }).boundingBox();
  if (!headBox || !childBox || !looseBox) throw new Error('sidebar rows did not render');

  expect(childBox.x - headBox.x).toBeCloseTo(12, 0);
  expect(looseBox.x).toBeCloseTo(headBox.x, 0);
});
