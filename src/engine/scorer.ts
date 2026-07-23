import {
  AuditResult,
  FileAnalysis,
  Hotspot,
  Issue,
  IssueGroup,
  IssueType,
  ProjectMetrics,
  Risk,
  ScoreDeduction,
  ScoreExplanation,
  SubScores,
} from '../types';

/** Points of penalty contributed by one finding, before confidence weighting. */
const SEVERITY_WEIGHT: Record<Issue['severity'], number> = {
  high: 8,
  medium: 4,
  low: 1.5,
};

const SCORE_WEIGHTS: Record<keyof SubScores, number> = {
  dataIntegrity: 0.3,
  testReliability: 0.3,
  logicRobustness: 0.25,
  sideEffectSafety: 0.15,
};

/**
 * Penalty density (penalty points per 1 000 lines of code) at which a
 * sub-score lands on 50. Higher = more tolerant.
 *
 * Scores are computed from *density* rather than raw issue counts so that a
 * 200-file project is not automatically worse than a 5-file one, and they decay
 * smoothly instead of hitting a cap: with the previous fixed caps almost every
 * real project bottomed out at the same number, so the score could not tell a
 * struggling codebase from a catastrophic one — and fixing issues often moved
 * nothing at all.
 */
const HALF_PENALTY: Record<keyof SubScores, number> = {
  dataIntegrity: 30,
  testReliability: 30,
  logicRobustness: 45,
  sideEffectSafety: 22,
};

const CATEGORY_TYPES: Record<keyof SubScores, IssueType[]> = {
  dataIntegrity: ['hardcoded-data', 'hallucination-pattern', 'secret-risk', 'config-risk'],
  testReliability: [
    'fake-test',
    'weak-assertion',
    'no-assertion',
    'empty-test',
    'missing-test-coverage',
  ],
  logicRobustness: [
    'dead-logic',
    'constant-condition',
    'fragile-function',
    'high-complexity',
    'missing-error-handling',
    'unguarded-input',
    'dependency-risk',
    'duplicate-logic',
    'unused-parameter',
    'constant-output',
  ],
  sideEffectSafety: ['side-effect', 'secret-risk'],
};

export interface ScoreContext {
  /** Source surfaces with no matching test file (uncapped project-analyzer count) */
  sourceFilesWithoutTests?: number;
  /** Test files discovered outside the scanned path */
  externalTestFiles?: number;
}

interface ScoreCalc {
  subScores: SubScores;
  explanation: ScoreExplanation;
}

function penaltyOf(issues: Issue[]): number {
  return issues.reduce(
    (total, issue) =>
      total + SEVERITY_WEIGHT[issue.severity] * Math.min(1, Math.max(0, issue.confidence)),
    0
  );
}

/** Smooth, monotonic decay: every fixed finding always moves the score. */
function densityScore(penalty: number, kloc: number, half: number): number {
  const density = penalty / Math.max(kloc, 0.3);
  return Math.round(100 * (half / (half + density)));
}

