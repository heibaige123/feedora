import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import {
  lineAt,
  moduleOf,
  push,
  read,
  readImports,
  readJson,
  rel,
  resolveSpecifier,
  stringKeys,
  stringMap,
  field,
  walk,
  type Violation,
} from './scan.ts';

const TS = (file: string): boolean => /\.(ts|tsx)$/.test(file);
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
const PUBLIC_ENTRIES = (name: string): string[] => [
  `src/modules/${name}`,
  `src/modules/${name}/index.ts`,
  `src/modules/${name}/index.tsx`,
];

let iconSets: Set<string> | null = null;
const iconCache = new Map<string, Set<string>>();

function iconNames(set: string): Set<string> | null {
  const cached = iconCache.get(set);
  if (cached) return cached;
  const file = join(process.cwd(), `node_modules/@iconify-json/${set}/icons.json`);
  if (!existsSync(file)) return null;
  const data = readJson(file);
  const names = new Set([
    ...stringKeys(field(data, 'icons')),
    ...stringKeys(field(data, 'aliases')),
  ]);
  iconCache.set(set, names);
  return names;
}

function installedIconSets(): Set<string> {
  if (iconSets) return iconSets;
  const pkg = readJson('package.json');
  iconSets = new Set(
    stringMap(field(pkg, 'devDependencies')).map(([name]) => name.replace('@iconify-json/', '')),
  );
  return iconSets;
}

function checkImports(file: string, text: string, out: Violation[]): void {
  for (const { specifier, line } of readImports(text)) {
    if (specifier === 'lucide-react' && !file.startsWith('src/shared/ui/')) {
      push(
        out,
        'icons/business-layer',
        file,
        'lucide-react is only allowed in src/shared/ui',
        line,
      );
    }
    if (specifier === 'zustand' && !file.startsWith('src/shared/stores/')) {
      push(
        out,
        'stores/single-instance',
        file,
        'zustand may only be imported by src/shared/stores',
        line,
      );
    }
    if (
      (specifier === '@tauri-apps/api' || specifier.startsWith('@tauri-apps/api/')) &&
      !file.startsWith('src/shared/api/')
    ) {
      push(
        out,
        'ipc/single-surface',
        file,
        'Tauri IPC may only be imported by src/shared/api',
        line,
      );
    }

    const target = resolveSpecifier(file, specifier);
    if (!target) continue;

    if (file.startsWith('src/shared/') && /^src\/(modules|app)\//.test(target)) {
      push(out, 'layers/shared-leaf', file, `shared must not import ${target}`, line);
    }
    if (file.startsWith('src/modules/') && target.startsWith('src/app/')) {
      push(out, 'layers/modules-leaf', file, `modules must not import ${target}`, line);
    }

    const source = moduleOf(file);
    const targetModule = moduleOf(target);
    if (targetModule && source !== targetModule) {
      if (!PUBLIC_ENTRIES(targetModule).includes(target)) {
        push(
          out,
          'module/public-entry',
          file,
          `import ${targetModule} through @/modules/${targetModule}, not its internals`,
          line,
        );
      }
    }
  }
}

