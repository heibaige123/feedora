import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

interface PaneSample {
  /** The list is showing skeleton bars instead of its answer. */
  bars: boolean;
  /** The reader fell back to its "no article selected" copy. */
  pickOne: boolean;
}

declare global {
  interface Window {
    panes?: PaneSample[];
  }
}

const emptyLibrary = { feeds: [], groups: [], tags: [], articles: [], details: {} };

// Two feeds that came back with nothing, both ungrouped so each is its own row.
const twoEmptyFeeds = {
  ...baseFixtures,
  feeds: baseFixtures.feeds.map((feed) => ({ ...feed, unread: 0, categoryId: null })),
  groups: [],
  tags: [],
  articles: [],
  details: {},
};
// `Source One` never produced an article, `Source Two` did.
const oneEmptyFeed = {
  ...twoEmptyFeeds,
  feeds: twoEmptyFeeds.feeds.map((feed) => (feed.id === 'f2' ? { ...feed, unread: 1 } : feed)),
  articles: baseFixtures.articles.filter((article) => article.feedId === 'f2'),
};

// Short enough that the slow-query skeleton (armed at 150ms) can never show, long
// enough that the frame the switch used to paint is a separate one from the answer.
const QUICK_LIST = 60;
// Long enough for the reader to be inspected while the answer is still on its way.
const SLOW_LIST = 600;

// A Node-side snapshot can step over the frame between the click and the answer; the
// page samples itself on every mutation instead, so "it was blank for one frame"
// becomes something a test can see.
async function watchPanes(page: Page): Promise<void> {
  await page.evaluate(() => {
    const bars = '#article-list [aria-busy="true"]';
    const readerPane = 'section[aria-label="Reader"]';
    const sample = (): void => {
      const reader = document.querySelector(readerPane)?.textContent ?? '';
      window.panes?.push({
        bars: document.querySelector(bars) !== null,
        pickOne: reader.includes('No article selected'),
      });
    };
    window.panes = [];
    sample();
    new MutationObserver(sample).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  });
}

function counted(samples: PaneSample[], key: keyof PaneSample): number {
  return samples.filter((sample) => sample[key]).length;
}

test('empty database: list and reader tell the same story', async ({ page }) => {
  await openApp(page, emptyLibrary);

  const list = page.getByRole('region', { name: 'Article list' });
  await expect(list.getByText('No feeds yet')).toBeVisible();
  await expect(list.getByRole('button', { name: /Add feed/ })).toBeVisible();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.getByText('Nothing here yet')).toBeVisible();
  await expect(reader.getByText('Add your first feed and its articles land here.')).toBeVisible();
  await expect(reader.getByText(/Pick one/)).toHaveCount(0);
  await expect(page.getByText(/left/)).toHaveCount(0);
});

test('after the first feed, the reader switches to an empty view message', async ({ page }) => {
  await openApp(page, emptyLibrary);

  await page
    .getByRole('region', { name: 'Article list' })
    .getByRole('button', { name: /Add feed/ })
    .click();
  await page.getByRole('textbox').fill('https://first.example.com');
  await page.getByRole('textbox').press('Enter');
  await page.getByRole('button', { name: 'Open feed' }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.getByText('Nothing in this view')).toBeVisible();
  await expect(reader.getByText('Try another view, or refresh your feeds.')).toBeVisible();
});

// Switching onto another empty feed used to arm the boot skeleton and take the
// reader's "no article selected" copy: both panes blanked for a frame, which reads
// as the app having lost the library. The previous answer stays on screen until the
// new list lands, because it is still the only one this scope has given. The feed is
// now also refreshed as it opens (it holds nothing stored), so the list may show its
// fill skeleton while that runs — the reader's copy is what must not move.
test('switching between two empty feeds keeps the reader on its copy', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page, twoEmptyFeeds, { delays: { articles_list: QUICK_LIST } });

  const sidebar = page.getByRole('complementary');
  const list = page.getByRole('region', { name: 'Article list' });
  const reader = page.getByRole('region', { name: 'Reader' });

  await sidebar.getByRole('button', { name: /^Source One/ }).click();
  await expect(list.getByText('Nothing here')).toBeVisible();
  await expect(reader.getByText('Nothing in this view')).toBeVisible();

  await watchPanes(page);
  await sidebar.getByRole('button', { name: /^Source Two/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Source Two');
  await expect(list.getByText('Nothing here')).toBeVisible();
  await expect(reader.getByText('Nothing in this view')).toBeVisible();

  const samples = await page.evaluate(() => window.panes ?? []);
  expect(samples.length).toBeGreaterThan(1);
  expect(counted(samples, 'pickOne')).toBe(0);
  // The refresh has answered by now; the list is back on its settled copy.
  await expect(list.getByText('Nothing here')).toBeVisible();
  await expect(reader.getByText('Nothing in this view')).toBeVisible();
});

test('the reader keeps the empty copy until the incoming rows are real', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openApp(page, oneEmptyFeed, { delays: { articles_list: SLOW_LIST } });

  const sidebar = page.getByRole('complementary');
  const reader = page.getByRole('region', { name: 'Reader' });

  await sidebar.getByRole('button', { name: /^Source One/ }).click();
  await expect(reader.getByText('Nothing in this view')).toBeVisible();

  await sidebar.getByRole('button', { name: /^Source Two/ }).click();
  // Rows are on the way, but the reader has been handed none: "pick one from the
  // list" would be a promise the list cannot keep yet. Measured in the page, so the
  // round trip to Node cannot miss the frame it is asking about.
  const midFlight = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const text = document.querySelector('section[aria-label="Reader"]')?.textContent ?? '';
    return {
      emptyView: text.includes('Nothing in this view'),
      pickOne: text.includes('No article selected'),
    };
  });
  expect(midFlight.emptyView).toBe(true);
  expect(midFlight.pickOne).toBe(false);

  await expect(page.getByRole('button', { name: /Third post/ })).toBeVisible();
  // Three panes open the first row of a new list, so the reader lands on the article
  // it can now name instead of parking on "pick one" for a beat.
  await expect(
    reader.frameLocator('iframe').getByRole('heading', { name: 'Third post' }),
  ).toBeVisible();
});
