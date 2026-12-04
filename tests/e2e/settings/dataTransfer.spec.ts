import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

test('the data actions share one column and the export writes where the dialog says', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();

  const actions = dialog.getByRole('button', { name: /^(Export OPML|Choose file)$/ });
  const widths = await actions.evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().width)),
  );
  expect(new Set(widths).size).toBe(1);

  await dialog.getByRole('button', { name: 'Export OPML' }).click();
  await expect(
    dialog.getByText('OPML exported: /tmp/feedora-e2e/feedora-subscriptions.opml'),
  ).toBeVisible();

  const calls = await callsOf(page);
  const exported = calls.find((call) => call.cmd === 'opml_export');
  expect(exported?.args['path']).toBe('/tmp/feedora-e2e/feedora-subscriptions.opml');
});

test('a cancelled save dialog writes nothing and says nothing', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();

  // The next navigation re-runs the init scripts, so cancel on this one first.
  await page.evaluate(() => {
    const handlers = window.__E2E__?.handlers;
    if (handlers) handlers['plugin:dialog|save'] = () => null;
  });
  await dialog.getByRole('button', { name: 'Export OPML' }).click();

  await expect(dialog.getByText(/OPML exported/)).toHaveCount(0);
  await expect(dialog.getByText(/Could not|went wrong/)).toHaveCount(0);
  const calls = await callsOf(page);
  expect(calls.some((call) => call.cmd === 'opml_export')).toBe(false);
});

test('OPML import opens the file picker and reports the summary', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();

  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose file' }).click();
  await (await chooser).setFiles('tests/e2e/settings/sample.opml');

  await expect(dialog.getByText(/^Imported 0 feeds/)).toBeVisible();
});
