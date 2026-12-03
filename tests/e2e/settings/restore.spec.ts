import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, chooseOption, openApp } from '../support/harness';

test('a backup is restorable only after a confirmation that names it', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();

  // The newest snapshot is selected, with its own contents in the row.
  await expect(dialog.getByText('Feeds 2 · Articles 3 · 2 MB')).toBeVisible();

  await dialog.getByRole('button', { name: 'Restore', exact: true }).click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm.getByText('Restore this backup?')).toBeVisible();
  await expect(confirm).toContainText('feedora-20261201-090000000.db');

  await confirm.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(
    dialog.getByText(/^Restored feedora-20261201-090000000\.db .*feedora-pre-restore/),
  ).toBeVisible();

  const calls = await callsOf(page);
  const restore = calls.find((call) => call.cmd === 'backup_restore');
  expect(restore?.args['path']).toBe('/tmp/feedora-e2e/backups/feedora-20261201-090000000.db');
});

test('a backup this build cannot read is listed but not restorable', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();

  await chooseOption(page, 'Restore a backup', 'feedora-20261101-090000000.db');
  await expect(
    dialog.getByText('Made by a newer Feedora (schema v9, this build reads v2)'),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Restore', exact: true })).toBeDisabled();
});

test('the empty state points at the backup button', async ({ page }) => {
  await openApp(page, baseFixtures);
  // A fresh install has no backups folder at all; the next navigation runs this
  // after the harness scripts, so the override wins.
  await page.addInitScript(() => {
    const handlers = window.__E2E__?.handlers;
    if (handlers) handlers['backup_list'] = () => [];
  });
  await page.reload();
  await page.getByRole('complementary').waitFor();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();

  await expect(dialog.getByText('No backups yet — back up first')).toBeVisible();
});
