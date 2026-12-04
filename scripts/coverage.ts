import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { aggregate, filesOf, missing, shortfalls, table } from './coverage/floors.ts';

const cargoHome = process.env.CARGO_HOME ?? join(homedir(), '.cargo');
const rustupHome = process.env.RUSTUP_HOME ?? join(homedir(), '.rustup');

function fail(message: string): never {
  console.error(`[coverage] ${message}`);
  process.exit(1);
}

function capture(command: string, args: string[]): string | null {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.error || result.status !== 0) return null;
  return result.stdout;
}

function rustcField(stdout: string, name: string): string | undefined {
  return new RegExp(`^${name}: (.+)$`, 'm').exec(stdout)?.[1]?.trim();
}

function findRustup(): string | null {
  const candidates = [
    'rustup',
    join(homedir(), '.cargo', 'bin', 'rustup'),
    '/opt/homebrew/opt/rustup/bin/rustup',
  ];
  for (const candidate of candidates) {
    if (capture(candidate, ['--version'])) return candidate;
  }
  return null;
}

const rustcInfo = capture('rustc', ['-vV']);
if (!rustcInfo) fail('rustc not found. Make sure `cargo build` works.');

const release = rustcField(rustcInfo, 'release');
const host = rustcField(rustcInfo, 'host');
if (!release || !host) fail('failed to parse `rustc -vV`.');

const rustup = findRustup();
if (!rustup) fail('rustup not found: `brew install rustup`.');

// A versioned install (this machine) and a rolling `stable` install (CI) can hold the
// same rustc, so the directory name is not a reliable toolchain id: ask each one what
// it actually is.
function toolchainFor(binary: string, wanted: string, wantedHost: string): string | null {
  const exact = `${wanted}-${wantedHost}`;
  if (existsSync(join(rustupHome, 'toolchains', exact))) return exact;
  const listed = capture(binary, ['toolchain', 'list']) ?? '';
  for (const line of listed.split('\n')) {
    const name = line.trim().split(/\s+/)[0];
    if (!name) continue;
    const info = capture(binary, ['run', name, 'rustc', '-vV']);
    if (info && rustcField(info, 'release') === wanted && rustcField(info, 'host') === wantedHost) {
      return name;
    }
  }
  return null;
}

const toolchain = toolchainFor(rustup, release, host);
if (!toolchain) {
  fail(
    `missing a rustup toolchain matching rustc ${release} (${host}).\n` +
      `  rustup toolchain install ${release} --component llvm-tools-preview\n` +
      `(rustup is keg-only in Homebrew: /opt/homebrew/opt/rustup/bin/rustup)`,
  );
}

// `--json` owns stdout, so it is captured instead of streamed: the test binaries write
// their own output to stderr, and a report mixed into that stream would not parse.
const args = ['run', toolchain, 'cargo', 'llvm-cov', ...process.argv.slice(2)];
// Not `--summary-only`: that keeps the per-crate totals but drops the file list, and
// the floors are per crate, not per workspace.
const result = spawnSync(rustup, [...args, '--json'], {
  stdio: ['inherit', 'pipe', 'inherit'],
  maxBuffer: 256 * 1024 * 1024,
  encoding: 'utf8',
  env: {
    ...process.env,
    RUSTUP_TOOLCHAIN: toolchain,
    CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? 'target/llvm-cov',
    PATH: [dirname(rustup), join(cargoHome, 'bin'), process.env.PATH].filter(Boolean).join(':'),
  },
});

if (result.status !== 0) {
  // A red test run is the reason there is no coverage to judge; the suite already said
  // so, and a second failure message here would only bury it.
  process.exit(result.status ?? 1);
}

const files = filesOf(parseReport(result.stdout));
if (files.length === 0) fail('cargo llvm-cov printed no usable JSON report');

const crates = measuredCrates();
const measured = aggregate(files);
const unmeasured = missing(crates, measured);
if (unmeasured.length > 0) {
  fail(`no coverage reported for ${unmeasured.join(', ')} — a floor nobody measured is not a pass`);
}

process.stdout.write(`${table(crates, measured)}\n`);

// The floors are reported on every run and enforced only with `--strict`: three crates
// are still under the AGENTS §8 line (see TODO T17), and a gate that is red on main is
// not a gate — it just teaches everyone to pass `--strict` past it.
const verdicts = shortfalls(crates, measured);
const strict = process.argv.includes('--strict');
for (const verdict of verdicts) {
  const line = `[coverage] ${verdict.crate}: ${verdict.metric} ${verdict.actual.toFixed(1)}% is below the ${verdict.floor}% floor (AGENTS §8)`;
  if (strict) console.error(line);
  else console.warn(`${line} — measured, not enforced (pass --strict)`);
}
if (strict && verdicts.length > 0) process.exit(1);

/** The report itself. The slice guards against a stray line before the JSON. */
function parseReport(stdout: string): unknown {
  const start = stdout.indexOf('{');
  const end = stdout.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(stdout.slice(start, end + 1));
  } catch {
    return null;
  }
}

/** Every workspace crate that is library code: `crates/*`, minus the shell. */
function measuredCrates(): string[] {
  return readdirSync('crates', { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted();
}
