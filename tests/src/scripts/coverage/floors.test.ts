import { describe, expect, it } from 'vitest';

import {
  aggregate,
  crateOf,
  floors,
  missing,
  shortfalls,
  table,
} from '../../../../scripts/coverage/floors';
import type { FileCoverage, LlvmCovExport } from '../../../../scripts/coverage/floors';
import { filesOf } from '../../../../scripts/coverage/floors';

function file(
  filename: string,
  lines: [number, number],
  branches: [number, number] = [0, 0],
): FileCoverage {
  return {
    filename,
    lines: { count: lines[0], covered: lines[1] },
    branches: { count: branches[0], covered: branches[1] },
  };
}

// The shape `cargo llvm-cov --json` exports, trimmed to the fields the script reads.
const REPORT: LlvmCovExport = {
  data: [
    {
      files: [
        {
          filename: 'crates/shared/src/lib.rs',
          summary: {
            lines: { count: 100, covered: 91 },
            branches: { count: 10, covered: 8 },
          },
        },
        {
          filename: 'crates/db/src/repo/reading.rs',
          summary: {
            lines: { count: 100, covered: 70 },
            branches: { count: 20, covered: 10 },
          },
        },
        {
          filename: 'crates/db/tests/migrations.rs',
          summary: {
            lines: { count: 50, covered: 50 },
            branches: { count: 0, covered: 0 },
          },
        },
        {
          filename: 'src-tauri/src/lib.rs',
          summary: {
            lines: { count: 300, covered: 30 },
            branches: { count: 40, covered: 4 },
          },
        },
      ],
    },
  ],
};

describe('crateOf', () => {
  it('takes the crate of a library file and nothing else', () => {
    expect(crateOf('crates/core/src/lib.rs')).toBe('core');
    expect(crateOf('/abs/path/crates/shared/src/error.rs')).toBe('shared');
    expect(crateOf('crates/db/tests/migrations.rs')).toBe(null);
    expect(crateOf('src-tauri/src/lib.rs')).toBe(null);
  });
});

describe('aggregate', () => {
  it('adds the files of a crate up and leaves the shell out', () => {
    const measured = aggregate(filesOf(REPORT));
    expect(measured.map((entry) => entry.crate)).toEqual(['db', 'shared']);
    const db = measured.find((entry) => entry.crate === 'db');
    expect(db?.lines).toBeCloseTo(70, 5);
    expect(db?.branches).toBeCloseTo(50, 5);
    // The integration test under `crates/db/tests/` is not library code.
    expect(db?.totals.lines.count).toBe(100);
  });

  it('reports a crate with no counted lines as fully covered', () => {
    const measured = aggregate([file('crates/summary/src/lib.rs', [0, 0])]);
    expect(measured[0]?.lines).toBe(100);
  });
});

describe('shortfalls', () => {
  it('names the crate, the metric and the floor', () => {
    const crates = ['db', 'shared'];
    const measured = aggregate(filesOf(REPORT));
    const verdicts = shortfalls(crates, measured);
    expect(verdicts).toEqual([
      { crate: 'db', metric: 'lines', actual: 70, floor: 80 },
      { crate: 'db', metric: 'branches', actual: 50, floor: 75 },
    ]);
  });

  it('holds shared to 90% lines', () => {
    const measured = aggregate([file('crates/shared/src/lib.rs', [100, 85], [10, 9])]);
    expect(shortfalls(['shared'], measured)).toEqual([
      { crate: 'shared', metric: 'lines', actual: 85, floor: 90 },
    ]);
  });

  it('passes when every crate is over its floor', () => {
    const measured = aggregate([
      file('crates/shared/src/lib.rs', [100, 95], [10, 9]),
      file('crates/db/src/lib.rs', [100, 81], [20, 19]),
    ]);
    expect(shortfalls(['db', 'shared'], measured)).toEqual([]);
  });
});

describe('missing', () => {
  it('flags a crate that produced no measurement at all', () => {
    const measured = aggregate([file('crates/shared/src/lib.rs', [10, 10])]);
    expect(missing(['db', 'shared', 'summary'], measured)).toEqual(['db', 'summary']);
  });
});

describe('table', () => {
  it('prints the actual against the floor', () => {
    const measured = aggregate([file('crates/shared/src/lib.rs', [100, 95], [10, 9])]);
    const printed = table(['shared'], measured);
    expect(printed).toContain('shared');
    expect(printed).toContain('95.0%/90%');
    expect(printed).toContain('90.0%/75%');
  });
});

describe('floors', () => {
  it('gives shared the higher line bar and everyone the same branches', () => {
    expect(floors(['shared', 'db'])).toEqual([
      { crate: 'shared', lines: 90, branches: 75 },
      { crate: 'db', lines: 80, branches: 75 },
    ]);
  });
});
