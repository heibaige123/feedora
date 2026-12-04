import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

const selectedRow = (page: Parameters<typeof callsOf>[0]) => page.locator('[aria-current="true"]');

const refreshCalls = async (page: Parameters<typeof callsOf>[0]): Promise<number> =>
  (await callsOf(page)).filter((call) => call.cmd === 'feeds_refresh_all').length;

test('⌘N adds and ⌘, opens settings; ⌘R is not a shortcut any more', async ({ page }) => {
  await openApp(page, baseFixtures);

  await page.keyboard.press('Meta+n');
  await expect(page.getByRole('dialog').getByText('Add feed')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.keyboard.press('Meta+Comma');
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Refreshing every feed is the scheduler's job; the timer is off here, so any
  // call would have to come from the key.
  // `j` is the round trip: by the time the selection moves, a handler for ⌘R would have
  // called the backend too.
  await page.keyboard.press('Meta+r');
  await page.keyboard.press('j');
  await expect(selectedRow(page)).toContainText('First post');
  expect(await refreshCalls(page)).toBe(0);
});

test(
  'j / k open the next / previous article and stop at the ends',
  { tag: '@smoke' },
  async ({ page }) => {
    await openApp(page, baseFixtures);
    // The shell mounts before `articles_list` resolves; a key pressed in between
    // has no row to move onto.
    await expect(page.getByRole('button', { name: /First post/ })).toBeVisible();

    await page.keyboard.press('j');
    await expect(selectedRow(page)).toContainText('First post');

    await page.keyboard.press('j');
    await expect(selectedRow(page)).toContainText('Second post');

    await page.keyboard.press('k');
    await expect(selectedRow(page)).toContainText('First post');

    await page.keyboard.press('k');
    await expect(selectedRow(page)).toContainText('First post');
  },
);

test('single keys in an input go to typing, without clearing selection or navigating', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  await expect(page.getByRole('button', { name: /First post/ })).toBeVisible();
  await page.keyboard.press('j');
  await expect(selectedRow(page)).toContainText('First post');

  await page.keyboard.press('Meta+n');
  const field = page.getByRole('textbox');
  await field.fill('');
  await field.pressSequentially('jk?');
  await expect(field).toHaveValue('jk?');
  await expect(selectedRow(page)).toContainText('First post');
  expect(await page.getByText('Keyboard shortcuts').count()).toBe(0);
});

test('? opens the shortcut sheet and Esc closes it', async ({ page }) => {
  await openApp(page, baseFixtures);

  await page.keyboard.press('?');
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Keyboard shortcuts')).toBeVisible();
  await expect(sheet.getByText('Add a feed')).toBeVisible();
  await expect(sheet.getByText('Refresh all feeds')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});

test('j does not navigate while a dialog is open', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.keyboard.press('Meta+n');
  await expect(page.getByRole('dialog')).toBeVisible();

  await page.keyboard.press('j');
  await expect(selectedRow(page)).toHaveCount(0);
});

test('Esc / j / ? still work while focus is inside the article iframe', async ({ page }) => {
  await openApp(page, baseFixtures);
  const open = async (): Promise<void> => {
    await page.getByRole('button', { name: /First post/ }).click();
    await expect(page.frameLocator('iframe').locator('body')).toContainText('Body paragraph');
  };

  await open();
  const body = page.frameLocator('iframe').locator('body');

  await body.press('Escape');
  await expect(selectedRow(page)).toHaveCount(0);

  await open();
  await body.press('j');
  await expect(selectedRow(page)).toContainText('Second post');
});

test('? still opens the shortcut sheet from inside the article iframe', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  const body = page.frameLocator('iframe').locator('body');
  await expect(body).toContainText('Body paragraph');

  await body.press('?');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
