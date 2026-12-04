import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, chooseOption, openApp } from '../support/harness';

test(
  'the data section shows storage use and remembers a new cap',
  { tag: '@smoke' },
  async ({ page }) => {
    await openApp(page, baseFixtures);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Data' }).click();

    await expect(dialog.getByText('13 MB / 200 MB')).toBeVisible();
    // The breakdown is what stops "13 MB" from being a number the reader cannot check:
    // pages, icons and snapshots, with the snapshots marked as outside the cap.
    await expect(
      dialog.getByText('library 12 MB · icons 1 MB · backups 4 MB (2, outside the cap)'),
    ).toBeVisible();

    await chooseOption(page, 'Storage limit', '500 MB');
    await expect(dialog.getByText('13 MB / 500 MB')).toBeVisible();

    const calls = await callsOf(page);
    expect(
      calls.some(
        (call) => call.cmd === 'storage_set_limit' && call.args['limitBytes'] === 500 * 1024 * 1024,
      ),
    ).toBe(true);
  },
);

test('the limit offers the presets and a way out', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();

  await chooseOption(page, 'Storage limit', 'No limit');
  await expect(dialog.getByText('13 MB / No limit')).toBeVisible();
});

test('clearing the library asks first and reports what went', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();

  await dialog.getByRole('button', { name: 'Clear now' }).click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm.getByRole('heading', { name: 'Empty the library?' })).toBeVisible();
  await expect(confirm.getByText(/starred stay/)).toBeVisible();

  await confirm.getByRole('button', { name: 'Clear' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(dialog.getByText(/Cleared \d+ articles/)).toBeVisible();

  const calls = await callsOf(page);
  expect(calls.some((call) => call.cmd === 'storage_purge')).toBe(true);
});

test('every control in the data section shares one column', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();

  // The rail is a column of buttons too, so measure only the content pane.
  const column = await dialog.evaluate((sheet) => {
    const pane = sheet.querySelector('[data-slot="dialog-content"]') ?? sheet;
    return (
      Array.from(pane.querySelectorAll<HTMLElement>('[data-slot="select-trigger"], button'))
        .filter((el) => el.closest('nav') === null)
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return { width: Math.round(rect.width), right: Math.round(rect.right) };
        })
        // The dialog's close button is 28px; every row control is 144.
        .filter((box) => box.width > 100)
    );
  });

  expect(column.length).toBeGreaterThan(4);
  expect(new Set(column.map((box) => box.width)).size).toBe(1);
  expect(new Set(column.map((box) => box.right)).size).toBe(1);
});
