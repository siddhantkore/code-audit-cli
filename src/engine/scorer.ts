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
function calcSubScores(issues: Issue[], files: FileAnalysis[]): SubScores {
  const deduct = (relevant: Issue[], maxPenalty: number): number => {
    let penalty = 0;
    for (const issue of relevant) {
      penalty += SEVERITY_WEIGHT[issue.severity] * issue.confidence;
    }
    return Math.max(0, Math.min(100, Math.round(100 - Math.min(penalty, maxPenalty))));
  };

  const dataIssues = issues.filter(i =>
    i.type === 'hardcoded-data' || i.type === 'hallucination-pattern' ||
    i.type === 'secret-risk' || i.type === 'config-risk');

  const testIssues = issues.filter(i =>
    i.type === 'fake-test' || i.type === 'weak-assertion' ||
    i.type === 'no-assertion' || i.type === 'empty-test' ||
    i.type === 'missing-test-coverage');

  const logicIssues = issues.filter(i =>
    i.type === 'dead-logic' || i.type === 'constant-condition' ||
    i.type === 'fragile-function' || i.type === 'high-complexity' ||
    i.type === 'missing-error-handling' || i.type === 'unguarded-input' ||
    i.type === 'dependency-risk' || i.type === 'duplicate-logic');

  const sideEffectIssues = issues.filter(i =>
    i.type === 'side-effect' || i.type === 'secret-risk');

  const testFileCount = files.filter(f => f.isTest).length;
  const sourceFileCount = files.filter(f => !f.isTest).length;
  const missingTestIssues = testIssues.filter(i => i.type === 'missing-test-coverage');
  const noTestsPenalty = sourceFileCount > 0 && testFileCount === 0 ? 45 : 0;
  const sparseTestsPenalty = testFileCount > 0 && missingTestIssues.length > 0
    ? Math.min(35, missingTestIssues.length * 3)
    : 0;

  return {
    dataIntegrity:    deduct(dataIssues,      60),
    testReliability:  Math.max(0, deduct(testIssues, 70) - noTestsPenalty - sparseTestsPenalty),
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
  if (types.has('high-complexity')) {
    recs.add('Split high-complexity functions and add path-focused tests around branch-heavy code.');
  }
  if (types.has('missing-error-handling')) {
    recs.add('Add explicit error handling around JSON parsing, I/O, network, and database calls.');
  }
  if (types.has('unguarded-input')) {
    recs.add('Validate public function inputs before calling string/array methods on them.');
  }
  if (types.has('secret-risk')) {
    recs.add('Move secrets and query construction risks behind environment config, secret storage, or parameterized APIs.');
  }
  if (types.has('dependency-risk')) {
    recs.add('Review dependency cycles and high fan-in files; legacy systems are easier to change when dependencies remain acyclic and visible.');
  }
  if (types.has('duplicate-logic')) {
    recs.add('Extract duplicated logic or document intentional duplication to avoid copy-paste bug drift.');
  }
  if (types.has('missing-test-coverage')) {
    recs.add('Add tests for exported modules and multi-function source files; current test coverage is structurally thin.');
  }
  if (types.has('config-risk')) {
    recs.add('Review production configuration defaults such as permissive CORS, localhost URLs, and fallback credentials.');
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
  const subScores = calcSubScores(allIssues, files);
  const metrics = {
    totalLinesOfCode: files.reduce((sum, file) => sum + file.linesOfCode, 0),
    filesWithIssues: files.filter(file => file.issues.length > 0).length,
    sourceFilesWithoutTests: allIssues.filter(issue => issue.type === 'missing-test-coverage').length,
    dependencyEdges: files.reduce((sum, file) => sum + (file.imports?.filter(i => i.startsWith('.')).length ?? 0), 0),
    duplicateBlocks: allIssues.filter(issue => issue.type === 'duplicate-logic').length,
  };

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
    metrics,
    files,
    issues: allIssues,
    summary,
    recommendations: buildRecommendations(allIssues),
  };
}
