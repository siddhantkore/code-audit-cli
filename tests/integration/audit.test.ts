import { audit } from '../../src';
import { createTempProject } from '../helpers/tempProject';

describe('audit integration', () => {
  /**
   * Method: run the public audit API against a temporary project.
   * This verifies scanner, parser, analyzers, issue intelligence, suppression, grouping, and scoring work together.
   */
  it('produces grouped findings and respects inline suppressions', async () => {
    const project = createTempProject();
    try {
      project.write(
        'src/service.ts',
        `
        // code-audit-ignore-next-line: hardcoded-data
        const formats = ['jpg', 'png', 'webp'];

        export function parseName(value) {
          return value.trim();
        }

        export function status(unusedInput) {
          return "ok";
        }
      `
      );

      const result = await audit({ path: project.root });

      expect(result.summary.totalFiles).toBe(1);
      expect(result.summary.suppressedIssues).toBeGreaterThanOrEqual(1);
      expect(result.issues.map((issue) => issue.type)).toEqual(
        expect.arrayContaining([
          'missing-test-coverage',
          'unguarded-input',
          'unused-parameter',
          'constant-output',
        ])
      );
      expect(result.issueGroups.length).toBeGreaterThan(0);
      expect(result.hotspots[0]?.relativePath).toBe('src/service.ts');
      expect(result.scoreExplanation.deductions.length).toBeGreaterThan(0);
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: verify CLI/config-style rule suppressions through the public API.
   * This protects suppression behavior without invoking a child process.
   */
  it('suppresses configured issue types from active results', async () => {
    const project = createTempProject();
    try {
      project.write(
        'src/service.ts',
        `
        export function parseName(value) {
          return value.trim();
        }
      `
      );

      const result = await audit({
        path: project.root,
        ignoreRules: ['missing-test-coverage', 'unguarded-input'],
      });

      expect(result.issues.some((issue) => issue.type === 'missing-test-coverage')).toBe(false);
      expect(result.issues.some((issue) => issue.type === 'unguarded-input')).toBe(false);
      expect(result.summary.suppressedIssues).toBeGreaterThanOrEqual(2);
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: scan only `src/` in a project whose tests live in a sibling `tests/`
   * directory — the layout of most Node projects.
   * This protects the score from the previous behavior, where a fully tested
   * project scanned this way reported "no test files" and zeroed test
   * reliability.
   */
  it('finds tests outside the scanned path and reports them as a note', async () => {
    const project = createTempProject();
    try {
      project.write('package.json', '{ "name": "sample" }');
      project.write(
        'src/service.ts',
        `export function add(a, b) {
          return a + b;
        }`
      );
      project.write(
        'tests/service.test.ts',
        `import { add } from "../src/service";
         test("adds", () => { expect(add(1, 2)).toBe(3); });`
      );

      const result = await audit({ path: `${project.root}/src` });

      expect(result.metrics.externalTestFiles).toBe(1);
      expect(result.notes.join('\n')).toContain('outside the scanned path');
      expect(result.issues.some((issue) => issue.type === 'missing-test-coverage')).toBe(false);
      expect(result.subScores.testReliability).toBeGreaterThan(30);
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: audit a project containing a CLI entrypoint, a fixture file, and a
   * service, then re-audit it in strict mode.
   * This protects the end-to-end behavior of calibration: the default run is
   * high-signal, and strict mode still exposes everything.
   */
  it('calibrates findings by file role and exposes them again in strict mode', async () => {
    const project = createTempProject();
    try {
      project.write(
        'src/cli/index.ts',
        `#!/usr/bin/env node
         export function run() {
           console.log("scanning");
         }`
      );
      project.write('src/fixtures/users.ts', `export const users = ["user1", "user2", "user3"];`);
      project.write(
        'src/services/checkout.ts',
        `export function report(total) {
           console.log(total);
           return total;
         }`
      );

      const calibrated = await audit({ path: project.root });
      const strict = await audit({ path: project.root, strict: true });

      const consoleIssues = (issues: typeof calibrated.issues) =>
        issues.filter((issue) => issue.ruleId === 'side-effect/console-call');

      expect(consoleIssues(calibrated.issues).map((issue) => issue.file)).toEqual([
        expect.stringContaining('checkout.ts'),
      ]);
      expect(consoleIssues(strict.issues).length).toBeGreaterThan(
        consoleIssues(calibrated.issues).length
      );
      expect(calibrated.suppressedIssues.some((issue) => issue.suppressedBy === 'context')).toBe(
        true
      );
      expect(calibrated.score).toBeGreaterThanOrEqual(strict.score);
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: audit a project with no issues at all.
   * This protects the healthy-project path, including empty groups, notes, and
   * a clean recommendation list.
   */
  it('produces a clean result for a healthy project', async () => {
    const project = createTempProject();
    try {
      project.write(
        'src/math.ts',
        `export function add(a: number, b: number): number {
           return a + b;
         }`
      );
      project.write(
        'src/math.test.ts',
        `import { add } from "./math";
         test("adds numbers", () => {
           expect(add(2, 3)).toBe(5);
         });`
      );

      const result = await audit({ path: project.root });

      expect(result.issues).toHaveLength(0);
      expect(result.score).toBeGreaterThanOrEqual(95);
      expect(result.risk).toBe('low');
      expect(result.recommendations.join(' ')).toContain('No critical issues detected');
    } finally {
      project.cleanup();
    }
  });
});
