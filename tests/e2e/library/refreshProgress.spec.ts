import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { emitEvent, openApp } from '../support/harness';

// `feeds_refresh_all` is the Rust side's job (and the core test covers the events it
// emits); what a browser can prove is that the window turns those events into a
// counter and a row state, and that a finished run leaves nothing spinning.
test('a batch refresh shows a counter and marks the feed it is working on', async ({ page }) => {
  await openApp(page, baseFixtures);
  const header = page.getByRole('heading', { level: 1 }).first().locator('..');
  const firstFeed = page.getByRole('complementary').getByRole('button', { name: /Source One/ });

  await emitEvent(page, 'feedora://refresh-progress', {
    feedId: 'f1',
    done: 0,
    total: 3,
    running: true,
  });
  await expect(header.getByText('0/3')).toBeVisible();
  await expect(firstFeed).toHaveAttribute('aria-busy', 'true');

  await emitEvent(page, 'feedora://refresh-progress', {
    feedId: 'f1',
    done: 1,
    total: 3,
    running: false,
  });
  await expect(header.getByText('1/3')).toBeVisible();
  await expect(firstFeed).not.toHaveAttribute('aria-busy', 'true');
});

test('the counter leaves with the run', async ({ page }) => {
  await openApp(page, baseFixtures);
  const header = page.getByRole('heading', { level: 1 }).first().locator('..');

  await emitEvent(page, 'feedora://refresh-progress', {
    feedId: 'f1',
    done: 0,
    total: 2,
    running: true,
  });
  await expect(header.getByText('0/2')).toBeVisible();

  // The window's own call returning is what clears it — a run that aborts must not
  // leave `0/2` over the list forever. A feed has to be selected for its button.
  await page
    .getByRole('complementary')
    .getByRole('button', { name: /Source One/ })
    .click();
  await page.getByRole('button', { name: 'Refresh feed' }).click();
  await expect(header.getByText('0/2')).toBeHidden();
});
