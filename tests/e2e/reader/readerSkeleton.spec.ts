import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import type { Fixtures } from '../support/fixtures';
import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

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
  await page.waitForTimeout(300);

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

  await page.waitForTimeout(1200);
  expect(imageServed).toBe(true);
  expect(await framesOf(page)).not.toContain('skeleton/body');
  await expect(reader.frameLocator('iframe').getByText('Second body')).toBeVisible();
});