function checkRuntime(file: string, text: string, out: Violation[]): void {
  const bare = (pattern: RegExp): number => {
    const match = pattern.exec(text);
    return match ? lineAt(text, match.index) : 0;
  };

  if (text.includes('allow-scripts') && !file.endsWith('/ReaderBody.tsx')) {
    push(
      out,
      'sandbox/scripts-owner',
      file,
      'only the article body iframe may allow scripts',
      bare(/allow-scripts/),
    );
  }
  if (file.endsWith('/readerDocument.ts') && !text.includes("script-src 'none'")) {
    push(
      out,
      'sandbox/script-src',
      file,
      "the body document must pin script-src 'none': allow-scripts is only there for parent listeners",
    );
  }
  // The one audited wrapper is the only place the HTTP plugin is reachable, and the
  // only place a bare `fetch(` is allowed: both rules keep the renderer's network
  // surface a single file, which is what the capability scope can be reasoned against.
  const httpWrapper = file.endsWith('src/shared/api/http.ts');
  if (text.includes('@tauri-apps/plugin-http') && !httpWrapper) {
    push(
      out,
      'renderer/http-import',
      file,
      'the HTTP plugin is reached only through src/shared/api/http.ts',
      bare(/@tauri-apps\/plugin-http/),
    );
  }
  if (!httpWrapper && /(?<![\w$.])fetch\s*\(/.test(text)) {
    push(
      out,
      'renderer/no-fetch',
      file,
      'the UI never fetches directly; go through src/shared/api',
    );
  }

  const at = text.indexOf('<iframe');
  if (at >= 0) {
    const tag = text.slice(at, text.indexOf('>', at) + 1);
    if (!/\bsandbox\b/.test(tag)) {
      push(out, 'iframe/sandbox', file, 'every iframe needs a sandbox attribute', lineAt(text, at));
    }
  }
}

const ICON_SETS = new Set(['mingcute', 'tabler', 'lucide']);

function checkIcons(file: string, text: string, out: Violation[]): void {
  const pattern = /import\s+(\w+)\s+from\s+['"]~icons\/([^'"]+)['"]/g;
  for (const match of text.matchAll(pattern)) {
    const [, local, icon] = match;
    if (!local || !icon) continue;
    const line = lineAt(text, match.index);

    const [set, ...rest] = icon.split('/');
    const name = rest.join('/').replace(/[?#].*$/, '');
    if (!set || !ICON_SETS.has(set)) {
      push(
        out,
        'icons/collection',
        file,
        `unknown icon set "${icon}" (mingcute/tabler/lucide)`,
        line,
      );
      continue;
    }
    if (!installedIconSets().has(set)) {
      push(
        out,
        'icons/dev-dependency',
        file,
        `~icons/${set} needs "@iconify-json/${set}" pinned in devDependencies`,
        line,
      );
    }
    const names = iconNames(set);
    if (names && !names.has(name)) {
      push(out, 'icons/unknown', file, `${set} has no icon named "${name}"`, line);
    }
    if (new RegExp(`<${local}\\b[^>]*\\bsize\\s*=`).test(text)) {
      push(
        out,
        'icons/className-size',
        file,
        `${local} must use className="size-[Npx]", not size=`,
        line,
      );
    }
  }
}

function checkTestPlacement(out: Violation[]): void {
  for (const file of walk('src', TS)) {
    const path = rel(file);
    if (/\.(test|spec)\.(ts|tsx)$/.test(path)) {
      push(out, 'tests/location', path, 'tests live under tests/, never beside src');
    }
  }
  for (const file of walk('tests', TS)) {
    const path = rel(file);
    if (/\.test\.(ts|tsx)$/.test(path) && !path.startsWith('tests/src/')) {
      push(out, 'tests/location', path, 'vitest files live under tests/src/');
    }
    if (/\.spec\.(ts|tsx)$/.test(path) && !path.startsWith('tests/e2e/')) {
      push(out, 'tests/location', path, 'playwright specs live under tests/e2e/');
    }
  }
}

export function checkFrontend(out: Violation[]): void {
  for (const entry of readdirSync('src')) {
    if (!['app', 'modules', 'shared', 'styles.css'].includes(entry)) {
      push(
        out,
        'layout/src-top-level',
        `src/${entry}`,
        'a new top-level folder needs an architecture decision',
      );
    }
  }
  for (const file of walk('src', TS)) {
    const path = rel(file);
    const text = read(file);
    if (!path.startsWith('src/shared/i18n/') && CJK.test(text)) {
      push(out, 'i18n/dictionary-only', path, 'non-English UI text belongs in src/shared/i18n');
    }
    checkImports(path, text, out);
    checkRuntime(path, text, out);
    checkIcons(path, text, out);
  }
  checkTestPlacement(out);
}
