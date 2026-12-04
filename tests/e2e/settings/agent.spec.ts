import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

test(
  'agent writes are off by default and the switch is what turns them on',
  { tag: '@smoke' },
  async ({ page }) => {
    await openApp(page, baseFixtures);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Data' }).click();

    const toggle = dialog.getByRole('switch', { name: 'Let an agent change the library' });
    await expect(toggle).not.toBeChecked();

    await toggle.click();
    await expect(toggle).toBeChecked();

    const calls = await callsOf(page);
    const written = calls.find((call) => call.cmd === 'agent_writes_set_allowed');
    expect(written?.args['allowed']).toBe(true);
  },
);
