import { expect, test } from '@playwright/test';

import type { Fixtures } from '../support/fixtures';
import { baseFixtures } from '../support/fixtures';
import { callsOf, emitEvent, openApp } from '../support/harness';

const BODY_EVENT = 'feedora://article-body';

// The second row ships without a body: the feed only had an excerpt, which is what
// makes the core fetch the page in the background.
function excerptOnly(): Fixtures {
  const fixtures: Fixtures = structuredClone(baseFixtures);
  fixtures.details = {
    ...fixtures.details,
    a2: {
      ...fixtures.articles[1]!,
      contentHtml: null,
      contentSource: null,
      wordCount: null,
      digest: null,
      bodyPending: true,
      excerptOnly: false,
      scrollRatio: 0,
    },
  };
  return fixtures;
}

test('a body still being fetched shows the excerpt, not skeleton lines', async ({ page }) => {
  await openApp(page, excerptOnly());
  const reader = page.getByRole('region', { name: 'Reader' });
  await page.getByRole('button', { name: /Second post/ }).click();

  // The feed's own text is on screen while the page is on the wire.
  await expect(reader.getByText('Summary of Second post.')).toBeVisible();
  await expect(reader.getByRole('status')).toHaveText('Fetching the full text…');
  await expect(reader.locator('[data-slot="skeleton"]')).toHaveCount(0);

  // Rust stores the extracted body and says so; the document replaces the excerpt.
  await page.evaluate(() => {
    const detail = window.__E2E__?.state?.details['a2'];
    if (!detail) throw new Error('fixture missing');
    detail['contentHtml'] = '<p>Fetched body</p>';
    detail['contentSource'] = 'readability';
    detail['bodyPending'] = false;
  });
  await emitEvent(page, BODY_EVENT, { articleId: 'a2', stored: true });

  await expect(reader.frameLocator('iframe').getByText('Fetched body')).toBeVisible();
  await expect(reader.getByRole('status')).toHaveCount(0);
});

test('a failed fetch falls back to the missing-body copy', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, excerptOnly());
  const reader = page.getByRole('region', { name: 'Reader' });
  await page.getByRole('button', { name: /Second post/ }).click();
  await expect(reader.getByRole('status')).toHaveText('Fetching the full text…');

  await emitEvent(page, BODY_EVENT, { articleId: 'a2', stored: false });

  await expect(reader.getByRole('status')).toHaveCount(0);
  await expect(
    reader.getByText(
      'This feed only provides a summary. Open the original page to read the whole article.',
    ),
  ).toBeVisible();
  await expect(reader.locator('iframe')).toHaveCount(0);
});

// `x.com`-style sources: the page is a login wall, so the core never fetches it and
// the feed's own text is the article.
function loginWall(): Fixtures {
  const fixtures: Fixtures = structuredClone(baseFixtures);
  fixtures.details = {
    ...fixtures.details,
    a2: {
      ...fixtures.articles[1]!,
      contentHtml: null,
      contentSource: null,
      wordCount: null,
      digest: null,
      bodyPending: false,
      excerptOnly: true,
      scrollRatio: 0,
    },
  };
  return fixtures;
}

test('a login-wall source shows its feed text as the body, with no fetch notice', async ({
  page,
}) => {
  await openApp(page, loginWall());
  const reader = page.getByRole('region', { name: 'Reader' });
  await page.getByRole('button', { name: /Second post/ }).click();

  await expect(reader.getByText('Summary of Second post.')).toBeVisible();
  // Nothing is pending, so there is no status line, no failure copy and no buttons:
  // the post's own words are the body, and the header already opens the original.
  await expect(reader.getByRole('status')).toHaveCount(0);
  await expect(reader.getByText(/only provides a summary/)).toHaveCount(0);
  await expect(reader.getByRole('button', { name: 'Preview in app' })).toHaveCount(0);
  await expect(reader.locator('iframe')).toHaveCount(0);
});

test('opening a row warms the two below it', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  await expect(
    page.getByRole('region', { name: 'Reader' }).frameLocator('iframe').getByText('Body'),
  ).toBeVisible();

  const calls = await callsOf(page);
  const prefetch = calls.findLast((call) => call.cmd === 'articles_prefetch_bodies');
  expect(prefetch?.args['articleIds']).toEqual(['a2', 'a3']);
});
