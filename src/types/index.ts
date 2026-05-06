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
  | 'config-risk';

export interface Issue {
  /** Category of the detected problem */
  type: IssueType;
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
  /** Short code excerpt for context */
  snippet?: string;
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
  sourceFilesWithoutTests: number;
  dependencyEdges: number;
  duplicateBlocks: number;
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

export interface AuditSummary {
  totalFiles: number;
  totalIssues: number;
  highSeverity: number;
  mediumSeverity: number;
  lowSeverity: number;
  testFiles: number;
  sourceFiles: number;
}

export interface AuditResult {
  projectPath: string;
  timestamp: string;
  score: number;
  risk: Risk;
  subScores: SubScores;
  metrics: ProjectMetrics;
  files: FileAnalysis[];
  issues: Issue[];
  summary: AuditSummary;
  recommendations: string[];
}

export interface ScanOptions {
  path: string;
  /** Comma-separated list of output formats, e.g. "cli,json,html" */
  output?: string;
  /** Directory to write json/html reports into */
  outputDir?: string;
  verbose?: boolean;
  ignore?: string[];
}
