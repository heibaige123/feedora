import { expect, test } from '@playwright/test';
import type { Frame, Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const PARAGRAPH = 'A paragraph long enough to make the article scroll inside the reader pane. ';

const longBody = Array.from(
  { length: 20 },
  (_value, index) => `<h2>Section ${index + 1}</h2><p>${PARAGRAPH.repeat(6)}</p>`,
).join('');

const fixtures: Fixtures = {
  ...baseFixtures,
  details: {
    ...baseFixtures.details,
    a1: { ...baseFixtures.details['a1']!, contentHtml: longBody },
  },
};

function bodyFrame(page: Page): Frame {
  const frame = page.frames().find((candidate) => candidate !== page.mainFrame());
  if (!frame) throw new Error('reader iframe not found');
  return frame;
}

function scrollTopOf(page: Page): Promise<number> {
  return bodyFrame(page).evaluate(() => document.scrollingElement?.scrollTop ?? 0);
}

test('the outline rail lists sections and tracks reading progress', async ({ page }) => {
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  const nav = reader.getByRole('navigation', { name: 'Article sections' });
  const progress = reader.getByRole('group', { name: /Reading progress/ });
  await expect(nav).toBeVisible();
  await expect(progress).toHaveAttribute('aria-label', 'Reading progress 0%');

  await nav.getByRole('button', { name: 'Section 12', exact: true }).click();
  await expect(nav.getByRole('button', { name: 'Section 12', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect.poll(() => scrollTopOf(page)).toBeGreaterThan(0);

  await bodyFrame(page).evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(progress).toHaveAttribute('aria-label', 'Reading progress 100%');

  const barWidth = await reader
    .locator('[data-reader-progress] > div')
    .evaluate((node) => node.getBoundingClientRect().width);
  expect(barWidth).toBeGreaterThan(0);
});

test('the outline ticks wheel over the rail into the article', async ({ page }) => {
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const nav = page
    .getByRole('region', { name: 'Reader' })
    .getByRole('navigation', { name: 'Article sections' });
  await expect(nav).toBeVisible();
  await nav.hover();
  await page.mouse.wheel(0, 900);

  await expect.poll(() => scrollTopOf(page)).toBeGreaterThan(0);
});

test('section names stay out of the text until hovered', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const nav = page
    .getByRole('region', { name: 'Reader' })
    .getByRole('navigation', { name: 'Article sections' });
  const label = nav.getByText('Section 2', { exact: true });
  await expect(label).toBeHidden();

  await nav.getByRole('button', { name: 'Section 2', exact: true }).hover();
  await expect(label).toBeVisible();
});
