/**
 * The coverage floors `AGENTS.md` §8 promises, as code.
 *
 * One number per crate is the only shape that can express the rule: `crates/shared` is
 * held to 90%, everything else to 80% statements / 75% branches, and a workspace-wide
 * average would let a crate fall from 85% to 60% as long as the shell (an untested UI
 * crate) stayed where it is.
 *
 * Pure on purpose: `scripts/coverage.test.ts` drives it with fixture JSON, and the
 * script itself is never part of the measured set.
 */

/** One file's line and branch totals, as `cargo llvm-cov --json` reports them. */
export interface CoverageTotals {
  lines: { count: number; covered: number };
  branches: { count: number; covered: number };
}

export interface FileCoverage extends CoverageTotals {
  filename: string;
}

export interface Floor {
  crate: string;
  lines: number;
  branches: number;
}

export const DEFAULT_FLOOR = { lines: 80, branches: 75 } as const;

/** `crates/shared` is primitives every other crate leans on: higher bar. */
export const SHARED_FLOOR = { lines: 90, branches: 75 } as const;

/** Crates the numbers are computed for. `src-tauri` is a shell with no unit tests. */
export function floors(crates: string[]): Floor[] {
  return crates.map((crate) => ({
    crate,
    lines: (crate === 'shared' ? SHARED_FLOOR : DEFAULT_FLOOR).lines,
    branches: (crate === 'shared' ? SHARED_FLOOR : DEFAULT_FLOOR).branches,
  }));
}

export interface CrateCoverage {
  crate: string;
  lines: number;
  branches: number;
  totals: CoverageTotals;
}

/**
 * The crate a measured file belongs to, or null when it is not ours to judge.
 *
 * Only `crates/<name>/src/**` counts: integration tests, `src-tauri`, `scripts/` and
 * the build itself are either already exercised or not library code.
 */
export function crateOf(filename: string): string | null {
  // `cargo llvm-cov` reports absolute paths, so the crate is not at the start of the
  // string: locate `/crates/<name>/src/` anywhere.
  const match = /(?:^|\/)crates\/([^/]+)\/src\//.exec(filename.replace(/\\/g, '/'));
  return match?.[1] ?? null;
}

function percent(count: number, covered: number): number {
  return count === 0 ? 100 : (covered / count) * 100;
}

/** Aggregates files into crates. Covered counts add up; percentages are recomputed. */
export function aggregate(files: FileCoverage[]): CrateCoverage[] {
  const byCrate = new Map<string, CoverageTotals>();
  for (const file of files) {
    const crate = crateOf(file.filename);
    if (crate === null) continue;
    const current = byCrate.get(crate) ?? {
      lines: { count: 0, covered: 0 },
      branches: { count: 0, covered: 0 },
    };
    current.lines.count += file.lines.count;
    current.lines.covered += file.lines.covered;
    current.branches.count += file.branches.count;
    current.branches.covered += file.branches.covered;
    byCrate.set(crate, current);
  }
  return [...byCrate.entries()]
    .toSorted(([left], [right]) => left.localeCompare(right))
    .map(([crate, totals]) => ({
      crate,
      lines: percent(totals.lines.count, totals.lines.covered),
      branches: percent(totals.branches.count, totals.branches.covered),
      totals,
    }));
}

/** Every crate the measurement missed: a floor nobody reported is not a pass. */
export function missing(crates: string[], measured: CrateCoverage[]): string[] {
  const seen = new Set(measured.map((entry) => entry.crate));
  return crates.filter((crate) => !seen.has(crate));
}

export interface Verdict {
  crate: string;
  metric: 'lines' | 'branches';
  actual: number;
  floor: number;
}

/** One line per miss, so the failure names the crate, the metric and the floor. */
export function shortfalls(crates: string[], measured: CrateCoverage[]): Verdict[] {
  const measuredByCrate = new Map(measured.map((entry) => [entry.crate, entry]));
  const out: Verdict[] = [];
  for (const floor of floors(crates)) {
    const entry = measuredByCrate.get(floor.crate);
    if (!entry) continue;
    if (entry.lines < floor.lines) {
      out.push({ crate: floor.crate, metric: 'lines', actual: entry.lines, floor: floor.lines });
    }
    if (entry.branches < floor.branches) {
      out.push({
        crate: floor.crate,
        metric: 'branches',
        actual: entry.branches,
        floor: floor.branches,
      });
    }
  }
  return out;
}

export interface LlvmCovExport {
  data: {
    files: {
      filename: string;
      summary: {
        lines: { count: number; covered: number };
        branches: { count: number; covered: number };
      };
    }[];
  }[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null) return null;
  const record: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    record[key] = Reflect.get(value, key);
  }
  return record;
}

const numberOr = (value: unknown): number => (typeof value === 'number' ? value : 0);

function fileOf(value: unknown): FileCoverage | null {
  const file = asRecord(value);
  const summary = asRecord(file?.summary);
  const lines = asRecord(summary?.lines);
  const branches = asRecord(summary?.branches);
  if (typeof file?.filename !== 'string' || !lines || !branches) return null;
  return {
    filename: file.filename,
    lines: { count: numberOr(lines.count), covered: numberOr(lines.covered) },
    branches: { count: numberOr(branches.count), covered: numberOr(branches.covered) },
  };
}

/**
 * The files of a `cargo llvm-cov --json` report, flattened for `aggregate`.
 *
 * Takes `unknown` and narrows: the report is another tool's output, and a version
 * bump that renames a field must produce "no files" (a loud failure in the script)
 * rather than a silently wrong percentage.
 */
export function filesOf(report: unknown): FileCoverage[] {
  const data = asRecord(report)?.data;
  if (!Array.isArray(data)) return [];
  return data.flatMap((entry) => {
    const files = asRecord(entry)?.files;
    if (!Array.isArray(files)) return [];
    return files.flatMap((file) => {
      const parsed = fileOf(file);
      return parsed === null ? [] : [parsed];
    });
  });
}

/** The table a passing run still prints: a number nobody sees is not a guard. */
export function table(crates: string[], measured: CrateCoverage[]): string {
  const floorsByCrate = new Map(floors(crates).map((floor) => [floor.crate, floor]));
  const rows = measured.map((entry) => {
    const floor = floorsByCrate.get(entry.crate);
    const lines = `${entry.lines.toFixed(1)}%/${floor?.lines ?? '-'}%`;
    const branches = `${entry.branches.toFixed(1)}%/${floor?.branches ?? '-'}%`;
    return `  ${entry.crate.padEnd(10)} lines ${lines.padEnd(14)} branches ${branches}`;
  });
  return ['[coverage] measured against AGENTS §8 floors:', ...rows].join('\n');
}
