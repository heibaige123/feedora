import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

async function openEditDialog(page: Page, title = 'Source One') {
  const sidebar = page.getByRole('complementary');
  await sidebar.getByRole('button', { name: new RegExp(`^${title}`) }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Group & tags' }).click();
  return page.getByRole('dialog', { name: title });
}

test('editing a feed: create a group in the dropdown, Enter saves it, and the picker closes', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  const dialog = await openEditDialog(page);

  await dialog.getByRole('button', { name: /^Group/ }).click();
  const picker = page.getByRole('dialog', { name: 'Group' });
  const input = picker.getByRole('textbox', { name: 'New group name' });
  await input.fill('Reading list');
  await input.press('Enter');

  const created = (await callsOf(page)).filter((call) => call.cmd === 'groups_create');
  expect(created.map((call) => call.args['name'])).toEqual(['Reading list']);
  const option = picker.getByRole('button', { name: 'Reading list' });
  await expect(option).toHaveAttribute('aria-pressed', 'true');

  await option.click();
  await expect(page.getByRole('dialog', { name: 'Group' })).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Save' }).click();
  const sidebar = page.getByRole('complementary');
  await expect(sidebar.getByRole('button', { name: /^Reading list/ })).toBeVisible();
});

test('editing a feed: a typed tag is saved by clicking Save without Enter', async ({ page }) => {
  await openApp(page, baseFixtures);
  const dialog = await openEditDialog(page);

  await dialog.getByRole('button', { name: /^Tags/ }).click();
  const input = page.getByRole('dialog', { name: 'Tags' }).getByRole('textbox', {
    name: 'New tag name',
  });
  await input.fill('Frontend');

  await dialog.getByRole('button', { name: 'Save' }).click();

  const sidebar = page.getByRole('complementary');
  await sidebar.getByRole('button', { name: 'Tags' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Tags' }).getByRole('button', { name: /^Frontend/ }),
  ).toBeVisible();
});

test('editing a feed: an existing group name selects the group instead of creating one', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  const dialog = await openEditDialog(page);

  await dialog.getByRole('button', { name: /^Group/ }).click();
  const picker = page.getByRole('dialog', { name: 'Group' });
  const input = picker.getByRole('textbox', { name: 'New group name' });
  await input.fill(' Tech ');
  await input.press('Enter');

  await expect(picker.getByRole('button', { name: 'Tech' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect((await callsOf(page)).filter((call) => call.cmd === 'groups_create')).toHaveLength(0);
});

test('adding a feed writes its group and tags together', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.keyboard.press('Meta+n');
  const dialog = page.getByRole('dialog', { name: 'Add feed' });

  await dialog.getByRole('textbox', { name: 'Feed address' }).fill('https://new.example.com');

  await dialog.getByRole('button', { name: /^Group/ }).click();
  await page.getByRole('dialog', { name: 'Group' }).getByRole('button', { name: 'Tech' }).click();

  await dialog.getByRole('button', { name: /^Tags/ }).click();
  const tags = page.getByRole('dialog', { name: 'Tags' });
  await tags.getByRole('button', { name: 'Rust', exact: true }).click();
  const input = tags.getByRole('textbox', { name: 'New tag name' });
  await input.fill('Backend');
  await input.press('Enter');
  expect((await callsOf(page)).filter((call) => call.cmd === 'feeds_add')).toHaveLength(0);

  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Added');

  const calls = await callsOf(page);
  const group = calls.find((call) => call.cmd === 'feeds_set_group');
  expect(group?.args['groupId']).toBe('c1');
  const tagCall = calls.find((call) => call.cmd === 'feeds_set_tags');
  expect(tagCall?.args['tags']).toEqual(['Rust', 'Backend']);
});
