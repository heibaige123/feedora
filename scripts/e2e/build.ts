// Rebuilds the renderer for e2e only when its inputs changed.
//
// `pnpm test:e2e` pays for `vite build` on every run, and a build of unchanged
// sources produces the same bytes. The stamp is a content hash of every file the
// build reads, so a stale `dist/` cannot pass: an input that is not hashed here
// would be a hole, which is why the list below is exhaustive (root files + whole
// trees) rather than a glob of what looks relevant.
// `FEEDORA_E2E_REBUILD=1` forces the build anyway.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const DIST = join(ROOT, 'dist');
const STAMP = join(DIST, '.build-stamp');

const ROOT_INPUTS = [
  'index.html',
  'vite.config.ts',
  'tsconfig.json',
  'tsconfig.node.json',
  'package.json',
  'pnpm-lock.yaml',
];
const TREE_INPUTS = ['src', 'public'];

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(path, out);
    else if (entry.isFile()) out.push(path);
  }
}

function digest(): string {
  const files: string[] = [...ROOT_INPUTS];
  for (const tree of TREE_INPUTS) if (existsSync(join(ROOT, tree))) walk(tree, files);
  files.sort();
  const hash = createHash('sha256');
  for (const file of files)
    hash
      .update(file)
      .update('\0')
      .update(readFileSync(join(ROOT, file)));
  return hash.digest('hex');
}

const wanted = digest();
const stamped = existsSync(STAMP) ? readFileSync(STAMP, 'utf8').trim() : '';
const bundle = existsSync(join(DIST, 'index.html')) && existsSync(join(DIST, 'assets'));

if (stamped === wanted && bundle && process.env.FEEDORA_E2E_REBUILD !== '1') {
  process.stdout.write('[e2e] dist/ matches src/, skipping the build\n');
  process.exit(0);
}

const build = spawnSync('pnpm', ['exec', 'vite', 'build'], { stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);
writeFileSync(STAMP, wanted);
