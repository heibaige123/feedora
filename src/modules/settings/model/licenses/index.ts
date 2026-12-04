import { APP_ENTRIES } from './app';
import { DATA_ENTRIES } from './data';
import { FETCH_ENTRIES } from './fetch';
import { INTERFACE_ENTRIES } from './interface';
import { SHELL_ENTRIES } from './shell';

export type LicenseGroupId = 'app' | 'shell' | 'interface' | 'fetch' | 'data';

export interface LicenseEntry {
  readonly name: string;
  readonly license: string;
  readonly url: string;
  /**
   * The `package.json` key or Cargo dependency name this entry stands for. `pnpm lint:rules`
   * matches these against the manifests, so adding or dropping a dependency without touching this
   * notice fails the check — `name` is only what the panel prints.
   */
  readonly ids: readonly string[];
}

export interface LicenseGroup {
  readonly id: LicenseGroupId;
  readonly entries: readonly LicenseEntry[];
}

// Direct dependencies only; their own transitive dependencies keep their own licenses. Versions are
// not listed on purpose — they change every upgrade, while this notice must stay stable.
export const LICENSES: readonly LicenseGroup[] = [
  { id: 'app', entries: APP_ENTRIES },
  { id: 'shell', entries: SHELL_ENTRIES },
  { id: 'interface', entries: INTERFACE_ENTRIES },
  { id: 'fetch', entries: FETCH_ENTRIES },
  { id: 'data', entries: DATA_ENTRIES },
];