function calcSubScores(issues: Issue[], files: FileAnalysis[], context: ScoreContext): ScoreCalc {
  const deductions: ScoreDeduction[] = [];
  const notes: string[] = [
    'Sub-scores decay smoothly with issue density (penalty points per 1 000 lines of code), weighted by severity and per-finding confidence.',
    'Overall score is a weighted average: Data Integrity 30%, Test Reliability 30%, Logic Robustness 25%, Side-Effect Safety 15%.',
  ];

  const totalLines = files.reduce((sum, file) => sum + file.linesOfCode, 0);
  const kloc = totalLines / 1000;
  const testFileCount = files.filter((f) => f.isTest).length + (context.externalTestFiles ?? 0);
  const sourceFileCount = files.filter((f) => !f.isTest).length;

  const byCategory = {} as Record<keyof SubScores, Issue[]>;
  for (const category of Object.keys(CATEGORY_TYPES) as (keyof SubScores)[]) {
    const types = new Set(CATEGORY_TYPES[category]);
    byCategory[category] = issues.filter((issue) => types.has(issue.type));
  }

  const subScores = {} as SubScores;
  for (const category of Object.keys(CATEGORY_TYPES) as (keyof SubScores)[]) {
    const relevant = byCategory[category];
    subScores[category] = densityScore(penaltyOf(relevant), kloc, HALF_PENALTY[category]);
  }

  // Test reliability has a structural component that density cannot express:
  // a project with no tests at all is not "low density", it is unprotected.
  const untestedSurfaces = context.sourceFilesWithoutTests ?? 0;
  if (sourceFileCount > 0 && testFileCount === 0) {
    subScores.testReliability = Math.min(subScores.testReliability, 30);
    notes.push('No test files were found, so Test Reliability is capped at 30.');
  } else if (sourceFileCount > 0 && untestedSurfaces > 0) {
    const untestedRatio = Math.min(1, untestedSurfaces / sourceFileCount);
    const coverageCap = Math.round(100 - 45 * untestedRatio);
    subScores.testReliability = Math.min(subScores.testReliability, coverageCap);
    notes.push(
      `${untestedSurfaces} of ${sourceFileCount} source files have no matching test, capping Test Reliability at ${coverageCap}.`
    );
  }

  const reasons: Record<keyof SubScores, string> = {
    dataIntegrity: `${byCategory.dataIntegrity.length} hardcoded, placeholder, secret, or config findings reduce confidence in real data flow.`,
    testReliability:
      testFileCount === 0
        ? 'No test files were found, so source behavior has no local regression safety net.'
        : `${byCategory.testReliability.length} weak, fake, or missing test coverage findings reduce regression confidence.`,
    logicRobustness: `${byCategory.logicRobustness.length} complexity, error-handling, dependency, duplicate, or dead-logic findings make behavior harder to trust.`,
    sideEffectSafety: `${byCategory.sideEffectSafety.length} side-effect or secret findings can leak state across runtime boundaries.`,
  };

  for (const category of Object.keys(CATEGORY_TYPES) as (keyof SubScores)[]) {
    const points = 100 - subScores[category];
    if (points > 0) {
      deductions.push({ score: category, points, reason: reasons[category] });
    }
  }

  return {
    subScores,
    explanation: { weights: SCORE_WEIGHTS, deductions, notes },
  };
}

function toRisk(score: number): Risk {
  if (score >= 75) return 'low';
  if (score >= 45) return 'medium';
  return 'high';
}

function buildRecommendations(issues: Issue[]): string[] {
  const recs = new Set<string>();
  const types = new Set(issues.map((i) => i.type));

  if (types.has('hardcoded-data')) {
    recs.add(
      'Replace static/mock return values with real data sources or proper dependency injection.'
    );
  }
  if (types.has('hallucination-pattern')) {
    recs.add(
      'Remove placeholder data (user1/user2, test@example.com, sequential IDs) — use realistic fixtures or a seeding library.'
    );
  }
  if (types.has('dead-logic') || types.has('constant-condition')) {
    recs.add(
      'Remove dead branches (if(true), if(false), constant ternaries) — they indicate incomplete or AI-generated scaffolding.'
    );
  }
  if (types.has('fake-test') || types.has('weak-assertion') || types.has('no-assertion')) {
    recs.add(
      'Strengthen tests: avoid trivial assertions like expect(true).toBe(true) and ensure every test has meaningful assertions.'
    );
  }
  if (types.has('empty-test')) {
    recs.add(
      'Complete empty test bodies — empty it() / test() blocks provide false coverage confidence.'
    );
  }
  if (types.has('side-effect')) {
    recs.add(
      'Avoid mutating global state (window/global assignments) inside utility functions; prefer pure functions.'
    );
  }
  if (types.has('fragile-function')) {
    recs.add(
      'Add input validation and edge-case handling to functions that appear to work only for specific inputs.'
    );
  }
  if (types.has('high-complexity')) {
    recs.add(
      'Split high-complexity functions and add path-focused tests around branch-heavy code.'
    );
  }
  if (types.has('missing-error-handling')) {
    recs.add('Add explicit error handling around JSON parsing, I/O, network, and database calls.');
  }
  if (types.has('unguarded-input')) {
    recs.add('Validate public function inputs before calling string/array methods on them.');
  }
  if (types.has('secret-risk')) {
    recs.add(
      'Move secrets and query construction risks behind environment config, secret storage, or parameterized APIs.'
    );
  }
  if (types.has('dependency-risk')) {
    recs.add(
      'Review dependency cycles and high fan-in files; legacy systems are easier to change when dependencies remain acyclic and visible.'
    );
  }
  if (types.has('duplicate-logic')) {
    recs.add(
      'Extract duplicated logic or document intentional duplication to avoid copy-paste bug drift.'
    );
  }
  if (types.has('missing-test-coverage')) {
    recs.add(
      'Add tests for exported modules and multi-function source files; current test coverage is structurally thin.'
    );
  }
  if (types.has('config-risk')) {
    recs.add(
      'Review production configuration defaults such as permissive CORS, localhost URLs, and fallback credentials.'
    );
  }
  if (types.has('unused-parameter') || types.has('constant-output')) {
    recs.add(
      'Review exported function contracts: unused inputs and constant outputs often reveal generated logic that never became real behavior.'
    );
  }

  if (recs.size === 0) {
    recs.add(
      'No critical issues detected. Continue with manual code review for domain-specific concerns.'
    );
  }

  return Array.from(recs);
}

