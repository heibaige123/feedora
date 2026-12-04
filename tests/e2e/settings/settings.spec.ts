import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, chooseOption, openApp } from '../support/harness';

test('settings switch sections and the content follows', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(dialog.getByText('List density')).toBeVisible();

  await dialog.getByRole('button', { name: 'Reading' }).click();
  await expect(dialog.getByText('Open article in')).toBeVisible();
  await expect(dialog.getByText('List density')).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Data' }).click();
  await expect(dialog.getByText('Database location')).toBeVisible();

  await dialog.getByRole('button', { name: 'About' }).click();
  await expect(dialog.getByText('This device only')).toBeVisible();
});

test('the licenses section lists direct dependencies and opens their homepages', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');

  await dialog.getByRole('button', { name: 'Licenses' }).click();
  await expect(dialog.getByRole('heading', { name: 'Interface' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^React/ })).toContainText('MIT');

  await dialog.getByRole('button', { name: /^highlight\.js/ }).click();
  const calls = await callsOf(page);
  expect(
    calls.some(
      (call) =>
        call.cmd === 'plugin:opener|open_url' &&
        call.args['url'] === 'https://github.com/highlightjs/highlight.js',
    ),
  ).toBe(true);

  // A fixed-height scroll host used to swallow the content's bottom padding, so the last row sat on the edge.
  const gap = await dialog.evaluate((node) => {
    const host = node.querySelector('.overlay-scroll');
    const viewport = host instanceof HTMLElement ? host.firstElementChild : null;
    const rows = node.querySelectorAll('li');
    const last = rows[rows.length - 1];
    if (!(viewport instanceof HTMLElement) || !(last instanceof HTMLElement)) return -1;
    viewport.scrollTop = viewport.scrollHeight;
    return viewport.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(16);
});

test('preferences persist in localStorage across reloads', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();

  const dialog = page.getByRole('dialog');
  await chooseOption(page, 'Theme', 'Dark');
  await expect(page.locator('html')).toHaveClass(/dark/);

  const stored = await page.evaluate(() => localStorage.getItem('feedora.preferences.v1'));
  expect(stored).toContain('"theme":"dark"');

  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('List density')).toBeVisible();
});

test('data actions show the exported and backed-up paths', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Data' }).click();

  const actions = dialog.getByRole('button', { name: /^(Export OPML|Choose file|Back up now)$/ });
  const widths = await actions.evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().width)),
  );
  expect(new Set(widths).size).toBe(1);

  await dialog.getByRole('button', { name: 'Export OPML' }).click();
  await expect(dialog.getByText(/OPML exported: .*backups\/feedora\.opml/)).toBeVisible();

  await dialog.getByRole('button', { name: 'Back up now' }).click();
  await expect(dialog.getByText(/backups\/feedora\.db/)).toBeVisible();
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

test('auto refresh frequency and interval persist as preferences', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');

  await dialog.getByRole('button', { name: 'Refresh' }).click();
  await expect(dialog.getByText('Auto refresh')).toBeVisible();
  await expect(dialog.getByRole('spinbutton')).toHaveCount(0);

  await chooseOption(page, 'Auto refresh frequency', 'Hours');
  // The accessible name carries the unit, which changes with the count, so the
  // locator is re-resolved rather than pinned to the singular label.
  const hours = dialog.getByRole('spinbutton');
  await hours.fill('2');
  await expect(hours).toHaveValue('2');
  // The unit sits in the field itself, on the same baseline as the number.
  await expect(dialog.getByText('hours', { exact: true })).toBeVisible();

  const stored = await page.evaluate(() => localStorage.getItem('feedora.preferences.v1'));
  expect(stored).toContain('"refreshUnit":"hour"');
  expect(stored).toContain('"refreshCount":2');

  // The native spinner is hidden, so the keyboard has to remain the way to step it.
  await hours.press('ArrowUp');
  await expect(hours).toHaveValue('3');

  await chooseOption(page, 'Auto refresh frequency', 'Custom');
  const minutes = dialog.getByRole('spinbutton', { name: 'Refresh interval (min)' });
  await expect(minutes).toHaveAttribute('min', '5');

  await chooseOption(page, 'Auto refresh frequency', 'Off');
  await expect(dialog.getByRole('spinbutton')).toHaveCount(0);
  const off = await page.evaluate(() => localStorage.getItem('feedora.preferences.v1'));
  expect(off).toContain('"refreshUnit":"off"');
});

