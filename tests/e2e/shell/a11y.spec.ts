import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { baseFixtures } from '../support/fixtures';
import { openApp } from '../support/harness';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

interface Violation {
  id: string;
  impact: string | null;
  help: string;
  nodes: string[];
}

interface Scan {
  violations: Violation[];
  checkedNodes: number;
}

async function scan(page: Page): Promise<Scan> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).exclude('iframe').analyze();

  return {
    violations: results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact ?? null,
      help: violation.help,
      nodes: violation.nodes.map((node) => node.target.join(' ')),
    })),
    checkedNodes: results.passes.reduce((count, pass) => count + pass.nodes.length, 0),
  };
}

function format(violations: Violation[]): string {
  return violations
    .map((violation) => `${violation.id} (${violation.impact}): ${violation.help}`)
    .join('\n');
}

function expectClean({ violations, checkedNodes }: Scan): void {
  expect(
    checkedNodes,
    'too few nodes checked by axe; verify the exclude list or that the page rendered',
  ).toBeGreaterThan(50);
  expect(format(violations), 'axe reported violations').toBe('');
  expect(violations.flatMap((violation) => violation.nodes)).toEqual([]);
}

test('default three-pane layout has no WCAG A/AA violations', async ({ page }) => {
  await openApp(page, baseFixtures);
  expectClean(await scan(page));
});

test('settings dialog has no WCAG A/AA violations', async ({ page }) => {
  await openApp(page, baseFixtures);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  expectClean(await scan(page));
});

test('dark mode has no WCAG A/AA violations', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('feedora.preferences.v1', JSON.stringify({ theme: 'dark' }));
  });
  await openApp(page, baseFixtures);
  await expect(page.locator('html')).toHaveClass(/dark/);

  expectClean(await scan(page));
});
