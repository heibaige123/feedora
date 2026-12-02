import {
  field,
  push,
  read,
  readJson,
  rel,
  stringArray,
  stringAt,
  stringMap,
  walk,
  type Violation,
} from './scan.ts';

const BANNED_DEPENDENCIES = [
  '@base-ui-components/',
  '@chakra-ui/',
  '@mui/',
  '@radix-ui/',
  '@react-aria/',
  '@turbo/',
  'antd',
  'electron',
  'eslint',
  'expo',
  'nativewind',
  'prettier',
  'react-aria',
  'react-native',
  'turbo',
];

function checkPackageJson(out: Violation[]): void {
  const pkg = readJson('package.json');
  const groups: Array<[string, unknown]> = [
    ['dependencies', field(pkg, 'dependencies')],
    ['devDependencies', field(pkg, 'devDependencies')],
  ];
  for (const [group, deps] of groups) {
    for (const [name, version] of stringMap(deps)) {
      if (!/^\d/.test(version)) {
        push(
          out,
          'deps/exact-versions',
          'package.json',
          `${group}.${name} must be pinned exactly, got "${version}"`,
        );
      }
      if (BANNED_DEPENDENCIES.some((banned) => name === banned || name.startsWith(`${banned}/`))) {
        push(out, 'deps/locked-stack', 'package.json', `${name} is outside the locked stack`);
      }
    }
  }
}

function directive(csp: string, name: string): string[] {
  const found = csp
    .split(';')
    .map((part) => part.trim().split(/\s+/))
    .find(([key]) => key === name);
  return found?.slice(1) ?? [];
}

function checkCsp(out: Violation[]): void {
  const config = readJson('src-tauri/tauri.conf.json');
  const csp = stringAt(config, 'app', 'security', 'csp') ?? '';
  const devCsp = stringAt(config, 'app', 'security', 'devCsp') ?? '';

  if (directive(csp, 'script-src').join(' ') !== "'self'") {
    push(
      out,
      'csp/production',
      'src-tauri/tauri.conf.json',
      "production script-src must be exactly 'self'",
    );
  }
  if (csp.includes('unsafe-eval')) {
    push(out, 'csp/production', 'src-tauri/tauri.conf.json', 'unsafe-eval is forbidden');
  }
  if (directive(csp, 'object-src').join(' ') !== "'none'") {
    push(out, 'csp/production', 'src-tauri/tauri.conf.json', "object-src must be 'none'");
  }
  for (const token of directive(devCsp, 'script-src')) {
    if (token.includes('*') || token.startsWith('https:')) {
      push(out, 'csp/dev', 'src-tauri/tauri.conf.json', `dev script-src may not include ${token}`);
    }
  }
  for (const token of directive(csp, 'frame-src')) {
    if (token.includes('*') || /^https?:$/.test(token)) {
      push(out, 'csp/frame', 'src-tauri/tauri.conf.json', `frame-src may not include ${token}`);
    }
  }
}

function checkCapabilities(out: Violation[]): void {
  const files = walk('src-tauri/capabilities', (name) => name.endsWith('.json'));
  const granted: string[] = [];
  for (const file of files) {
    const permissions = stringArray(field(readJson(file), 'permissions'));
    for (const permission of permissions) {
      granted.push(permission);
      if (permission === '*' || permission.endsWith(':*')) {
        push(
          out,
          'capabilities/explicit',
          rel(file),
          `wildcard permission ${permission} is forbidden`,
        );
      }
    }
  }

  const manifest = read('src-tauri/Cargo.toml');
  for (const match of manifest.matchAll(/tauri-plugin-([a-z0-9-]+)/g)) {
    const plugin = match[1];
    if (!plugin) continue;
    if (!granted.some((permission) => permission.startsWith(`${plugin}:`))) {
      push(
        out,
        'capabilities/plugin-granted',
        'src-tauri/capabilities',
        `tauri-plugin-${plugin} is installed but no ${plugin}: permission is granted`,
      );
    }
  }
}

const PLACEHOLDER = /\b(TODO|FIXME|XXX)\b/;
const PLACEHOLDER_ROOTS = ['src', 'crates', 'src-tauri/src', 'tests'];
const GENERATED = ['src/shared/ui/', 'src/shared/api/bindings.ts'];

function checkPlaceholders(out: Violation[]): void {
  for (const root of PLACEHOLDER_ROOTS) {
    const skipped = (path: string): boolean => GENERATED.some((prefix) => path.startsWith(prefix));
    for (const file of walk(root, (name) => /\.(ts|tsx|rs|css)$/.test(name))) {
      const path = rel(file);
      if (skipped(path)) continue;
      read(file)
        .split('\n')
        .forEach((line, index) => {
          if (PLACEHOLDER.test(line)) {
            push(
              out,
              'comments/no-placeholder',
              path,
              'record gaps in docs, not TODO comments',
              index + 1,
            );
          }
        });
    }
  }
}

export function checkConfig(out: Violation[]): void {
  checkPackageJson(out);
  checkCsp(out);
  checkCapabilities(out);
  checkPlaceholders(out);
}