test('the frequency menu drops below its trigger, inside the dialog, at the same width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Refresh' }).click();

  await dialog.getByRole('combobox', { name: 'Auto refresh frequency' }).click();

  // Base UI's overlay-the-trigger mode hides the current value and eats the row underneath.
  const measured = async () =>
    page.evaluate(() => {
      const popup = document.querySelector('[data-slot="select-content"]');
      const anchor = document.querySelector('[data-slot="select-trigger"]');
      const sheet = document.querySelector('[role="dialog"]');
      if (!popup || !anchor || !sheet) return null;
      const p = popup.getBoundingClientRect();
      const a = anchor.getBoundingClientRect();
      return {
        gap: Math.round(p.top - a.bottom),
        popupWidth: Math.round(p.width),
        triggerWidth: Math.round(a.width),
        overflowRight: Math.round(p.right - sheet.getBoundingClientRect().right),
        radius: getComputedStyle(popup).borderRadius,
      };
    });

  await expect.poll(async () => (await measured())?.gap).toBe(4);
  const box = await measured();
  expect(box).toMatchObject({ triggerWidth: 144, radius: '14px' });
  // Sub-pixel anchor widths round either way; one pixel is the whole tolerance.
  expect(Math.abs((box?.popupWidth ?? 0) - (box?.triggerWidth ?? 0))).toBeLessThanOrEqual(1);
  expect(box?.overflowRight).toBeLessThanOrEqual(0);
});

test('the settings dialog keeps its height across sections', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();

  const dialog = page.getByRole('dialog');
  const height = async () => (await dialog.boundingBox())?.height;

  await dialog.getByRole('button', { name: 'Appearance' }).click();
  const short = await height();

  await dialog.getByRole('button', { name: 'Data' }).click();
  const long = await height();

  expect(long).toBe(short);
});

test('pressing a settings nav item changes only the background', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();

  const dialog = page.getByRole('dialog');
  const item = dialog.getByRole('button', { name: 'About' });
  await expect
    .poll(async () => {
      const first = await item.boundingBox();
      await page.waitForTimeout(80);
      const second = await item.boundingBox();
      return first?.x === second?.x;
    })
    .toBe(true);

  const before = await item.boundingBox();

  await item.hover();
  await page.mouse.down();
  await page.waitForTimeout(250);
  const during = await item.boundingBox();
  const press = await item.evaluate((el) => {
    const style = getComputedStyle(el);
    return { translate: style.translate, transition: style.transitionProperty };
  });
  await page.mouse.up();

  expect(press.translate).toBe('none');
  expect(press.transition).toBe('none');
  expect(during?.x).toBe(before?.x);
  expect(during?.y).toBe(before?.y);

  await expect(item).toHaveAttribute('aria-current', 'page');
  const selected = await item.evaluate((el) => ({
    bg: getComputedStyle(el).backgroundColor,
    color: getComputedStyle(el).color,
  }));
  const unselected = await dialog.getByRole('button', { name: 'Appearance' }).evaluate((el) => ({
    bg: getComputedStyle(el).backgroundColor,
    color: getComputedStyle(el).color,
  }));
  expect(selected.bg).not.toBe(unselected.bg);
  expect(selected.color).toBe(unselected.color);
});

test('narrow screens turn settings into a full-screen sheet with a horizontal nav', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Open sidebar' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Settings' })).toBeVisible();

  await expect
    .poll(async () => {
      const rect = await dialog.boundingBox();
      return [rect?.x, rect?.y, rect?.width, rect?.height].map((value) => Math.round(value ?? -1));
    })
    .toEqual([0, 0, 390, 844]);
  expect(await dialog.evaluate((node) => getComputedStyle(node).borderRadius)).toBe('0px');

  const navY = await Promise.all(
    ['Appearance', 'Reading', 'Refresh', 'Data', 'About'].map(async (label) =>
      Math.round((await dialog.getByRole('button', { name: label }).boundingBox())?.y ?? -1),
    ),
  );
  expect(new Set(navY).size).toBe(1);

  const panel = await dialog.locator('.overlay-scroll').boundingBox();
  expect(panel?.width ?? 0).toBeGreaterThan(300);

  await dialog.getByRole('button', { name: 'Data' }).click();
  await expect(dialog.getByText('Database location')).toBeVisible();
  const scrolled = await dialog.locator('.overlay-scroll').boundingBox();
  expect((scrolled?.y ?? 0) + (scrolled?.height ?? 0)).toBeLessThanOrEqual(844);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.setViewportSize({ width: 740, height: 660 });
  await expect.poll(async () => Math.round((await dialog.boundingBox())?.width ?? 0)).toBe(740);
});

test('above the drawer breakpoint settings is a centred card again', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Settings' })).toBeVisible();

  await expect.poll(async () => Math.round((await dialog.boundingBox())?.width ?? 0)).toBe(680);
  const box = await dialog.boundingBox();
  expect((box?.x ?? 0) > 0).toBe(true);
  expect(Math.round(box?.height ?? 0)).toBeLessThan(720);
  expect(await dialog.evaluate((node) => getComputedStyle(node).borderRadius)).not.toBe('0px');
});
