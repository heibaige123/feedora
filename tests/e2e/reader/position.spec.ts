import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { longBodyFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

/**
 * The body is measured from the host, through the iframe element, rather than from a
 * `Frame` handle: switching articles replaces the document, and a handle taken before
 * the switch keeps pointing at the detached one.
 */
interface Place {
  ratio: number;
  range: number;
  top: number;
}

function place(page: Page): Promise<Place> {
  return page.evaluate(() => {
    const root = document.querySelector('iframe')?.contentDocument?.documentElement;
    if (!root) return { ratio: 0, range: 0, top: 0 };
    const range = root.scrollHeight - root.clientHeight;
    return { ratio: range > 0 ? root.scrollTop / range : 0, range, top: root.scrollTop };
  });
}

/** Scrolls the body to `fraction` of its range and returns where it landed. */
function scrollTo(page: Page, fraction: number): Promise<Place> {
  return page.evaluate((share) => {
    const root = document.querySelector('iframe')?.contentDocument?.documentElement;
    if (!root) return { ratio: 0, range: 0, top: 0 };
    const range = root.scrollHeight - root.clientHeight;
    root.scrollTop = Math.round(range * share);
    return { ratio: range > 0 ? root.scrollTop / range : 0, range, top: root.scrollTop };
  }, fraction);
}

/**
 * A programmatic `scrollTop` is not a gesture, and the body reports no scroll events
 * inside the sandbox: the reader samples on `pointerup`, one frame later. Without this
 * the place would wait for the one-second interval, which is exactly what the test
 * below is about not doing.
 */
async function gestureScroll(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.querySelector('iframe')?.contentWindow?.dispatchEvent(new PointerEvent('pointerup'));
  });
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

const savedRatio = (page: Page): Promise<number> =>
  page.evaluate(() => window.__E2E__?.state?.positions?.['a1'] ?? 0);

/** Opens the long article and waits for its body to finish growing. */
async function openFirstPost(page: Page): Promise<void> {
  await page.getByRole('button', { name: /First post/ }).click();
  // A scroll into a half-parsed document is not a place the reader could have
  // chosen, and the sampler rightly ignores the resize that follows it.
  await expect.poll(async () => (await place(page)).range).toBeGreaterThan(4000);
}

test('an article reopens where the reader stopped', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, longBodyFixtures);
  await openFirstPost(page);

  const target = await scrollTo(page, 0.5);
  await gestureScroll(page);
  await expect.poll(() => savedRatio(page)).toBeGreaterThan(target.ratio - 0.05);

  await page.getByRole('button', { name: /Second post/ }).click();
  await expect(page.getByRole('heading', { name: 'Second post' })).toBeVisible();
  await page.getByRole('button', { name: /First post/ }).click();

  await expect.poll(async () => (await place(page)).ratio).toBeGreaterThan(target.ratio - 0.05);
});

test('switching articles before the timer fires still keeps the place', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, longBodyFixtures);
  await openFirstPost(page);

  const target = await scrollTo(page, 0.5);
  // A sample that lands while the body is still growing is a re-measure, not a save, so
  // keep gesturing until the place is recorded. The one-second interval is never waited
  // for: that is the point of the test.
  await expect
    .poll(async () => {
      await gestureScroll(page);
      return savedRatio(page);
    })
    .toBeGreaterThan(target.ratio - 0.05);

  await page.getByRole('button', { name: /Second post/ }).click();
  await expect(page.getByRole('heading', { name: 'Second post' })).toBeVisible();
  await page.getByRole('button', { name: /First post/ }).click();
  await expect.poll(async () => (await place(page)).ratio).toBeGreaterThan(target.ratio - 0.05);
});

test('an article opened for the first time starts at the top', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, longBodyFixtures);
  await openFirstPost(page);

  // The open is itself a write — it stamps the article as opened — carrying the ratio
  // it found, zero, so nothing may pull the reader mid-body on the first visit.
  await expect.poll(() => savedRatio(page)).toBe(0);
  expect((await place(page)).ratio).toBeLessThan(0.01);
});
