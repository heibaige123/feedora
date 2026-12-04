import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { PARAGRAPH, baseFixtures, longBodyFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { bodyFrame, openApp } from '../support/harness';

const fixtures: Fixtures = longBodyFixtures;

function scrollTopOf(page: Page): Promise<number> {
  return bodyFrame(page).evaluate(() => document.scrollingElement?.scrollTop ?? 0);
}

test(
  'the outline rail lists sections and tracks reading progress',
  { tag: '@smoke' },
  async ({ page }) => {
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

    // No track: the unfilled rest stays the pane's own background, so the bar can
    // never read as a groove.
    const track = await reader
      .locator('[data-reader-progress]')
      .evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(track).toBe('rgba(0, 0, 0, 0)');

    // The bar belongs to the body, not the pane: it starts right under the toolbar.
    const [barBox, headerBox] = await Promise.all([
      reader.locator('[data-reader-progress]').boundingBox(),
      reader.locator('header').first().boundingBox(),
    ]);
    if (!barBox || !headerBox) throw new Error('progress bar did not render');
    expect(barBox.y).toBeGreaterThanOrEqual(headerBox.y + headerBox.height - 1);
  },
);

test('the current section follows the reading line, not the top edge', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const nav = page
    .getByRole('region', { name: 'Reader' })
    .getByRole('navigation', { name: 'Article sections' });
  const frame = bodyFrame(page);
  const geometry = await frame.evaluate(() => {
    const heading = document.querySelectorAll<HTMLElement>('.body h2')[4];
    const scroller = document.scrollingElement;
    return {
      top: (heading?.getBoundingClientRect().top ?? 0) + (scroller?.scrollTop ?? 0),
      viewport: scroller?.clientHeight ?? 0,
    };
  });
  expect(geometry.viewport).toBeGreaterThan(400);

  // A heading a third of the way down the pane is already the one being read.
  await frame.evaluate(
    (y: number) => window.scrollTo(0, y),
    Math.round(geometry.top - geometry.viewport * 0.3),
  );
  await expect(nav.getByRole('button', { name: 'Section 5', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );

  // Past the reading line it hands over; before that the previous row stays.
  await frame.evaluate(
    (y: number) => window.scrollTo(0, y),
    Math.round(geometry.top - geometry.viewport * 0.55),
  );
  await expect(nav.getByRole('button', { name: 'Section 4', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );

  // The top of the article marks the first section instead of nothing.
  await frame.evaluate(() => window.scrollTo(0, 0));
  await expect(nav.getByRole('button', { name: 'Section 1', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );
});

test('the rail follows a document that scrolls on body', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  const nav = reader.getByRole('navigation', { name: 'Article sections' });
  const progress = reader.getByRole('group', { name: /Reading progress/ });
  const frame = bodyFrame(page);

  // WebKit can hand the scrolling to `body` while `html` reports no overflow: then
  // scrollingElement.scrollTop stays 0 and no scroll event reaches the window.
  await frame.evaluate(() => {
    const style = document.createElement('style');
    style.textContent =
      'html { overflow: hidden; height: 100% } body { height: 100%; overflow: auto }';
    document.head.append(style);
  });
  await expect(progress).toHaveAttribute('aria-label', 'Reading progress 0%');

  const expected = await frame.evaluate(() => {
    const body = document.body;
    body.scrollTop = 1800;
    return Math.round((body.scrollTop / (body.scrollHeight - body.clientHeight)) * 100);
  });
  expect(expected).toBeGreaterThan(10);
  await expect(progress).toHaveAttribute('aria-label', `Reading progress ${expected}%`);

  // Jumping to a row must move the box that actually scrolls, not the window.
  await nav.getByRole('button', { name: 'Section 14', exact: true }).click();
  await expect.poll(() => frame.evaluate(() => document.body.scrollTop)).toBeGreaterThan(1800);
  await expect(nav.getByRole('button', { name: 'Section 14', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );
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

test('the outline rail is vertically centered in the pane', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1000 });
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  const nav = reader.getByRole('navigation', { name: 'Article sections' });
  const ring = reader.getByRole('group', { name: /Reading progress/ });
  const toTop = nav.getByRole('button', { name: 'Back to top' });
  const [navBox, ringBox, lastBox] = await Promise.all([
    nav.boundingBox(),
    ring.boundingBox(),
    toTop.boundingBox(),
  ]);
  if (!navBox || !ringBox || !lastBox) throw new Error('outline rail did not render');

  const above = ringBox.y - navBox.y;
  const below = navBox.y + navBox.height - (lastBox.y + lastBox.height);
  expect(Math.abs(above - below)).toBeLessThan(20);
});

test('the outline rail stays off mobile widths', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.getByRole('navigation', { name: 'Article sections' })).toBeHidden();
  const bar = reader.locator('[data-reader-progress]');
  await expect(bar).toBeVisible();
  const [barBox, headerBox] = await Promise.all([
    bar.boundingBox(),
    reader.locator('header').first().boundingBox(),
  ]);
  if (!barBox || !headerBox) throw new Error('progress bar did not render');
  expect(barBox.y).toBeGreaterThanOrEqual(headerBox.y + headerBox.height - 1);

  await page.setViewportSize({ width: 1200, height: 900 });
  await expect(reader.getByRole('navigation', { name: 'Article sections' })).toBeVisible();
});

test('hovering the rail expands the full outline at the current section', async ({ page }) => {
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
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, many);
  await page.getByRole('button', { name: /First post/ }).click();

  const nav = page
    .getByRole('region', { name: 'Reader' })
    .getByRole('navigation', { name: 'Article sections' });
  const panel = nav.locator('[data-reader-outline-panel]');
  await expect(panel).toBeHidden();

  const railRow = nav.getByRole('button', { name: 'Section 30', exact: true });
  await railRow.click();
  await expect(railRow).toHaveAttribute('aria-current', 'true');

  await nav.hover();
  const panelRow = panel.getByRole('button', { name: 'Section 30 H2', exact: true });
  await expect(panelRow).toHaveAttribute('aria-current', 'true');

  const [panelBox, rowBox] = await Promise.all([panel.boundingBox(), panelRow.boundingBox()]);
  if (!panelBox || !rowBox) throw new Error('outline panel did not render');
  expect(rowBox.y).toBeGreaterThanOrEqual(panelBox.y - 1);
  expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(panelBox.y + panelBox.height + 1);

  // The panel sizes to its content, never scrolls, and marks clipped rows with an ellipsis.
  expect(panelBox.width).toBeLessThan(1200);
  const overflow = await panel.evaluate((node) => getComputedStyle(node).overflowY);
  expect(overflow).toBe('visible');
  await expect(panel.getByText('…', { exact: true })).toHaveCount(1);

  // Crossing the rail-to-panel gap must not drop the panel.
  await page.mouse.move(panelBox.x + panelBox.width / 2, panelBox.y + panelBox.height / 2, {
    steps: 8,
  });
  await expect(panel).toBeVisible();
});

test('the progress and outline rebind after the body reloads', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  const ring = reader.getByRole('group', { name: /Reading progress/ });
  await expect(ring).toHaveAttribute('aria-label', 'Reading progress 0%');

  await bodyFrame(page).evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(ring).toHaveAttribute('aria-label', 'Reading progress 100%');

  // The place is sampled on a timer, so a remount can only restore what has been
  // written: wait for the bottom to reach the backend first.
  await expect
    .poll(() => page.evaluate(() => window.__E2E__?.state?.positions?.['a1'] ?? 0))
    .toBeGreaterThan(0.9);

  // Toggling the web preview remounts the body: the iframe reloads from the same
  // blob URL, so `ready` never flips and only a fresh load can rebind the outline.
  await reader.getByRole('button', { name: 'Preview page in app' }).click();
  await expect(reader.getByRole('button', { name: 'Close web preview' })).toBeVisible();
  await reader.getByRole('button', { name: 'Close web preview' }).click();
  await expect(
    reader.frameLocator('iframe').getByRole('heading', { name: 'First post' }),
  ).toBeVisible();
  // The remount lands where the reader stopped — the bottom — so the ring proves it
  // measured the new document's box rather than keeping the old one's numbers.
  await expect(ring).toHaveAttribute('aria-label', 'Reading progress 100%');

  await bodyFrame(page).evaluate(() => window.scrollTo(0, 0));
  await expect(ring).toHaveAttribute('aria-label', 'Reading progress 0%');

  await bodyFrame(page).evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(ring).toHaveAttribute('aria-label', 'Reading progress 100%');
});
