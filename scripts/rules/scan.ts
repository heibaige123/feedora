import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

export interface Violation {
  rule: string;
  file: string;
  line?: number;
  message: string;
}

export interface ImportRef {
  specifier: string;
  line: number;
}

const SKIP = new Set(['node_modules', 'target', 'gen', 'dist', '.git', '.agents', 'test-results']);

export function walk(dir: string, accept: (file: string) => boolean, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, accept, out);
    else if (entry.isFile() && accept(path)) out.push(path);
  }
  return out;
}

export function read(file: string): string {
  return readFileSync(file, 'utf8');
}

export function readJson(file: string): unknown {
  const value: unknown = JSON.parse(read(file));
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function field(value: unknown, ...keys: string[]): unknown {
  let current = value;
  for (const key of keys) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

export function stringAt(value: unknown, ...keys: string[]): string | undefined {
  const found = field(value, ...keys);
  return typeof found === 'string' ? found : undefined;
}

export function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

export function stringMap(value: unknown): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  if (!isRecord(value)) return out;
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') out.push([key, item]);
  }
  return out;
}

export function stringKeys(value: unknown): string[] {
  return isRecord(value) ? Object.keys(value) : [];
}

export function rel(file: string): string {
  return relative(process.cwd(), file).split('\\').join('/');
}

export function lineAt(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

export function readImports(text: string): ImportRef[] {
  const refs: ImportRef[] = [];
  const pattern = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)(['"])([^'"\n]+)\1/g;
  for (const match of text.matchAll(pattern)) {
    const specifier = match[2];
    if (!specifier) continue;
    refs.push({ specifier, line: lineAt(text, match.index) });
  }
  return refs;
}

export function resolveSpecifier(file: string, specifier: string): string | null {
  if (specifier.startsWith('@/')) return `src/${specifier.slice(2)}`;
  if (specifier.startsWith('.')) return rel(resolve(dirname(file), specifier));
  return null;
}

export function moduleOf(path: string): string | null {
  return /^src\/modules\/([^/]+)\//.exec(path)?.[1] ?? null;
}

export function push(
  out: Violation[],
  rule: string,
  file: string,
  message: string,
  line?: number,
): void {
  out.push(line === undefined ? { rule, file, message } : { rule, file, line, message });
}
