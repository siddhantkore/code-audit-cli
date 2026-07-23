import { computeResult } from '../../src/engine/scorer';
import { FileAnalysis, Issue } from '../../src/types';

function file(overrides: Partial<FileAnalysis> = {}): FileAnalysis {
  return {
    file: '/project/src/service.ts',
    relativePath: 'src/service.ts',
    issues: [],
    isTest: false,
    linesOfCode: 10,
    imports: [],
    exports: ['service'],
    functions: ['service'],
    ...overrides,
  };
}

function issue(overrides: Partial<Issue>): Issue {
  return {
    type: 'hardcoded-data',
    severity: 'medium',
    file: '/project/src/service.ts',
    line: 1,
    description: 'issue',
    confidence: 0.9,
    ...overrides,
  } as Issue;
}

describe('scorer', () => {
  /**
   * Method: verify scoring is explainable when a project has source files but no tests.
   * This protects the trust-score behavior that prevents no-test projects from looking safe.
   */
  it('penalizes projects with source files and no tests', () => {
    const result = computeResult('/project', [file()]);

    expect(result.subScores.testReliability).toBeLessThan(100);
    expect(result.scoreExplanation.deductions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          score: 'testReliability',
          reason: expect.stringContaining('No test files were found'),
        }),
      ])
    );
  });

  /**
   * Method: verify issue categories affect the intended sub-scores and recommendations.
   * This keeps new issue types from silently disappearing from score calculations.
   */
  it('maps issue categories into score deductions and recommendations', () => {
    const issues = [
      issue({ type: 'hardcoded-data', severity: 'medium' }),
      issue({ type: 'missing-error-handling', severity: 'high' }),
      issue({ type: 'side-effect', severity: 'high' }),
    ];
    const result = computeResult('/project', [file({ issues })]);

    expect(result.subScores.dataIntegrity).toBeLessThan(100);
    expect(result.subScores.logicRobustness).toBeLessThan(100);
    expect(result.subScores.sideEffectSafety).toBeLessThan(100);
    expect(result.recommendations.join('\n')).toContain('Replace static/mock return values');
    expect(result.recommendations.join('\n')).toContain('Add explicit error handling');
    expect(result.summary.totalIssues).toBe(3);
  });

  /**
   * Method: score the same project with progressively more findings.
   * This protects the property that fixing issues always moves the score. The
   * previous fixed penalty caps saturated on any mid-sized project, so a
   * struggling codebase and a catastrophic one scored the same and cleanup work
   * showed no progress at all.
   */
  it('keeps degrading as issues accumulate instead of saturating at a cap', () => {
    const build = (count: number) => {
      const issues = Array.from({ length: count }, (_, index) =>
        issue({ type: 'high-complexity', severity: 'high', line: index + 1, confidence: 0.9 })
      );
      return computeResult('/project', [file({ issues, linesOfCode: 2000 })], undefined, {
        externalTestFiles: 1,
      });
    };

    const light = build(10);
    const heavy = build(40);
    const extreme = build(120);

    expect(light.subScores.logicRobustness).toBeGreaterThan(heavy.subScores.logicRobustness);
    expect(heavy.subScores.logicRobustness).toBeGreaterThan(extreme.subScores.logicRobustness);
    expect(extreme.subScores.logicRobustness).toBeGreaterThanOrEqual(0);
  });

  /**
   * Method: score a small and a large project with the same issue density.
   * This protects large codebases from scoring worse purely because they
   * contain more code.
   */
  it('scores by issue density, not by project size', () => {
    const build = (issueCount: number, linesOfCode: number) => {
      const issues = Array.from({ length: issueCount }, (_, index) =>
        issue({ type: 'hardcoded-data', severity: 'medium', line: index + 1 })
      );
      return computeResult('/project', [file({ issues, linesOfCode })], undefined, {
        externalTestFiles: 1,
      });
    };

    const small = build(5, 500);
    const large = build(50, 5000);

    expect(Math.abs(small.subScores.dataIntegrity - large.subScores.dataIntegrity)).toBeLessThan(3);
  });

  /**
   * Method: score a source-only scan when tests exist outside the scanned path.
   * This protects `scan ./src` in a repository whose tests live in `tests/`,
   * which previously reported zero test reliability.
   */
  it('does not treat tests outside the scanned path as no tests at all', () => {
    const withoutTests = computeResult('/project', [file()]);
    const withExternalTests = computeResult('/project', [file()], undefined, {
      externalTestFiles: 4,
      sourceFilesWithoutTests: 0,
    });

    expect(withoutTests.subScores.testReliability).toBeLessThanOrEqual(30);
    expect(withExternalTests.subScores.testReliability).toBeGreaterThan(
      withoutTests.subScores.testReliability
    );
  });

  /**
   * Method: pass project-analyzer counts that exceed the reported issue list.
   * This protects the metrics from under-reporting on large projects, where the
   * issue list is capped for readability.
   */
  it('reports project-analyzer metrics rather than counting capped issues', () => {
    const result = computeResult('/project', [file()], undefined, {
      sourceFilesWithoutTests: 62,
      duplicateBlocks: 9,
      dependencyEdges: 140,
      externalTestFiles: 2,
      notes: ['tests live outside the scanned path'],
    });

    expect(result.metrics.sourceFilesWithoutTests).toBe(62);
    expect(result.metrics.duplicateBlocks).toBe(9);
    expect(result.metrics.dependencyEdges).toBe(140);
    expect(result.notes).toEqual(['tests live outside the scanned path']);
  });
});
