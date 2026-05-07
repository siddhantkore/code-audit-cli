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
      project.write('src/service.ts', `
        // code-audit-ignore-next-line: hardcoded-data
        const formats = ['jpg', 'png', 'webp'];

        export function parseName(value) {
          return value.trim();
        }

        export function status(unusedInput) {
          return "ok";
        }
      `);

      const result = await audit({ path: project.root });

      expect(result.summary.totalFiles).toBe(1);
      expect(result.summary.suppressedIssues).toBeGreaterThanOrEqual(1);
      expect(result.issues.map(issue => issue.type)).toEqual(expect.arrayContaining([
        'missing-test-coverage',
        'unguarded-input',
        'unused-parameter',
        'constant-output',
      ]));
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
      project.write('src/service.ts', `
        export function parseName(value) {
          return value.trim();
        }
      `);

      const result = await audit({
        path: project.root,
        ignoreRules: ['missing-test-coverage', 'unguarded-input'],
      });

      expect(result.issues.some(issue => issue.type === 'missing-test-coverage')).toBe(false);
      expect(result.issues.some(issue => issue.type === 'unguarded-input')).toBe(false);
      expect(result.summary.suppressedIssues).toBeGreaterThanOrEqual(2);
    } finally {
      project.cleanup();
    }
  });
});
