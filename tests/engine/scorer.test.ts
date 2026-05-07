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
    expect(result.scoreExplanation.deductions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        score: 'testReliability',
        reason: expect.stringContaining('No test files were found'),
      }),
    ]));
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
});
