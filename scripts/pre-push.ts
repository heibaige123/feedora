// Pre-push gate. Mirrors the CI workflow on the commits actually being pushed:
//
//   pnpm check          ← the `check` job (typecheck, lint, format, cargo test, vitest)
//   pnpm test:e2e:smoke ← the `e2e` job, the 25 `@smoke` tests that touch every pane
//   FEEDORA_PUSH_FULL=1 adds the slow jobs:
//   pnpm test:e2e       ← the whole Playwright suite (190 tests), instead of the smoke tier
//   pnpm lint:supply    ← the `supply` job (needs network for the advisory DB)
//   pnpm test:coverage  ← the `coverage` job
//
// A docs-only push skips the run. `git push --no-verify` still bypasses the hook.
// GitHub Actions is a manual dispatch (`.github/workflows/ci.yml`), so on a normal push
// this hook is the only thing that has run — treat a skip as "nothing checked this".
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

type Ref = { ref: string; local: string; remote: string };

// Paths that cannot break a build. `docs/` carries the screenshots; `.github/` is
// checks themselves, which this hook cannot validate anyway (actionlint owns that).
const DOCS_ONLY = [/\.md$/, /^docs\//, /^brand\//, /^LICENSE$/, /^\.github\//];
const ZERO = /^0+$/;

function git(args: string[]): string[] {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (result.status !== 0) return [];
  return result.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function pushedRefs(): Ref[] {
  let input = '';
  try {
    input = readFileSync(0, 'utf8');
  } catch {
    // No stdin (a manual run): fall through and let the checks run.
  }
  return input
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(/\s+/))
    .filter((parts) => parts.length >= 4)
    .map((parts) => ({ ref: parts[0] ?? '', local: parts[1] ?? '', remote: parts[3] ?? '' }));
}

function changedPaths(refs: Ref[]): { paths: Set<string>; unknown: boolean } {
  const paths = new Set<string>();
  let unknown = refs.length === 0;
  for (const ref of refs) {
    if (!ref.local || ZERO.test(ref.local)) continue;
    if (!ref.remote || ZERO.test(ref.remote)) {
      // A new branch: there is no remote base to diff against, so be conservative.
      unknown = true;
      continue;
    }
    for (const path of git(['diff', '--name-only', `${ref.remote}..${ref.local}`])) paths.add(path);
  }
  return { paths, unknown };
}

function step(label: string, command: string, args: string[]): void {
  process.stdout.write(`\n[pre-push] ${label}\n`);
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    process.stderr.write(`\n[pre-push] ${label} failed — fix it, or push with --no-verify.\n`);
    process.exit(result.status ?? 1);
  }
}

const refs = pushedRefs();
const tagOnly = refs.length > 0 && refs.every((ref) => ref.ref.startsWith('refs/tags/'));

const { paths, unknown } = changedPaths(refs);
const docsOnly =
  !unknown && paths.size > 0 && [...paths].every((path) => DOCS_ONLY.some((re) => re.test(path)));

if (tagOnly || docsOnly) {
  process.stdout.write(`[pre-push] ${tagOnly ? 'tag-only' : 'docs-only'} push, skipping checks\n`);
  process.exit(0);
}

step('typecheck / lint / format / tests (CI: check)', 'pnpm', ['check']);
// CI retries once; mirror that instead of inventing a stricter local policy.
// The smoke tier is 25 of 190 tests and covers every pane, dialog and write path, so an
// ordinary push pays seconds instead of half a minute. CI's e2e job still runs them all.
const full = process.env['FEEDORA_PUSH_FULL'] === '1';
step(full ? 'Playwright, full suite (CI: e2e)' : 'Playwright, smoke tier (CI: e2e)', 'pnpm', [
  full ? 'test:e2e' : 'test:e2e:smoke',
  '--retries=1',
]);

if (full) {
  step('cargo deny (CI: supply)', 'pnpm', ['lint:supply']);
  step('cargo llvm-cov (CI: coverage)', 'pnpm', ['test:coverage']);
} else {
  process.stdout.write(
    '\n[pre-push] full CI parity (all Playwright specs + supply + coverage): FEEDORA_PUSH_FULL=1 git push\n',
  );
}
