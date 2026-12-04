import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import type { Fixtures } from '../support/fixtures';
import { baseFixtures } from '../support/fixtures';
import { callsOf, nextFrame, openApp } from '../support/harness';

// Frames, not instants: the flicker under test lives between two paints.
async function recordFrames(page: Page): Promise<void> {
  await page.evaluate(() => {
    const reader = document.querySelector('section[aria-label="Reader"]');
    const e2e = window.__E2E__;
    if (!reader || !e2e) throw new Error('reader harness missing');
    const frames: string[] = [];
    e2e.frames = frames;
    const bodyText = (): string => {
      const doc = reader.querySelector('iframe')?.contentDocument;
      return doc && doc.URL !== 'about:blank' ? doc.body.innerText.trim() : '';
    };
    const sample = (): void => {
      const skeleton = reader.querySelector('[data-slot="skeleton"]') !== null;
      const state = `${skeleton ? 'skeleton' : 'clear'}/${bodyText() ? 'body' : 'blank'}`;
      if (frames.at(-1) !== state) frames.push(state);
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
}

function framesOf(page: Page): Promise<string[]> {
  return page.evaluate(() => window.__E2E__?.frames ?? []);
}

test('a switch that lands inside the delay never paints a skeleton', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.frameLocator('iframe').getByText('Body')).toBeVisible();

  await recordFrames(page);
  await page.evaluate(() => {
    window.__E2E__!.delays = { article_get: 60 };
  });
  await page.getByRole('button', { name: /Second post/ }).click();
  await expect(reader.frameLocator('iframe').getByText('Body')).toBeVisible();
  // The body is painted, so the skeleton's own delay can no longer fire: one more
  // frame of sampling is enough to catch it if it were ever brought back.
  await nextFrame(page);

  expect((await framesOf(page)).filter((state) => state.startsWith('skeleton'))).toEqual([]);
});

test('a slow image never brings the skeleton back over a painted body', async ({ page }) => {
  let imageServed = false;
  await page.route('https://img.example.com/slow.png', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 900));
    imageServed = true;
    await route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"></svg>',
    });
  });
  const fixtures: Fixtures = structuredClone(baseFixtures);
  fixtures.details = {
    a2: {
      ...fixtures.articles[1]!,
      contentHtml: '<p>Second body</p><img src="https://img.example.com/slow.png" alt="">',
      contentSource: 'feed',
      wordCount: 2,
      digest: null,
      bodyPending: false,
      excerptOnly: false,
      scrollRatio: 0,
    },
  };

  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.frameLocator('iframe').getByText('Body')).toBeVisible();

  await recordFrames(page);
  await page.getByRole('button', { name: /Second post/ }).click();
  await expect(reader.frameLocator('iframe').getByText('Second body')).toBeVisible();

  // The body is readable while the image is still on the wire: that is exactly
  // where the timed skeleton used to drop its placeholder lines over the text.
  expect(imageServed).toBe(false);
  expect(await framesOf(page)).not.toContain('skeleton/body');

  // The route answers 900 ms late: wait for it, not for a number that outruns it.
  await expect.poll(() => imageServed).toBe(true);

  expect(await framesOf(page)).not.toContain('skeleton/body');
  await expect(reader.frameLocator('iframe').getByText('Second body')).toBeVisible();
});

test('the toolbar shows the row state while the selected body loads', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.evaluate(() => {
    window.__E2E__!.delays = { article_get: 600 };
  });
  await page.getByRole('button', { name: /Third post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.getByRole('status')).toBeVisible();

  // The row already carries everything the toolbar renders, so nothing has to go
  // grey or disappear while `article_get` is in flight.
  const star = reader.getByRole('button', { name: 'Star' });
  await expect(star).toBeEnabled();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(reader.getByRole('button', { name: 'Mark as unread' })).toBeEnabled();
  await expect(reader.getByRole('button', { name: 'Preview page in app' })).toBeVisible();
  await expect(reader.getByRole('button', { name: 'Open original in browser' })).toBeVisible();

  // A toggle before the detail lands hits the row; the arrival must not undo it.
  await star.click();
  const unstar = reader.getByRole('button', { name: 'Unstar' });
  await expect(unstar).toHaveAttribute('aria-pressed', 'true');
  await expect(reader.frameLocator('iframe').getByText('Body')).toBeVisible();
  await expect(unstar).toHaveAttribute('aria-pressed', 'true');

  const calls = await callsOf(page);
  expect(calls.findLast((call) => call.cmd === 'article_set_starred')?.args['starred']).toBe(true);
});
