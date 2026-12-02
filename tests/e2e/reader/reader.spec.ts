import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, openApp } from '../support/harness';

test('opening an article shows the toolbar and marks it read', async ({ page }) => {
  await openApp(page, baseFixtures);
  const row = page.getByRole('button', { name: /First post/ });
  await row.click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.getByRole('button', { name: 'Star' })).toBeVisible();
  await expect(reader.getByRole('button', { name: 'Preview page in app' })).toBeVisible();

  const calls = await callsOf(page);
  expect(calls.some((call) => call.cmd === 'article_set_read')).toBe(true);
});

test('switching articles swaps the body immediately and shows a skeleton', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.frameLocator('iframe').getByText('Body')).toBeVisible();

  await page.evaluate(() => {
    window.__E2E__!.delays = { article_get: 500 };
  });
  await page.getByRole('button', { name: /Second post/ }).click();

  await expect(reader.getByRole('status')).toBeVisible();
  await expect(reader.locator('iframe')).toHaveCount(0);
  const heights = await reader
    .locator('[data-slot="skeleton"]')
    .evaluateAll((bars) => bars.map((bar) => Math.round(bar.getBoundingClientRect().height)));
  expect(heights.filter((height) => height <= 16).length).toBeGreaterThanOrEqual(12);
  await expect(reader.frameLocator('iframe').getByText('Body')).toBeVisible();
});

test('rapid switches only keep the last requested article', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.evaluate(() => {
    window.__E2E__!.delays = { article_get: 200 };
  });

  await page.getByRole('button', { name: /First post/ }).click();
  await page.getByRole('button', { name: /Third post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.locator('iframe')).toHaveAttribute('title', /Third post/);
});

test('the read button toggles both ways', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await reader.getByRole('button', { name: 'Mark as unread' }).click();

  const calls = await callsOf(page);
  const last = calls.findLast((call) => call.cmd === 'article_set_read');
  expect(last?.args['read']).toBe(false);
  await expect(reader.getByRole('button', { name: 'Mark as read' })).toBeVisible();

  await reader.getByRole('button', { name: 'Mark as read' }).click();
  const calls2 = await callsOf(page);
  const last2 = calls2.findLast((call) => call.cmd === 'article_set_read');
  expect(last2?.args['read']).toBe(true);
  await expect(reader.getByRole('button', { name: 'Mark as unread' })).toBeVisible();
});

test('the star button toggles state and writes it back', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await reader.getByRole('button', { name: 'Star' }).click();
  await expect(reader.getByRole('button', { name: 'Unstar' })).toBeVisible();

  const calls = await callsOf(page);
  const last = calls.findLast((call) => call.cmd === 'article_set_starred');
  expect(last?.args['starred']).toBe(true);
});

test('the external button opens the system browser instead of navigating in-app', async ({
  page,
}) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  await page
    .getByRole('region', { name: 'Reader' })
    .getByRole('button', { name: 'Open original in browser' })
    .click();

  const calls = await callsOf(page);
  expect(calls.some((call) => call.cmd === 'plugin:opener|open_url')).toBe(true);
  await expect(page.getByRole('complementary')).toBeVisible();
});

test('opening a dialog hides the preview view', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await reader.getByRole('button', { name: 'Preview page in app' }).click();

  const visibility = (): Promise<unknown[]> =>
    callsOf(page).then((calls) =>
      calls
        .filter((call) => call.cmd === 'preview_set_visible')
        .map((call) => call.args['visible']),
    );
  await expect.poll(async () => (await visibility()).at(-1)).toBe(true);

  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect.poll(async () => (await visibility()).at(-1)).toBe(false);

  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(async () => (await visibility()).at(-1)).toBe(true);
});

test('the code copy button writes the whole block to the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const copy = page.frameLocator('iframe').getByRole('button', { name: 'Copy code' });
  await copy.click();

  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .querySelector('iframe')
            ?.contentDocument?.querySelector('.code-copy')
            ?.getAttribute('data-copied') ?? null,
      ),
    )
    .toBe('true');
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('func Baz() string {');
});

test('switching scope never flashes a loading copy in the reader', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.evaluate(() => {
    window.__E2E__!.delays = { articles_list: 600 };
  });

  await page
    .getByRole('complementary')
    .getByRole('button', { name: /^Source Two/ })
    .click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.getByText('No article selected')).toBeVisible();
  await expect(reader.getByText('Opening…')).toHaveCount(0);

  await expect(
    page.getByRole('region', { name: 'Article list' }).getByRole('listitem'),
  ).toHaveCount(1);
  await expect(reader.getByText('No article selected')).toBeVisible();
  await expect(reader.getByText('Opening…')).toHaveCount(0);
});

