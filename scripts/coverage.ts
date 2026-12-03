import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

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

const result = spawnSync(
  rustup,
  ['run', toolchain, 'cargo', 'llvm-cov', ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      RUSTUP_TOOLCHAIN: toolchain,
      CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? 'target/llvm-cov',
      PATH: [dirname(rustup), join(cargoHome, 'bin'), process.env.PATH].filter(Boolean).join(':'),
    },
  },
);

process.exit(result.status ?? 1);