export function computeResult(
  projectPath: string,
  files: FileAnalysis[],
  intelligence?: {
    activeIssues: Issue[];
    suppressedIssues: Issue[];
    issueGroups: IssueGroup[];
    priorityGroups: IssueGroup[];
    hotspots: Hotspot[];
  },
  context: ScoreContext & {
    duplicateBlocks?: number;
    dependencyEdges?: number;
    notes?: string[];
  } = {}
): AuditResult {
  const allIssues = intelligence?.activeIssues ?? files.flatMap((f) => f.issues);
  const suppressedIssues = intelligence?.suppressedIssues ?? [];
  const scoreCalc = calcSubScores(allIssues, files, context);
  const subScores = scoreCalc.subScores;

  const metrics: ProjectMetrics = {
    totalLinesOfCode: files.reduce((sum, file) => sum + file.linesOfCode, 0),
    filesWithIssues: files.filter((file) => file.issues.length > 0).length,
    // Project-analyzer counts are authoritative: the issue list is capped for
    // readability, so counting issues under-reports on large projects.
    sourceFilesWithoutTests:
      context.sourceFilesWithoutTests ??
      allIssues.filter((issue) => issue.type === 'missing-test-coverage').length,
    dependencyEdges:
      context.dependencyEdges ??
      files.reduce(
        (sum, file) => sum + (file.imports?.filter((i) => i.startsWith('.')).length ?? 0),
        0
      ),
    duplicateBlocks:
      context.duplicateBlocks ??
      allIssues.filter((issue) => issue.type === 'duplicate-logic').length,
    externalTestFiles: context.externalTestFiles,
  };

  const score = Math.round(
    subScores.dataIntegrity * SCORE_WEIGHTS.dataIntegrity +
      subScores.testReliability * SCORE_WEIGHTS.testReliability +
      subScores.logicRobustness * SCORE_WEIGHTS.logicRobustness +
      subScores.sideEffectSafety * SCORE_WEIGHTS.sideEffectSafety
  );

  const summary = {
    totalFiles: files.length,
    totalIssues: allIssues.length,
    highSeverity: allIssues.filter((i) => i.severity === 'high').length,
    mediumSeverity: allIssues.filter((i) => i.severity === 'medium').length,
    lowSeverity: allIssues.filter((i) => i.severity === 'low').length,
    testFiles: files.filter((f) => f.isTest).length,
    sourceFiles: files.filter((f) => !f.isTest).length,
    suppressedIssues: suppressedIssues.length,
  };

  return {
    projectPath,
    timestamp: new Date().toISOString(),
    score,
    risk: toRisk(score),
    subScores,
    scoreExplanation: scoreCalc.explanation,
    metrics,
    files,
    issues: allIssues,
    suppressedIssues,
    issueGroups: intelligence?.issueGroups ?? [],
    priorityGroups: intelligence?.priorityGroups ?? [],
    hotspots: intelligence?.hotspots ?? [],
    summary,
    recommendations: buildRecommendations(allIssues),
    notes: context.notes ?? [],
  };
}