test('opening mode Browser goes straight to the in-app web preview', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('feedora.preferences.v1', JSON.stringify({ openMode: 'browser' }));
  });
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.getByRole('button', { name: 'Close web preview' })).toBeVisible();
  await expect
    .poll(async () => (await callsOf(page)).some((call) => call.cmd === 'preview_open'))
    .toBe(true);
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('toolbar slots stay fixed when the read state toggles', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  const star = reader.getByRole('button', { name: 'Star' });
  const external = reader.getByRole('button', { name: 'Open original in browser' });

  const before = {
    star: (await star.boundingBox())?.x,
    external: (await external.boundingBox())?.x,
  };

  await reader.getByRole('button', { name: 'Mark as unread' }).click();
  await expect(reader.getByRole('button', { name: 'Mark as read' })).toBeVisible();
  const after = {
    star: (await star.boundingBox())?.x,
    external: (await external.boundingBox())?.x,
  };

  expect(after.star).toBe(before.star);
  expect(after.external).toBe(before.external);
});

test('inline code is one step smaller; code blocks stay 13px', async ({ page }) => {
  const fixtures = structuredClone(baseFixtures);
  const detail = fixtures.details.a1;
  if (!detail) throw new Error('fixture is missing details for a1');

  fixtures.details.a1 = {
    ...detail,
    contentHtml:
      '<p>The package <a href="https://pkg.go.dev/encoding/json/v2"><code>encoding/json/v2</code></a> appears in a sentence.</p>' +
      '<pre><code>fmt.Println("hi")</code></pre>',
  };

  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  await expect
    .poll(() =>
      page.evaluate(() => {
        const doc = document.querySelector('iframe')?.contentDocument;
        const body = doc?.querySelector('.body p');
        const inline = doc?.querySelector('.body p code');
        const block = doc?.querySelector('.body pre code');
        if (!body || !inline || !block) return null;
        return {
          body: parseFloat(getComputedStyle(body).fontSize),
          inline: parseFloat(getComputedStyle(inline).fontSize),
          block: parseFloat(getComputedStyle(block).fontSize),
          inlineBackground: getComputedStyle(inline).backgroundColor,
        };
      }),
    )
    .toEqual({
      body: 16,
      inline: 14.4,
      block: 13,
      inlineBackground: expect.not.stringMatching(/rgba\(0, 0, 0, 0\)/),
    });
});

test('reopening a loaded article skips the refetch', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  await expect(page.frameLocator('iframe').getByText('Body')).toBeVisible();
  await page.getByRole('button', { name: /Second post/ }).click();
  await expect(page.frameLocator('iframe').getByText('Body')).toBeVisible();

  const before = (await callsOf(page)).filter((call) => call.cmd === 'article_get').length;
  await page.getByRole('button', { name: /First post/ }).click();
  await expect(page.frameLocator('iframe').getByText('Body')).toBeVisible();
  await expect
    .poll(async () => (await callsOf(page)).filter((call) => call.cmd === 'article_get').length)
    .toBe(before);
});

test('read and star updates do not reload the article body', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  await expect(page.frameLocator('iframe').getByText('Body')).toBeVisible();

  const frame = page.frames().find((candidate) => candidate !== page.mainFrame());
  if (!frame) throw new Error('reader iframe not found');
  await frame.evaluate(() => {
    document.body.dataset.marker = 'kept';
  });

  const reader = page.getByRole('region', { name: 'Reader' });
  await reader.getByRole('button', { name: 'Star' }).click();
  await expect(reader.getByRole('button', { name: 'Unstar' })).toBeVisible();
  await reader.getByRole('button', { name: 'Mark as unread' }).click();
  await expect(reader.getByRole('button', { name: 'Mark as read' })).toBeVisible();

  const marker = await page
    .frames()
    .find((candidate) => candidate !== page.mainFrame())
    ?.evaluate(() => document.body.dataset.marker);
  expect(marker).toBe('kept');
});

test('the toolbar stays while the selected body loads', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.evaluate(() => {
    window.__E2E__!.delays = { article_get: 600 };
  });
  await page.getByRole('button', { name: /Third post/ }).click();

  const reader = page.getByRole('region', { name: 'Reader' });
  await expect(reader.getByRole('button', { name: 'Star' })).toBeVisible();
  await expect(reader.getByRole('button', { name: 'Star' })).toBeDisabled();
  await expect(reader.getByRole('status')).toBeVisible();
  await expect(page.frameLocator('iframe').getByText('Body')).toBeVisible();
});
