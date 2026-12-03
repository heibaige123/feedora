import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { push, read, rel, walk, type Violation } from './scan.ts';

const ALLOWED_DEPS: Record<string, readonly string[]> = {
  shared: [],
  db: ['shared'],
  feed: ['shared'],
  article: ['shared'],
  summary: [],
  core: ['shared', 'db', 'feed', 'article', 'summary'],
  api: ['shared', 'db', 'feed', 'article', 'summary', 'core'],
  'src-tauri': ['shared', 'db', 'feed', 'article', 'summary', 'core', 'api'],
};

const SQL: readonly RegExp[] = [
  /\bselect\b.*\bfrom\b/i,
  /\binsert\s+into\b/i,
  /\bdelete\s+from\b/i,
  /\bupdate\s+\w+\s+set\b/i,
  /\bcreate\s+(table|index|trigger|view)\b/i,
  /\balter\s+table\b/i,
  /\bpragma\s+\w+/i,
];

interface Manifest {
  tables: Map<string, string[]>;
}

function parseManifest(text: string): Manifest {
  const tables = new Map<string, string[]>();
  let table = '';
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*$/, '').trim();
    const header = /^\[([^\]]+)\]$/.exec(line);
    if (header?.[1]) {
      table = header[1];
      tables.set(table, []);
      continue;
    }
    if (table && line) tables.get(table)?.push(line);
  }
  return { tables };
}

function deps(manifest: Manifest, table: string): Set<string> {
  const names = new Set<string>();
  for (const line of manifest.tables.get(table) ?? []) {
    const name = /^([A-Za-z0-9_-]+)/.exec(line)?.[1];
    if (name) names.add(name);
  }
  return names;
}

function checkManifest(crate: string, path: string, out: Violation[]): void {
  const manifest = parseManifest(read(path));
  const normal = deps(manifest, 'dependencies');
  const allowed = ALLOWED_DEPS[crate] ?? [];

  for (const [table, lines] of manifest.tables) {
    if (
      !table.startsWith('dependencies') &&
      !table.startsWith('dev-dependencies') &&
      !table.startsWith('build-dependencies')
    )
      continue;
    if (lines.some((line) => /\bversion\s*=/.test(line))) {
      push(
        out,
        'rust/workspace-versions',
        path,
        `dependency versions belong in the root Cargo.toml (${table})`,
      );
    }
  }

  for (const dep of normal) {
    if (!dep.startsWith('feedora-')) continue;
    const target = dep.slice('feedora-'.length);
    if (!allowed.includes(target)) {
      push(out, 'rust/dependency-direction', path, `${crate} must not depend on ${dep}`);
    }
  }
  if (crate !== 'src-tauri') {
    for (const table of ['dependencies', 'dev-dependencies', 'build-dependencies']) {
      if (deps(manifest, table).has('tauri')) {
        push(out, 'rust/no-tauri', path, `crates must not depend on tauri (${table})`);
      }
    }
  }
  if (crate !== 'db' && normal.has('rusqlite')) {
    push(
      out,
      'rust/sql-only-in-db',
      path,
      'rusqlite belongs to crates/db (dev-dependencies are fine)',
    );
  }
  if (!(manifest.tables.get('lints') ?? []).some((line) => /^workspace\s*=\s*true$/.test(line))) {
    push(out, 'rust/workspace-lints', path, 'every crate needs [lints] workspace = true');
  }
}

function checkRustSource(
  path: string,
  text: string,
  options: { inDb: boolean; inShell: boolean },
  out: Violation[],
): void {
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    if (/^\s*(import|export|use|pub use)\b/.test(line)) return;
    if (!options.inDb && SQL.some((pattern) => pattern.test(line))) {
      push(out, 'rust/sql-only-in-db', path, 'SQL lives only in crates/db', index + 1);
    }
    if (!options.inShell && /\btauri::|use tauri\b/.test(line)) {
      push(out, 'rust/no-tauri', path, 'crates must not use tauri', index + 1);
    }
  });
  if (!options.inDb && /(?:use rusqlite|rusqlite::)/.test(text)) {
    push(out, 'rust/sql-only-in-db', path, 'rusqlite may only be used by crates/db');
  }
}

interface StructInfo {
  deny: boolean;
}

function collectStructs(): Map<string, StructInfo> {
  const structs = new Map<string, StructInfo>();
  const files = [
    ...walk('crates', (name) => name.endsWith('.rs')),
    ...walk('src-tauri/src', (name) => name.endsWith('.rs')),
  ];
  for (const file of files) {
    for (const match of read(file).matchAll(/((?:#\[[^\]]*\]\s*)*)pub struct (\w+)/g)) {
      const [, attrs = '', name] = match;
      if (!name) continue;
      structs.set(name, { deny: /deny_unknown_fields/.test(attrs) });
    }
  }
  return structs;
}

function checkIpcArgs(out: Violation[]): void {
  const structs = collectStructs();
  const command =
    /#\[tauri::command\](?:\s*#\[[^\]]*\])*\s*(?:pub\s+)?(?:async\s+)?fn\s+\w+\s*\(([\s\S]*?)\)/g;
  for (const file of walk('src-tauri/src/commands', (name) => name.endsWith('.rs'))) {
    const text = read(file);
    for (const match of text.matchAll(command)) {
      const [, params = ''] = match;
      for (const param of params.matchAll(/:\s*(?:Option<)?([A-Z]\w+)/g)) {
        const type = param[1];
        const info = type ? structs.get(type) : undefined;
        if (info && !info.deny) {
          push(
            out,
            'ipc/deny-unknown-fields',
            rel(file),
            `${type} is an IPC argument without #[serde(deny_unknown_fields)]`,
          );
        }
      }
    }
  }
}

export function checkBackend(out: Violation[]): void {
  checkIpcArgs(out);
  for (const crate of readdirSync('crates', { withFileTypes: true })) {
    if (!crate.isDirectory()) continue;
    const manifest = join('crates', crate.name, 'Cargo.toml');
    checkManifest(crate.name, manifest, out);
    const inDb = crate.name === 'db';
    for (const file of walk(join('crates', crate.name), (name) => name.endsWith('.rs'))) {
      checkRustSource(rel(file), read(file), { inDb, inShell: false }, out);
    }
  }
  checkManifest('src-tauri', 'src-tauri/Cargo.toml', out);
  for (const file of walk('src-tauri/src', (name) => name.endsWith('.rs'))) {
    checkRustSource(rel(file), read(file), { inDb: false, inShell: true }, out);
  }
  for (const file of walk('src', (name) => /\.(ts|tsx)$/.test(name))) {
    const text = read(file);
    text.split('\n').forEach((line, index) => {
      if (SQL.some((pattern) => pattern.test(line))) {
        if (/^\s*(import|export)\b/.test(line)) return;
        push(out, 'rust/sql-only-in-db', rel(file), 'the frontend never assembles SQL', index + 1);
      }
    });
  }
}
