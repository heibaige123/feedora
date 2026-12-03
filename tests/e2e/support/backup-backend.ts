import type { BackupEntry } from '@/shared/api/bindings';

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
      problem: null,
    },
    {
      name: 'feedora-20261101-090000000.db',
      path: '/tmp/feedora-e2e/backups/feedora-20261101-090000000.db',
      bytes: 1024 * 1024,
      schemaVersion: 9,
      feeds: 0,
      articles: 0,
      problem: 'Made by a newer Feedora (schema v9, this build reads v2)',
    },
  ];

  handlers['backup_list'] = () => backups;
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
