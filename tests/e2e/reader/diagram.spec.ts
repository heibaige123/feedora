import { expect, test } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const FENCE = 'flowchart LR\n  A["One"] --> B["Two"]';

async function openDiagram(
  page: import('@playwright/test').Page,
  context: import('@playwright/test').BrowserContext,
): Promise<void> {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const fixtures = structuredClone(baseFixtures);
  const detail = fixtures.details.a1;
  if (!detail) throw new Error('fixture is missing details for a1');

  fixtures.details.a1 = {
    ...detail,
    contentHtml: `<p>Two planes:</p><pre><code class="language-mermaid">${FENCE}</code></pre>`,
  };

  await openApp(page, fixtures);
  await page.getByRole('button', { name: /First post/ }).click();
}

test(
  'a mermaid fence is drawn as a diagram and still copies its source',
  { tag: '@smoke' },
  async ({ page, context }) => {
    await openDiagram(page, context);

    await expect
      .poll(() =>
        page.evaluate(() => {
          const doc = document.querySelector('iframe')?.contentDocument;
          const chart = doc?.querySelector<HTMLImageElement>('.code-diagram img');
          if (!chart || !chart.complete || chart.naturalWidth === 0) return null;
          return {
            drawn: chart.naturalWidth > 0,
            keepsCodeBlock: doc?.querySelector('.body pre') !== null,
            fetchesFonts: chart.outerHTML.includes('fonts.googleapis.com'),
          };
        }),
      )
      .toEqual({ drawn: true, keepsCodeBlock: false, fetchesFonts: false });

    await page.frameLocator('iframe').getByRole('button', { name: 'Copy code' }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain('flowchart LR');
  },
);

test('a diagram opens in the image zoom so a wide graph stays readable', async ({
  page,
  context,
}) => {
  await openDiagram(page, context);
  const chart = page.frameLocator('iframe').locator('.code-diagram img');
  await expect(chart).toBeVisible();

  await chart.click();

  const dialog = page.getByRole('dialog', { name: 'Image preview' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('img')).toHaveAttribute('alt', 'Diagram');

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
