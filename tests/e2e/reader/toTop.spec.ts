import { expect, test } from '@playwright/test';

import { PARAGRAPH, baseFixtures, longBodyFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { bodyFrame, nextFrame, openApp } from '../support/harness';

const fixtures = longBodyFixtures;

test('the back-to-top icon sits under the rail and returns to the first line', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  const nav = reader.getByRole('navigation', { name: 'Article sections' });
  const toTop = nav.getByRole('button', { name: 'Back to top' });
  const [rowBox, toTopBox] = await Promise.all([
    nav.getByRole('button', { name: 'Section 20', exact: true }).boundingBox(),
    toTop.boundingBox(),
  ]);
  if (!rowBox || !toTopBox) throw new Error('outline rail did not render');
  expect(toTopBox.y).toBeGreaterThanOrEqual(rowBox.y + rowBox.height - 1);

  const progress = reader.getByRole('group', { name: /Reading progress/ });
  await bodyFrame(page).evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(progress).toHaveAttribute('aria-label', 'Reading progress 100%');

  await toTop.click();
  await expect(progress).toHaveAttribute('aria-label', 'Reading progress 0%');
  await expect
    .poll(() => bodyFrame(page).evaluate(() => document.scrollingElement?.scrollTop ?? 0))
    .toBe(0);
});

test('hovering the back-to-top icon never opens the outline panel', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const nav = page
    .getByRole('region', { name: 'Reader' })
    .getByRole('navigation', { name: 'Article sections' });
  const panel = nav.locator('[data-reader-outline-panel]');
  const toTop = nav.getByRole('button', { name: 'Back to top' });
  await expect(panel).toBeHidden();

  // The icon lives in the rail but outside the section track, so it neither opens the panel
  // on hover nor on the click that focuses it.
  await toTop.hover();
  // Opening is synchronous on `pointerenter`, so one painted frame is all a wrong
  // handler would need to show itself.
  await nextFrame(page);
  await expect(panel).toBeHidden();

  await toTop.click();
  await nextFrame(page);
  await expect(panel).toBeHidden();

  await nav.getByRole('button', { name: 'Section 20', exact: true }).hover();
  await expect(panel).toBeVisible();
});

test('a short pane scrolls the rows instead of pushing the icon out', async ({ page }) => {
  const many: Fixtures = {
    ...baseFixtures,
    details: {
      ...baseFixtures.details,
      a1: {
        ...baseFixtures.details['a1']!,
        contentHtml: Array.from(
          { length: 40 },
          (_value, index) => `<h2>Section ${index + 1}</h2><p>${PARAGRAPH.repeat(2)}</p>`,
        ).join(''),
      },
    },
  };
  await page.setViewportSize({ width: 1200, height: 520 });
  await openApp(page, many);
  await page.getByRole('button', { name: /First post/ }).click();

  const nav = page
    .getByRole('region', { name: 'Reader' })
    .getByRole('navigation', { name: 'Article sections' });
  const toTop = nav.getByRole('button', { name: 'Back to top' });
  const [navBox, toTopBox] = await Promise.all([nav.boundingBox(), toTop.boundingBox()]);
  if (!navBox || !toTopBox) throw new Error('outline rail did not render');
  expect(toTopBox.y + toTopBox.height).toBeLessThanOrEqual(navBox.y + navBox.height + 1);

  await bodyFrame(page).evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await toTop.click();
  await expect
    .poll(() => bodyFrame(page).evaluate(() => document.scrollingElement?.scrollTop ?? 0))
    .toBe(0);
});
