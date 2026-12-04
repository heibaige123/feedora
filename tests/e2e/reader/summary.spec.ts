import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { bodyFrame, callsOf, openApp, seedPreferences } from '../support/harness';

const DIGEST = {
  text: '本地摘要抽取了这篇文章最关键的两句话。它不联网，也不改写原文。',
  sentences: ['本地摘要抽取了这篇文章最关键的两句话。', '它不联网，也不改写原文。'],
  language: 'zh',
  sentenceCount: 9,
  summarySentenceCount: 2,
  algorithm: 'textrank-v1',
  processingTimeMs: 3,
};

function withDigest(): Fixtures {
  const fixtures: Fixtures = structuredClone(baseFixtures);
  const detail = fixtures.details['a1'];
  if (!detail) throw new Error('fixture a1 is missing its detail');
  fixtures.details['a1'] = { ...detail, digest: DIGEST };
  return fixtures;
}

test(
  'the reader shows the extracted summary above the body',
  { tag: '@smoke' },
  async ({ page }) => {
    await openApp(page, withDigest());
    await page.getByRole('button', { name: /First post/ }).click();

    const frame = page.getByRole('region', { name: 'Reader' }).frameLocator('iframe');
    const block = frame.locator('.digest');
    await expect(block).toContainText(DIGEST.sentences[0]!);
    await expect(frame.locator('.digest-label')).toHaveText(/摘要|Summary/);

    // It is a block of its own, above the article text rather than inside it.
    const order = await bodyFrame(page).evaluate(() => {
      const digest = document.querySelector('.digest');
      const body = document.querySelector('.body');
      if (!digest || !body) return 'missing';
      return digest.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING
        ? 'before'
        : 'after';
    });
    expect(order).toBe('before');
  },
);

test('the app asks for no summary once the setting is off', async ({ page }) => {
  await seedPreferences(page, { articleSummary: false });
  await openApp(page, withDigest());
  await page.getByRole('button', { name: /First post/ }).click();

  const frame = page.getByRole('region', { name: 'Reader' }).frameLocator('iframe');
  await expect(frame.getByRole('heading', { name: 'First post' })).toBeVisible();
  await expect(frame.locator('.digest')).toHaveCount(0);

  const calls = (await callsOf(page)).filter((call) => call.cmd === 'article_get');
  expect(calls.at(-1)?.args['includeSummary']).toBe(false);
});

test('the row menu can regenerate the summary', async ({ page }) => {
  await openApp(page, withDigest());
  await page.getByRole('button', { name: /First post/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Regenerate summary' }).click();

  await expect
    .poll(async () =>
      (await callsOf(page)).some(
        (call) => call.cmd === 'article_summary_regenerate' && call.args['articleId'] === 'a1',
      ),
    )
    .toBe(true);
});
