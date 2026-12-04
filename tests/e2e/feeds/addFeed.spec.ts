import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

test(
  'stays in the dialog with a receipt after Enter: how many articles were fetched',
  { tag: '@smoke' },
  async ({ page }) => {
    await openApp(page, baseFixtures);
    await page.keyboard.press('Meta+n');

    const field = page.getByRole('textbox');
    await field.fill('https://new.example.com');
    await field.press('Enter');

    const receipt = page.getByRole('status');
    await expect(receipt).toContainText('Added “New feed');
    await expect(receipt).toContainText('3 articles fetched');
    await expect(page.getByRole('dialog')).toBeVisible();

    await page.getByRole('button', { name: 'Open feed' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('New feed');
  },
);

test('a failed first fetch still confirms the feed was saved and suggests the next step', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  await page.keyboard.press('Meta+n');

  await page.getByRole('textbox').fill('https://broken.example.com/feed');
  await page.getByRole('textbox').press('Enter');

  const receipt = page.getByRole('status');
  await expect(receipt).toContainText('Added “New feed');
  await expect(receipt).toContainText('but the first fetch failed');
  await expect(receipt).toContainText('next refresh will retry automatically');
  await expect(receipt).toContainText('Fetch failed with status 404');
});

test('Add another clears the input and returns to idle for consecutive adds', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.keyboard.press('Meta+n');
  await page.getByRole('textbox').fill('https://one.example.com');
  await page.getByRole('textbox').press('Enter');
  await expect(page.getByRole('status')).toBeVisible();

  await page.getByRole('button', { name: 'Add another' }).click();
  const field = page.getByRole('textbox');
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();

  await field.fill('https://two.example.com');
  await field.press('Enter');
  await expect(page.getByRole('status')).toContainText('Added “New feed');

  const added = (await callsOf(page)).filter((call) => call.cmd === 'feeds_add').length;
  expect(added).toBe(2);
});

test('Shift+Enter in the input inserts a newline instead of submitting', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.keyboard.press('Meta+n');

  const field = page.getByRole('textbox');
  await field.fill('https://a.example.com');
  await field.press('Shift+Enter');
  await expect(field).toHaveValue('https://a.example.com\n');
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('Add is disabled for an empty input, so no empty address is submitted', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.keyboard.press('Meta+n');

  const submit = page.getByRole('button', { name: 'Add', exact: true });
  await expect(submit).toBeDisabled();

  await page.getByRole('textbox').fill('   ');
  await expect(submit).toBeDisabled();

  await page.getByRole('textbox').fill('https://ok.example.com');
  await expect(submit).toBeEnabled();
});

test('closing Add feed restores focus to the trigger (Esc and Cancel)', async ({ page }) => {
  await openApp(page, baseFixtures);
  const trigger = page.getByRole('button', { name: 'Add feed' }).first();
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
