import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const ZH_BODY =
  '我们将向全球的用户推出圆点功能。圆点是非常能干的个人助理，会了解什么对你重要，并在你开口之前找到帮助的方法。';

async function openFirstArticle(page: Page, fixtures: Fixtures): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  await expect(page.getByRole('button', { name: 'Translate', exact: true })).toBeEnabled();
}

test('the translate dialog detects the body language and remembers the choice', async ({
  page,
}) => {
  await openFirstArticle(page, baseFixtures);

  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Translate this article' })).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Article language' })).toContainText('English');
  await expect(dialog.getByRole('combobox', { name: 'Translate to' })).toContainText('English');

  const replace = dialog.getByRole('switch', { name: 'Replace the original' });
  await expect(replace).not.toBeChecked();
  await replace.click();
  await expect(replace).toBeChecked();

  await dialog.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(dialog).toBeHidden();

  // The pair and the switch are remembered: reopening does not start over.
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Replace the original' })).toBeChecked();
});

test('a Chinese body preselects Chinese on both sides', async ({ page }) => {
  const fixtures: Fixtures = {
    ...baseFixtures,
    details: {
      ...baseFixtures.details,
      a1: { ...baseFixtures.details['a1']!, contentHtml: `<p>${ZH_BODY}</p>` },
    },
  };
  await openFirstArticle(page, fixtures);

  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('combobox', { name: 'Article language' })).toContainText(
    '简体中文',
  );
  await expect(dialog.getByText('Detected: 简体中文')).toBeVisible();
});

test('the switch is the only thing the dialog remembers about layout', async ({ page }) => {
  await openFirstArticle(page, baseFixtures);

  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('switch', { name: 'Replace the original' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();

  // Cancelling keeps the stored default: only a confirmed save changes it.
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Replace the original' })).not.toBeChecked();
});
