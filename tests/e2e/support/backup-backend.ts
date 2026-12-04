// Relative on purpose: `scripts/screenshots.ts` also injects this backend, and the
// Node tsconfig has no `@/*` path mapping.
import type { BackupEntry } from '../../../src/shared/api/bindings';

// Everything this function touches must be defined inside it: Playwright injects its
// source into the page, so a module-scope closure would not survive the trip.
export function installBackupBackend(): void {
  const handlers = window.__E2E__?.handlers;
  if (!handlers) return;

  /// Two snapshots on top of the base fixture's two feeds and three articles, so the
  /// settings row, the confirmation and the "newer build" refusal each have a row.
  const backups: BackupEntry[] = [
    {
      name: 'feedora-20261201-090000000.db',
      path: '/tmp/feedora-e2e/backups/feedora-20261201-090000000.db',
      bytes: 2 * 1024 * 1024,
      schemaVersion: 2,
      feeds: 2,
      articles: 3,
      createdAt: '2026-12-01T09:00:00.000Z',
      problem: null,
    },
    {
      name: 'feedora-20261101-090000000.db',
      path: '/tmp/feedora-e2e/backups/feedora-20261101-090000000.db',
      bytes: 1024 * 1024,
      schemaVersion: 9,
      feeds: 0,
      articles: 0,
      createdAt: '2026-11-01T09:00:00.000Z',
      problem: 'newer',
    },
  ];

  handlers['backup_list'] = () => backups;
  handlers['backup_delete'] = (args) => {
    if (Object.keys(args).length !== 1 || typeof args['path'] !== 'string') {
      throw `unknown args ${Object.keys(args).join(', ')}`;
    }
    // The real command removes the file, so the next list must not still carry the
    // row — the row's absence is the whole feedback for a delete.
    const index = backups.findIndex((entry) => entry.path === args['path']);
    if (index >= 0) backups.splice(index, 1);
    return null;
  };
  handlers['backup_restore'] = (args) => {
    // Same guard as the core backend: a renamed argument must fail loudly, not
    // reach Rust as an unknown field.
    if (Object.keys(args).length !== 1 || typeof args['path'] !== 'string') {
      throw `unknown args ${Object.keys(args).join(', ')}`;
    }
    return {
      name: args['path'].split('/').pop() ?? '',
      feeds: 2,
      articles: 3,
      schemaVersion: 2,
      safetyCopy: '/tmp/feedora-e2e/backups/feedora-pre-restore-20261202-090000000.db',
    };
  };
}
