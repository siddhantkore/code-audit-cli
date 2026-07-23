// ─────────────────────────────────────────────
//  code-audit · shared types
// ─────────────────────────────────────────────

export type Severity = 'low' | 'medium' | 'high';
export type Risk = 'low' | 'medium' | 'high';

export type IssueType =
  | 'hardcoded-data'
  | 'hallucination-pattern'
  | 'dead-logic'
  | 'side-effect'
  | 'fake-test'
  | 'weak-assertion'
  | 'no-assertion'
  | 'empty-test'
  | 'constant-condition'
  | 'fragile-function'
  | 'high-complexity'
  | 'missing-error-handling'
  | 'unguarded-input'
  | 'secret-risk'
  | 'dependency-risk'
  | 'duplicate-logic'
  | 'missing-test-coverage'
  | 'config-risk'
  | 'unused-parameter'
  | 'constant-output';

export interface Issue {
  /** Category of the detected problem */
  type: IssueType;
  /** Stable rule identifier, e.g. `side-effect/console-call` */
  ruleId?: string;
  /** How severe the problem is */
  severity: Severity;
  /** Absolute path to the source file */
  file: string;
  /** 1-based line number */
  line: number;
  column?: number;
  /** Human-readable explanation */
  description: string;
  /** 0–1 how confident we are this is a real issue */
  confidence: number;
  /** Stable priority rank, SARIF-style: 0 lowest, 100 highest */
  rank?: number;
  /** Why this issue matters in the scanned project */
  impact?: string;
  /** Specific recommendation for this issue */
  recommendation?: string;
  /** Human-readable confidence explanation */
  confidenceReason?: string;
  /** Stable fingerprint for suppression/grouping across runs */
  fingerprint?: string;
  /** Suppression source when ignored */
  suppressedBy?: 'inline' | 'config' | 'cli' | 'context';
  /** Why calibration changed or dropped this finding */
  calibrationReason?: string;
  /** Short code excerpt for context */
  snippet?: string;
}

export interface IssueGroup {
  id: string;
  title: string;
  type: IssueType;
  severity: Severity;
  rank: number;
  count: number;
  files: string[];
  representative: Issue;
  impact: string;
  recommendation: string;
  issueIndexes: number[];
}

export interface Hotspot {
  file: string;
  relativePath: string;
  rank: number;
  issueCount: number;
  highSeverity: number;
  reasons: string[];
}

export interface FileAnalysis {
  file: string;
  relativePath: string;
  issues: Issue[];
  isTest: boolean;
  linesOfCode: number;
  imports?: string[];
  exports?: string[];
  functions?: string[];
}

export interface ProjectMetrics {
  totalLinesOfCode: number;
  filesWithIssues: number;
  /** Source surfaces with no matching test file (full count, not capped by reporting limits) */
  sourceFilesWithoutTests: number;
  dependencyEdges: number;
  duplicateBlocks: number;
  /** Test files found outside the scanned path (e.g. `tests/` when scanning `src/`) */
  externalTestFiles?: number;
}

export interface SubScores {
  /** How real / dynamic the data appears to be  (0-100) */
  dataIntegrity: number;
  /** How trustworthy the tests are              (0-100) */
  testReliability: number;
  /** How robust branches and logic are          (0-100) */
  logicRobustness: number;
  /** How free of hidden mutations the code is   (0-100) */
  sideEffectSafety: number;
}

export interface ScoreDeduction {
  score: keyof SubScores | 'overall';
  points: number;
  reason: string;
}

export interface ScoreExplanation {
  weights: Record<keyof SubScores, number>;
  deductions: ScoreDeduction[];
  notes: string[];
}

export interface AuditSummary {
  totalFiles: number;
  totalIssues: number;
  highSeverity: number;
  mediumSeverity: number;
  lowSeverity: number;
  testFiles: number;
  sourceFiles: number;
  suppressedIssues: number;
}

export interface AuditResult {
  projectPath: string;
  timestamp: string;
  score: number;
  risk: Risk;
  subScores: SubScores;
  scoreExplanation: ScoreExplanation;
  metrics: ProjectMetrics;
  files: FileAnalysis[];
  issues: Issue[];
  suppressedIssues: Issue[];
  issueGroups: IssueGroup[];
  priorityGroups: IssueGroup[];
  hotspots: Hotspot[];
  summary: AuditSummary;
  recommendations: string[];
  /** Scan-level warnings, e.g. tests living outside the scanned path */
  notes: string[];
}

export interface ScanOptions {
  path: string;
  /** Comma-separated list of output formats, e.g. "cli,json,html" */
  output?: string;
  /** Directory to write json/html reports into */
  outputDir?: string;
  verbose?: boolean;
  ignore?: string[];
  ignoreRules?: string[];
  configPath?: string;
  /** Report every finding without file-role calibration (no context filtering) */
  strict?: boolean;
}
