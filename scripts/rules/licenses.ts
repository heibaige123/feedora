import { field, push, read, readJson, stringMap, walk, type Violation } from './scan.ts';

// Settings → Licenses is a hand-maintained notice, so it drifts the moment a dependency changes.
// `ids` in those files is the machine-readable half: this rule proves the notice still covers every
// direct dependency, and that it claims nothing the manifests no longer declare.
const NOTICE = 'src/modules/settings/model/licenses';

// SQLite is compiled into `rusqlite`'s bundled build: it ships inside the binary without appearing
// in any manifest, so it can only be listed by hand.
const NOT_FROM_A_MANIFEST = new Set(['sqlite']);

const INTERNAL_CRATE = 'feedora-';

interface NoticeEntry {
  name: string;
  ids: string[];
  file: string;
}

function noticeEntries(): NoticeEntry[] {
  const entries: NoticeEntry[] = [];
  for (const file of walk(NOTICE, (path) => path.endsWith('.ts'))) {
    for (const block of read(file).matchAll(/\{[^{}]*\}/g)) {
      const text = block[0];
      const name = /name:\s*'([^']+)'/.exec(text)?.[1];
      if (!name) continue;
      const ids: string[] = [];
      for (const match of (/ids:\s*\[([^\]]*)\]/.exec(text)?.[1] ?? '').matchAll(/'([^']+)'/g)) {
        const id = match[1];
        if (id) ids.push(id);
      }
      entries.push({ name, ids, file });
    }
  }
  return entries;
}

/// Sections keyed by their header name; inline tables are skipped by brace depth so a multi-line
/// `plugin = { … }` cannot leak `version` or `features` as dependency names.
function cargoSections(text: string): Map<string, Set<string>> {
  const sections = new Map<string, Set<string>>();
  let current = '';
  let depth = 0;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim();
    if (depth === 0) {
      const header = /^\[([^\]]+)\]$/.exec(line);
      if (header) {
        current = header.at(1) ?? '';
        if (!sections.has(current)) sections.set(current, new Set());
        continue;
      }
      const key = /^([A-Za-z0-9_-]+)\s*(?:\.|=)/.exec(line)?.[1];
      if (key) sections.get(current)?.add(key);
    }
    for (const char of line) {
      if (char === '{') depth += 1;
      else if (char === '}') depth = Math.max(0, depth - 1);
    }
  }
  return sections;
}

function manifestFiles(): string[] {
  const crates = walk('crates', (path) => path.endsWith('Cargo.toml'));
  return [...crates, 'src-tauri/Cargo.toml'];
}

function isShipped(section: string): boolean {
  return section === 'dependencies' || section.endsWith('.dependencies');
}

function collectCargo(): { shipped: Set<string>; declared: Set<string> } {
  const shipped = new Set<string>();
  const declared = new Set<string>();
  for (const file of manifestFiles()) {
    for (const [section, keys] of cargoSections(read(file))) {
      const subTable = /^dependencies\.(.+)$/.exec(section)?.[1];
      if (subTable) {
        shipped.add(subTable);
        declared.add(subTable);
      }
      for (const key of keys) {
        declared.add(key);
        if (isShipped(section)) shipped.add(key);
      }
    }
  }
  for (const name of shipped) if (name.startsWith(INTERNAL_CRATE)) shipped.delete(name);
  return { shipped, declared };
}

function checkCoverage(out: Violation[], covered: Set<string>, shipped: Set<string>): void {
  for (const name of shipped) {
    if (!covered.has(name)) {
      push(
        out,
        'licenses/coverage',
        NOTICE,
        `${name} is a direct dependency but no notice entry lists it in its ids`,
      );
    }
  }
}

function checkStaleIds(
  out: Violation[],
  entries: readonly NoticeEntry[],
  declared: Set<string>,
): void {
  const owners = new Map<string, NoticeEntry[]>();
  for (const entry of entries) {
    for (const id of entry.ids) {
      if (!declared.has(id) && !NOT_FROM_A_MANIFEST.has(id)) {
        push(
          out,
          'licenses/stale-id',
          entry.file,
          `"${entry.name}" claims ${id}, which no manifest declares any more`,
        );
      }
      owners.set(id, [...(owners.get(id) ?? []), entry]);
    }
  }
  for (const [id, holders] of owners) {
    if (holders.length < 2) continue;
    const names = holders.map((holder) => holder.name).join(' and ');
    push(out, 'licenses/duplicate-id', holders[0]?.file ?? NOTICE, `${id} is claimed by ${names}`);
  }
}

export function checkLicenses(out: Violation[]): void {
  const entries = noticeEntries();
  const covered = new Set(entries.flatMap((entry) => entry.ids));

  const pkg = readJson('package.json');
  const npm = stringMap(field(pkg, 'dependencies')).map(([name]) => name);
  const { shipped: cargoShipped, declared: cargoDeclared } = collectCargo();

  // A dev-only manifest still declares an id as live: icon sets and the shadcn CLI ship their
  // output, not themselves.
  const declared = new Set([...npm, ...cargoDeclared]);
  for (const [name] of stringMap(field(pkg, 'devDependencies'))) declared.add(name);

  checkCoverage(out, covered, new Set([...npm, ...cargoShipped]));
  checkStaleIds(out, entries, declared);
}
