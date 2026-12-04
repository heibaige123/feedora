/* eslint-disable unicorn/consistent-function-scoping -- functions injected into the page must be self-contained */

type Params = Record<string, unknown>;

/**
 * Extends the fake backend with the storage commands. They live apart from the core
 * table because the usage payload has a shape of its own — pages, icons and snapshots
 * — and a suite that asserts the breakdown should not have to read the article list to
 * find it.
 */
export function installStorageBackend(): void {
  const handlers = window.__E2E__?.handlers;
  const state = window.__E2E__?.state;
  if (!handlers || !state) return;

  const num = (value: unknown): number | null => (typeof value === 'number' ? value : null);
  const only = (value: Params, allowed: string[]): Params => {
    const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
    if (unknown.length > 0) throw `unknown args ${unknown.join(', ')}`;
    return value;
  };

  const MEGABYTE = 1024 * 1024;
  let limit: number | null = 200 * MEGABYTE;
  // 12 MB of pages plus 1 MB of icons is what the cap sees; the snapshots sit outside
  // it, which is what the panel's breakdown has to say.
  const usage = () => ({
    usedBytes: 13 * MEGABYTE,
    libraryBytes: 12 * MEGABYTE,
    iconsBytes: MEGABYTE,
    backupsBytes: 4 * MEGABYTE,
    backupCount: 2,
    limitBytes: limit,
    articleCount: state.articles.length,
  });

  handlers['storage_usage'] = () => usage();
  handlers['storage_set_limit'] = (args) => {
    limit = num(only(args, ['limitBytes'])['limitBytes']);
    return usage();
  };
  handlers['storage_purge'] = () => ({ removed: state.articles.length, usage: usage() });
}
