import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, nextFrame, openApp } from '../support/harness';

const SAVED_PATH = '/tmp/feedora-e2e/feedora-subscriptions.opml';

async function openDataSection(page: Page): Promise<Locator> {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();
  return dialog;
}

test('the data actions share one column and the export reports through a toast', async ({
  page,
}) => {
  const dialog = await openDataSection(page);

  const actions = dialog.getByRole('button', { name: /^(Export OPML|Choose file)$/ });
  const widths = await actions.evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().width)),
  );
  expect(new Set(widths).size).toBe(1);

  await dialog.getByRole('button', { name: 'Export OPML' }).click();

  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toHaveAttribute('data-type', 'success');
  await expect(toast).toContainText('OPML exported');
  await expect(toast).toContainText(SAVED_PATH);
  // Base UI hides everything outside a modal from assistive tech except `[aria-live]`
  // regions, so the result is still announced while the settings dialog is open.
  const region = page.getByRole('region', { name: /Notifications/ });
  await expect(region).toHaveAttribute('aria-live', 'polite');
  // The sentence moved out of the panel: the section says nothing about the run.
  await expect(dialog.getByText(/OPML exported/)).toHaveCount(0);

  const calls = await callsOf(page);
  expect(calls.find((call) => call.cmd === 'opml_export')?.args['path']).toBe(SAVED_PATH);
});

test('a cancelled save dialog writes nothing and says nothing', async ({ page }) => {
  const dialog = await openDataSection(page);

  // The next navigation re-runs the init scripts, so cancel on this one first.
  await page.evaluate(() => {
    const handlers = window.__E2E__?.handlers;
    if (handlers) handlers['plugin:dialog|save'] = () => null;
  });
  await dialog.getByRole('button', { name: 'Export OPML' }).click();
  await nextFrame(page);

  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  const calls = await callsOf(page);
  expect(calls.some((call) => call.cmd === 'opml_export')).toBe(false);
});

test('a failed export reports the error instead of staying silent', async ({ page }) => {
  const dialog = await openDataSection(page);

  await page.evaluate(() => {
    const handlers = window.__E2E__?.handlers;
    if (handlers)
      handlers['opml_export'] = () => {
        throw { code: 'io', userMessage: 'Could not write the file' };
      };
  });
  await dialog.getByRole('button', { name: 'Export OPML' }).click();

  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toHaveAttribute('data-type', 'error');
  await expect(toast).toContainText('Could not write the file');
});

test('OPML import opens the file picker and reports the summary through a toast', async ({
  page,
}) => {
  const dialog = await openDataSection(page);

  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose file' }).click();
  await (await chooser).setFiles('tests/e2e/settings/sample.opml');

  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toHaveAttribute('data-type', 'success');
  await expect(toast).toContainText('Imported 0 feeds');
  await expect(toast).toContainText('The next automatic refresh fetches them');
});
