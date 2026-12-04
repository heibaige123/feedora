import { expect, test } from '@playwright/test';

import { baseFixtures, feedTemplate } from '../support/fixtures';
import type { Fixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

// A subscription that is on the sidebar but holds no rows: never fetched yet, or its
// articles were evicted. Opening it is the one moment the reader expects the site's
// content, so the shell asks Rust for it once.
function withEmptyFeed(): Fixtures {
  const fixtures: Fixtures = structuredClone(baseFixtures);
  fixtures.feeds = [
    ...fixtures.feeds,
    {
      ...feedTemplate,
      id: 'f3',
      title: 'Empty feed',
      url: 'https://empty.example.com/rss',
      urlNormalized: 'https://empty.example.com/rss',
      siteUrl: 'https://empty.example.com',
    },
  ];
  return fixtures;
}

test('opening a feed with nothing stored refreshes it once', async ({ page }) => {
  await openApp(page, withEmptyFeed());
  const sidebar = page.getByRole('complementary');
  const emptyFeed = sidebar.getByRole('button', { name: /^Empty feed/ });

  await emptyFeed.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Empty feed');

  await expect
    .poll(
      async () =>
        (await callsOf(page)).filter(
          (call) => call.cmd === 'feeds_refresh' && call.args['feedId'] === 'f3',
        ).length,
    )
    .toBe(1);

  // Coming back to the same empty feed does not fetch it again in the same session.
  await sidebar.getByRole('button', { name: /^Source One/ }).click();
  await emptyFeed.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Empty feed');

  const calls = await callsOf(page);
  expect(
    calls.filter((call) => call.cmd === 'feeds_refresh' && call.args['feedId'] === 'f3'),
  ).toHaveLength(1);
});
