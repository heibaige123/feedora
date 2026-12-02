/// <reference types="mocha" />

import { browser, $, $$ } from '@wdio/globals';

interface AppInfo {
  schemaVersion: number;
  dbPath: string;
}

interface ImportSummary {
  imported: number;
  skipped: number;
  groupsCreated: number;
}

type InvokeResult = { ok: true; value: unknown } | { ok: false; error: string };

const VISIBLE = { timeout: 15_000 } as const;

function assertEqual(actual: unknown, expected: unknown, hint: string): void {
  const [a, e] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== e) throw new Error(`${hint}\n  expected: ${e}\n  actual: ${a}`);
}

function assertTrue(value: boolean, hint: string): void {
  if (!value) throw new Error(hint);
}

const inSidebar = (predicate: string) => `//aside//${predicate}`;
const feedRow = (title: string) => inSidebar(`button[contains(normalize-space(.), '${title}')]`);
const sidebarButton = (label: string) => inSidebar(`*[@aria-label="${label}"]`);
const dialogButton = (label: string) =>
  `//div[@role="dialog"]//button[normalize-space(.)="${label}"]`;

async function waitForText(selector: string, pattern: RegExp): Promise<string> {
  let text = '';
  await browser.waitUntil(
    async () => {
      const element = await $(selector);
      if (!(await element.isExisting())) return false;
      text = await element.getText();
      return pattern.test(text);
    },
    { timeout: 15_000, timeoutMsg: `${selector} text did not match ${pattern}` },
  );
  return text;
}

async function invoke<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  const result = await browser.execute(
    async (cmd: string, payload: Record<string, unknown>): Promise<InvokeResult> => {
      const internals = window.__TAURI_INTERNALS__;
      if (!internals)
        return {
          ok: false,
          error: '__TAURI_INTERNALS__ is missing; this is probably not a Tauri build',
        };
      try {
        return { ok: true, value: await internals.invoke(cmd, payload) };
      } catch (error) {
        return { ok: false, error: String(error) };
      }
    },
    command,
    args,
  );
  if (!result.ok) throw new Error(result.error);
  // WebDriver returns `any`; this wrapper is the single place where an assertion is unavoidable.
  // eslint-disable-next-line typescript/no-unsafe-type-assertion
  return result.value as T;
}

async function feedTitles(): Promise<string[]> {
  const feeds = await invoke<{ title: string }[]>('feeds_list');
  return feeds.map((feed) => feed.title).toSorted();
}

const OPML = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head><title>Feedora E2E</title></head>
  <body>
    <outline text="Tech">
      <outline type="rss" text="E2E Source One" xmlUrl="https://e2e-one.example.com/feed.xml"/>
      <outline type="rss" text="E2E Source Two" xmlUrl="https://e2e-two.example.com/feed.xml"/>
    </outline>
    <outline type="rss" text="E2E Source Three" xmlUrl="https://e2e-three.example.com/feed.xml"/>
  </body>
</opml>`;

describe('Feedora real app', () => {
  before(async () => {
    await (await $('aside')).waitForDisplayed(VISIBLE);
    await browser.execute(() => {
      localStorage.setItem('feedora.preferences.v1', JSON.stringify({ locale: 'en' }));
    });
    await browser.refresh();
  });

  it('renders three panes and reports the schema version from the real database', async () => {
    await (await $('aside')).waitForDisplayed(VISIBLE);

    const info = await invoke<AppInfo>('app_info');
    assertTrue(info.schemaVersion >= 3, `schema version should be >= 3, got ${info.schemaVersion}`);
    assertTrue(
      info.dbPath.includes('app.feedora.e2e'),
      `data directory is not isolated: ${info.dbPath}`,
    );
  });

  it('an empty database shows an empty state instead of a blank page', async () => {
    await waitForText('body', /No feeds yet/);
  });

  it('OPML import writes to SQLite and refreshes the sidebar', async () => {
    const summary = await invoke<ImportSummary>('opml_import', { xml: OPML });
    assertEqual(summary.imported, 3, 'should import 3 feeds');
    assertEqual(summary.skipped, 0, 'should skip none');
    assertEqual(summary.groupsCreated, 1, 'should create 1 group');

    await browser.refresh();

    await (await $(feedRow('Tech'))).waitForDisplayed(VISIBLE);
    await (await $(feedRow('E2E Source One'))).waitForDisplayed(VISIBLE);
    await (await $(feedRow('E2E Source Three'))).waitForDisplayed(VISIBLE);

    assertEqual(
      await feedTitles(),
      ['E2E Source One', 'E2E Source Three', 'E2E Source Two'],
      'the database should contain three feeds',
    );
  });

  it('re-importing does not duplicate feeds', async () => {
    const summary = await invoke<ImportSummary>('opml_import', { xml: OPML });
    assertEqual(summary.imported, 0, 're-import should add nothing');
    assertEqual(summary.skipped, 3, 'all three should be skipped');
    assertEqual((await feedTitles()).length, 3, 'feed count should not change');
  });

  it('removing a feed through the UI updates database and sidebar', async () => {
    await (await $(feedRow('E2E Source Three'))).moveTo();
    await (await $(sidebarButton('Remove E2E Source Three'))).click();

    await waitForText('[role="alertdialog"]', /cannot be undone/);
    await (await $(`//div[@role="alertdialog"]//button[normalize-space(.)="Delete"]`)).click();

    const gone = await browser.waitUntil(
      async () => (await $$(feedRow('E2E Source Three'))).length === 0,
      {
        timeout: 15_000,
        timeoutMsg: 'the sidebar still shows E2E Source Three after removal',
      },
    );
    assertTrue(gone, 'the sidebar still shows E2E Source Three after removal');
    assertEqual(
      await feedTitles(),
      ['E2E Source One', 'E2E Source Two'],
      'the database should keep two feeds',
    );
  });

  it('settings > Data shows the real db path and OPML export reports the written file', async () => {
    const info = await invoke<AppInfo>('app_info');
    await (await $(sidebarButton('Settings'))).click();
    await (await $(dialogButton('Data'))).click();

    await waitForText('[role="dialog"]', new RegExp(info.dbPath));

    await (await $(dialogButton('Export OPML'))).click();
    const backupDir = info.dbPath.replace(/feedora\.db$/, 'backups/');
    await waitForText('[role="dialog"]', new RegExp(`OPML exported: ${backupDir}`));
  });
});
