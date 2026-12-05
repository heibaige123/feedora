import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { callsOf, nextFrame, openApp } from '../support/harness';

const withLinks = {
  ...baseFixtures,
  details: {
    a1: {
      ...baseFixtures.details.a1!,
      contentHtml:
        '<p>In the body, <a href="/posts/hello">Hello</a> is a relative address, ' +
        '<a href="https://example.com/very/long/path?with=query&amp;and=more">long link</a> is absolute.</p>' +
        '<p><a href="#section-2">in-page jump</a> has no address to show.</p>',
    },
  },
};

const withMail = {
  ...baseFixtures,
  details: {
    a1: {
      ...baseFixtures.details.a1!,
      contentHtml: '<p>Write to <a href="mailto:hi@example.com">hi@example.com</a>.</p>',
    },
  },
};

const withLinkedImage = {
  ...baseFixtures,
  details: {
    a1: {
      ...baseFixtures.details.a1!,
      contentHtml:
        '<p><a href="https://logo.example.com/">' +
        '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="Logo">' +
        '</a></p>',
    },
  },
};

test('a picture wrapped in a link keeps no anchor and shows no tooltip', async ({ page }) => {
  await openApp(page, withLinkedImage);
  await page.getByRole('button', { name: /First post/ }).click();

  const frame = page.frameLocator('iframe');
  await expect(frame.locator('img')).toHaveCount(1);
  await expect(frame.locator('a')).toHaveCount(0);

  await frame.locator('img').hover();
  await expect(page.locator('.link-tip')).toBeHidden();
});

test('hovering an external link shows the full address and hides it on leave', async ({ page }) => {
  await openApp(page, withLinks);
  await page.getByRole('button', { name: /First post/ }).click();

  const tip = page.locator('.link-tip');
  await expect(tip).toBeHidden();

  await page.frameLocator('iframe').getByRole('link', { name: 'Hello' }).hover();
  await expect(tip).toBeVisible();
  await expect(tip).toHaveText('https://a.example.com/posts/hello');

  await page.frameLocator('iframe').locator('p').first().hover();
  await expect(tip).toBeHidden();
});

test('in-page anchors show no tooltip', async ({ page }) => {
  await openApp(page, withLinks);
  await page.getByRole('button', { name: /First post/ }).click();

  await page.frameLocator('iframe').getByRole('link', { name: 'in-page jump' }).hover();
  await expect(page.locator('.link-tip')).toBeHidden();
});

test('long addresses wrap instead of creating a horizontal scrollbar', async ({ page }) => {
  await openApp(page, withLinks);
  await page.getByRole('button', { name: /First post/ }).click();

  await page.frameLocator('iframe').getByRole('link', { name: 'long link' }).hover();
  const tip = page.locator('.link-tip');
  await expect(tip).toBeVisible();

  const fit = await page.evaluate(() => {
    const frame = document.querySelector('iframe');
    const doc = frame?.contentDocument;
    const rect = document.querySelector('.link-tip')?.getBoundingClientRect();
    return {
      overflowX: doc ? doc.documentElement.scrollWidth - doc.documentElement.clientWidth : null,
      insideWindow: Boolean(
        rect &&
        rect.left >= 0 &&
        rect.right <= window.innerWidth &&
        rect.top >= 0 &&
        rect.bottom <= window.innerHeight,
      ),
    };
  });
  expect(fit.overflowX).toBeLessThanOrEqual(1);
  expect(fit.insideWindow).toBe(true);
});

test('body links have no underline until hover grows it from left to right', async ({ page }) => {
  await openApp(page, withLinks);
  await page.getByRole('button', { name: /First post/ }).click();
  const link = page.frameLocator('iframe').getByRole('link', { name: 'Hello' });
  await link.waitFor();

  const read = (selector: string) =>
    page.evaluate((query) => {
      const target =
        document.querySelector('iframe')?.contentDocument?.querySelector(query) ?? null;
      if (!target) return null;
      const style = getComputedStyle(target);
      return {
        decoration: style.textDecorationLine,
        underline: style.backgroundSize,
        arrow: getComputedStyle(target, '::after').content,
      };
    }, selector);

  const idle = await read('a[href="/posts/hello"]');
  expect(idle?.decoration).toBe('none');
  expect(idle?.underline).toBe('0% 1.5px');
  expect(idle?.arrow).toBe('""');

  await link.hover();
  await expect
    .poll(async () => (await read('a[href="/posts/hello"]'))?.underline)
    .toBe('100% 1.5px');

  expect((await read('a[href="#section-2"]'))?.arrow).toBe('none');
});

const opened = async (page: Parameters<typeof callsOf>[0]): Promise<string[]> =>
  (await callsOf(page))
    .filter((call) => call.cmd === 'plugin:opener|open_url')
    .map((call) => String(call.args['url']));

test('clicking a body link opens it outside the frame', async ({ page }) => {
  await openApp(page, withLinks);
  await page.getByRole('button', { name: /First post/ }).click();

  const frame = page.frameLocator('iframe');
  await frame.getByRole('link', { name: 'Hello' }).click();

  await expect.poll(() => opened(page)).toEqual(['https://a.example.com/posts/hello']);
  // The frame still holds the article: the click handed the address out instead of
  // navigating the document that the sandbox cannot leave.
  await expect(frame.getByRole('heading', { name: 'First post' })).toBeVisible();

  // An in-page jump belongs to the article, so it never reaches the opener.
  await frame.getByRole('link', { name: 'in-page jump' }).click();
  await nextFrame(page);
  expect(await opened(page)).toEqual(['https://a.example.com/posts/hello']);
});

test('a mailto link in an article is handed to the opener too', async ({ page }) => {
  await openApp(page, withMail);
  await page.getByRole('button', { name: /First post/ }).click();

  await page.frameLocator('iframe').getByRole('link', { name: 'hi@example.com' }).click();
  await expect.poll(() => opened(page)).toEqual(['mailto:hi@example.com']);
});
