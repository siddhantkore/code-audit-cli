import { computeExitCode, parseRisk } from '../../src/cli/exitPolicy';
import { AuditResult } from '../../src/types';

function result(overrides: Partial<AuditResult> = {}): AuditResult {
  return {
    projectPath: '/project',
    timestamp: '2026-05-14T00:00:00.000Z',
    score: 62,
    risk: 'medium',
    subScores: {
      dataIntegrity: 90,
      testReliability: 60,
      logicRobustness: 55,
      sideEffectSafety: 70,
    },
    scoreExplanation: {
      weights: {
        dataIntegrity: 0.3,
        testReliability: 0.3,
        logicRobustness: 0.25,
        sideEffectSafety: 0.15,
      },
      deductions: [],
      notes: [],
    },
    metrics: {
      totalLinesOfCode: 42,
      filesWithIssues: 2,
      sourceFilesWithoutTests: 1,
      dependencyEdges: 1,
      duplicateBlocks: 0,
    },
    files: [],
    issues: [],
    suppressedIssues: [],
    issueGroups: [],
    priorityGroups: [],
    hotspots: [],
    summary: {
      totalFiles: 2,
      totalIssues: 12,
      highSeverity: 1,
      mediumSeverity: 2,
      lowSeverity: 9,
      testFiles: 0,
      sourceFiles: 2,
      suppressedIssues: 0,
    },
    notes: [],
    recommendations: [],
    ...overrides,
  };
}

describe('exit policy', () => {
  it('keeps default risk-based exit behavior', () => {
    expect(computeExitCode(result({ risk: 'low' }))).toBe(0);
    expect(computeExitCode(result({ risk: 'medium' }))).toBe(1);
    expect(computeExitCode(result({ risk: 'high' }))).toBe(2);
  });

  it('supports fail-on risk threshold', () => {
    expect(computeExitCode(result({ risk: 'medium' }), { failOn: 'high' })).toBe(0);
    expect(computeExitCode(result({ risk: 'medium' }), { failOn: 'medium' })).toBe(1);
    expect(computeExitCode(result({ risk: 'high' }), { failOn: 'high' })).toBe(2);
  });

  it('supports max issues and min score gates', () => {
    expect(computeExitCode(result(), { maxIssues: 20 })).toBe(0);
    expect(computeExitCode(result(), { maxIssues: 10 })).toBe(1);
    expect(computeExitCode(result({ score: 74 }), { minScore: 75 })).toBe(1);
    expect(computeExitCode(result({ score: 40, risk: 'high' }), { minScore: 75 })).toBe(2);
  });

  it('parses risk values', () => {
    expect(parseRisk('high')).toBe('high');
    expect(parseRisk('MEDIUM')).toBe('medium');
    expect(parseRisk('bad')).toBeNull();
  });
});
