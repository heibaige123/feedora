// `pnpm check` runs its steps at once instead of one after another.
//
// The four checks are independent programs, and the chain spent most of its time with
// nothing to do: typecheck, oxlint, oxfmt and vitest finish in a couple of seconds each
// while the old chain ran them one by one. Cargo is the only shared resource —
// `lint` and `test:rust` queue on its build lock, which is why they stay separate steps
// instead of being merged into one cargo invocation.
//
// Output is line-prefixed and streamed, so a failure still reads as one step's log.
// `pnpm check` stays the single entry point and the only thing that decides green.
import { spawn } from 'node:child_process';

interface Step {
  name: string;
  script: string;
}

interface Result {
  step: Step;
  code: number;
  ms: number;
}

const STEPS: Step[] = [
  { name: 'typecheck', script: 'typecheck' },
  { name: 'lint', script: 'lint' },
  { name: 'format', script: 'format:check' },
  { name: 'test:rust', script: 'test:rust' },
  { name: 'test:web', script: 'test:web' },
];

/** Prefixes every line of a stream, keeping a partial line until the newline arrives. */
function forward(stream: NodeJS.ReadableStream | null, prefix: string): void {
  if (!stream) return;
  let rest = '';
  stream.on('data', (chunk: Buffer) => {
    const lines = `${rest}${chunk.toString()}`.split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) process.stdout.write(`${prefix} ${line}\n`);
  });
  stream.on('end', () => {
    if (rest !== '') process.stdout.write(`${prefix} ${rest}\n`);
  });
}

function run(step: Step): Promise<Result> {
  const started = Date.now();
  return new Promise((resolve) => {
    // `--silent` drops pnpm's own banner; the scripts already say what they are.
    const child = spawn('pnpm', ['--silent', step.script], { stdio: ['ignore', 'pipe', 'pipe'] });
    const prefix = `[${step.name}]`;
    forward(child.stdout, prefix);
    forward(child.stderr, prefix);
    child.on('error', () => resolve({ step, code: 1, ms: Date.now() - started }));
    child.on('close', (code) => resolve({ step, code: code ?? 1, ms: Date.now() - started }));
  });
}

const results = await Promise.all(STEPS.map(run));
const failed = results.filter((result) => result.code !== 0);

for (const { step, code, ms } of results) {
  const verdict = code === 0 ? 'ok' : `FAILED (${code})`;
  process.stdout.write(
    `[check] ${step.name.padEnd(10)} ${verdict.padEnd(12)} ${(ms / 1000).toFixed(1)}s\n`,
  );
}

if (failed.length > 0) {
  process.stderr.write(`[check] ${failed.map((result) => result.step.name).join(', ')} failed\n`);
  process.exit(1);
}
