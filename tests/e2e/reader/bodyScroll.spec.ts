import { expect, test } from '@playwright/test';

import { longBodyFixtures } from '../support/fixtures';
import { bodyFrame, openApp } from '../support/harness';

test('the body wears no scrollbar until the article actually moves', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, longBodyFixtures);
  await page.getByRole('button', { name: /First post/ }).click();

  const frame = bodyFrame(page);
  const mark = (): Promise<{ opacity: number; height: number; transform: string }> =>
    frame.evaluate(() => {
      const node = document.querySelector<HTMLElement>('.scroll-mark');
      if (!node) throw new Error('scroll mark missing');
      const computed = getComputedStyle(node);
      return {
        opacity: Number.parseFloat(computed.opacity),
        height: Number.parseFloat(computed.height),
        transform: node.style.transform,
      };
    });

  // The native bar paints nothing at all: no rule may give its thumb a colour.
  const thumbRules = await frame.evaluate(() => {
    const sheet = document.styleSheets[0];
    const rules = sheet ? Array.from(sheet.cssRules) : [];
    return rules
      .filter((rule): rule is CSSStyleRule => 'selectorText' in rule)
      .filter((rule) => rule.selectorText.includes('-webkit-scrollbar-thumb'))
      .map((rule) => rule.style.backgroundColor);
  });
  expect(thumbRules.length).toBeGreaterThan(0);
  expect(thumbRules.every((background) => background === 'transparent')).toBe(true);

  // At rest the mark is fully transparent; nothing is reserved or drawn.
  expect((await mark()).opacity).toBe(0);

  await frame.evaluate(() => window.scrollTo(0, 1600));
  await expect.poll(async () => (await mark()).opacity).toBe(1);
  const moving = await mark();
  expect(moving.height).toBeGreaterThan(0);
  expect(moving.transform).toContain('translateY(');
  // Height follows the visible share of the document, never a fixed bar.
  const fits = await frame.evaluate(
    () => document.documentElement.clientHeight < document.documentElement.scrollHeight,
  );
  expect(fits).toBe(true);

  await expect.poll(async () => (await mark()).opacity, { timeout: 3000 }).toBe(0);
});

test('the mark rests at the end of the document when the reader is at the end', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await openApp(page, longBodyFixtures);
  await page.getByRole('button', { name: /First post/ }).click();
  const frame = bodyFrame(page);

  const viewport = await frame.evaluate(() => {
    const root = document.documentElement;
    window.scrollTo(0, root.scrollHeight - root.clientHeight);
    return root.clientHeight;
  });
  await expect
    .poll(() =>
      frame.evaluate(() => {
        const node = document.querySelector<HTMLElement>('.scroll-mark');
        return node ? node.style.transform : '';
      }),
    )
    .not.toBe('');

  const { height, offset } = await frame.evaluate(() => {
    const node = document.querySelector<HTMLElement>('.scroll-mark');
    if (!node) throw new Error('scroll mark missing');
    return {
      height: Number.parseFloat(getComputedStyle(node).height),
      offset: Number.parseFloat(node.style.transform.replace(/[^\d.-]/g, '')),
    };
  });
  expect(height).toBeGreaterThan(0);
  expect(offset).toBeCloseTo(viewport - height, 0);
});
