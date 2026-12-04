import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

test(
  'menu bar switches reach the tray configuration and persist',
  { tag: '@smoke' },
  async ({ page }) => {
    await openApp(page, baseFixtures);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Menu bar' }).click();

    const count = dialog.getByRole('switch', { name: 'Show the unread count' });
    await expect(count).toBeChecked();
    await count.click();

    await expect
      .poll(async () => {
        const calls = await callsOf(page);
        return calls.toReversed().find((call) => call.cmd === 'tray_configure')?.args['config'];
      })
      .toMatchObject({ showIcon: true, showUnread: false });

    const stored = await page.evaluate(() => localStorage.getItem('feedora.preferences.v1'));
    expect(JSON.parse(stored ?? '{}')).toMatchObject({ trayShowCount: false });
  },
);
