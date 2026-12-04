// Encodes the mechanical subset of AGENTS.md §4–§8. AGENTS.md stays the normative source for
// intent; when a rule changes, update both in the same commit.
import { checkBackend } from './rules/backend.ts';
import { checkConfig } from './rules/config.ts';
import { checkFrontend } from './rules/frontend.ts';
import { checkLicenses } from './rules/licenses.ts';
import type { Violation } from './rules/scan.ts';

const violations: Violation[] = [];
for (const check of [checkFrontend, checkBackend, checkConfig, checkLicenses]) check(violations);

if (violations.length > 0) {
  const rules = new Set(violations.map((violation) => violation.rule));
  process.stderr.write(`[rules] ${violations.length} violation(s) across ${rules.size} rule(s):\n`);
  const sorted = violations.toSorted(
    (a, b) =>
      a.rule.localeCompare(b.rule) || a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0),
  );
  for (const violation of sorted) {
    const where = violation.line ? `${violation.file}:${violation.line}` : violation.file;
    process.stderr.write(`  ${where}  ${violation.rule}  ${violation.message}\n`);
  }
  process.exit(1);
}

process.stdout.write('[rules] architecture, security, i18n and dependency constraints hold\n');
