import { Issue, AuditResult, SubScores, Risk, FileAnalysis } from '../types';

interface DeductionConfig {
  high: number;
  medium: number;
  low: number;
}

// Max total deduction per severity across ALL issues (prevents score going < 0 unfairly)
const MAX_DEDUCTION = 100;

// Points deducted per issue (scaled by confidence)
const SEVERITY_WEIGHT: DeductionConfig = {
  high:   8,
  medium: 4,
  low:    1.5,
};

/**
 * Calculate sub-scores based on issue categories.
 * Each sub-score starts at 100 and is penalised by relevant issues.
 */
function calcSubScores(issues: Issue[]): SubScores {
  const deduct = (relevant: Issue[], maxPenalty: number): number => {
    let penalty = 0;
    for (const issue of relevant) {
      penalty += SEVERITY_WEIGHT[issue.severity] * issue.confidence;
    }
    return Math.max(0, Math.min(100, Math.round(100 - Math.min(penalty, maxPenalty))));
  };

  const dataIssues = issues.filter(i =>
    i.type === 'hardcoded-data' || i.type === 'hallucination-pattern');

  const testIssues = issues.filter(i =>
    i.type === 'fake-test' || i.type === 'weak-assertion' ||
    i.type === 'no-assertion' || i.type === 'empty-test');

  const logicIssues = issues.filter(i =>
    i.type === 'dead-logic' || i.type === 'constant-condition' ||
    i.type === 'fragile-function');

  const sideEffectIssues = issues.filter(i =>
    i.type === 'side-effect');

  return {
    dataIntegrity:    deduct(dataIssues,      60),
    testReliability:  deduct(testIssues,      70),
    logicRobustness:  deduct(logicIssues,     50),
    sideEffectSafety: deduct(sideEffectIssues, 40),
  };
}

function toRisk(score: number): Risk {
  if (score >= 75) return 'low';
  if (score >= 45) return 'medium';
  return 'high';
}

function buildRecommendations(issues: Issue[]): string[] {
  const recs = new Set<string>();
  const types = new Set(issues.map(i => i.type));

  if (types.has('hardcoded-data')) {
    recs.add('Replace static/mock return values with real data sources or proper dependency injection.');
  }
  if (types.has('hallucination-pattern')) {
    recs.add('Remove placeholder data (user1/user2, test@example.com, sequential IDs) — use realistic fixtures or a seeding library.');
  }
  if (types.has('dead-logic') || types.has('constant-condition')) {
    recs.add('Remove dead branches (if(true), if(false), constant ternaries) — they indicate incomplete or AI-generated scaffolding.');
  }
  if (types.has('fake-test') || types.has('weak-assertion') || types.has('no-assertion')) {
    recs.add('Strengthen tests: avoid trivial assertions like expect(true).toBe(true) and ensure every test has meaningful assertions.');
  }
  if (types.has('empty-test')) {
    recs.add('Complete empty test bodies — empty it() / test() blocks provide false coverage confidence.');
  }
  if (types.has('side-effect')) {
    recs.add('Avoid mutating global state (window/global assignments) inside utility functions; prefer pure functions.');
  }
  if (types.has('fragile-function')) {
    recs.add('Add input validation and edge-case handling to functions that appear to work only for specific inputs.');
  }

  if (recs.size === 0) {
    recs.add('No critical issues detected. Continue with manual code review for domain-specific concerns.');
  }

  return Array.from(recs);
}

export function computeResult(
  projectPath: string,
  files: FileAnalysis[],
): AuditResult {
  const allIssues = files.flatMap(f => f.issues);
  const subScores = calcSubScores(allIssues);

  // Overall score = weighted average of sub-scores
  const score = Math.round(
    subScores.dataIntegrity    * 0.30 +
    subScores.testReliability  * 0.30 +
    subScores.logicRobustness  * 0.25 +
    subScores.sideEffectSafety * 0.15,
  );

  const summary = {
    totalFiles:     files.length,
    totalIssues:    allIssues.length,
    highSeverity:   allIssues.filter(i => i.severity === 'high').length,
    mediumSeverity: allIssues.filter(i => i.severity === 'medium').length,
    lowSeverity:    allIssues.filter(i => i.severity === 'low').length,
    testFiles:      files.filter(f => f.isTest).length,
    sourceFiles:    files.filter(f => !f.isTest).length,
  };

  return {
    projectPath,
    timestamp: new Date().toISOString(),
    score,
    risk: toRisk(score),
    subScores,
    files,
    issues: allIssues,
    summary,
    recommendations: buildRecommendations(allIssues),
  };
}
