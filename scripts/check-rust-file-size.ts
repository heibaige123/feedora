import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const MAX_LINES = 400;
const ROOTS = ['crates', 'src-tauri', 'tests/src-tauri'];
const SKIP = new Set(['target', 'gen', 'node_modules', '.git']);

function walk(dir: string, files: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(path, files);
    } else if (entry.isFile() && entry.name.endsWith('.rs')) {
      files.push(path);
    }
  }
}

function countLines(file: string): number {
  const text = readFileSync(file, 'utf8');
  if (text.length === 0) return 0;
  const lines = text.split('\n');
  return text.endsWith('\n') ? lines.length - 1 : lines.length;
}

const files: string[] = [];
for (const root of ROOTS) {
  if (existsSync(root)) walk(root, files);
}

const oversized = files
  .map((file) => ({ file, lines: countLines(file) }))
  .filter(({ lines }) => lines > MAX_LINES)
  .toSorted((a, b) => b.lines - a.lines);

if (oversized.length > 0) {
  console.error(`[rust-size] ${oversized.length} file(s) exceed ${MAX_LINES} lines:`);
  for (const { file, lines } of oversized) {
    console.error(`  ${String(lines).padStart(4)}  ${relative(process.cwd(), file)}`);
  }
  process.exit(1);
}

process.stdout.write(`[rust-size] ${files.length} Rust files, all <= ${MAX_LINES} lines\n`);
