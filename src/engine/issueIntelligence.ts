import * as path from 'path';
import { createHash } from 'crypto';
import {
  FileAnalysis,
  Hotspot,
  Issue,
  IssueGroup,
  IssueType,
  Severity,
} from '../types';
import { AuditConfig } from './config';

interface IntelligenceOptions {
  projectPath: string;
  files: FileAnalysis[];
  sources: Map<string, string>;
  config: AuditConfig;
  cliIgnoreRules: string[];
}

interface IntelligenceResult {
  activeIssues: Issue[];
  suppressedIssues: Issue[];
  issueGroups: IssueGroup[];
  priorityGroups: IssueGroup[];
  hotspots: Hotspot[];
}

interface RuleProfile {
  confidence: number;
  rank: number;
  confidenceReason: string;
  impact: string;
  recommendation: string;
}

const RULE_PROFILES: Record<IssueType, RuleProfile> = {
  'secret-risk': {
    confidence: 0.90,
    rank: 96,
    confidenceReason: 'High-confidence pattern: credential-like names or injection-prone query construction are visible in source.',
    impact: 'Secrets and injection-prone calls can expose data, change production state, or make a local utility dangerous once wired to user input.',
    recommendation: 'Move secrets into managed configuration and use parameterized APIs for data access.',
  },
  'side-effect': {
    confidence: 0.88,
    rank: 88,
    confidenceReason: 'Direct mutation of a global/browser/runtime object is visible in the AST.',
    impact: 'Hidden state changes can leak across requests, screens, or tests and produce non-deterministic behavior.',
    recommendation: 'Isolate state behind dependency injection, framework state, or test mocking utilities.',
  },
  'empty-test': {
    confidence: 0.98,
    rank: 86,
    confidenceReason: 'The test callback is empty or missing, so this result is directly observable.',
    impact: 'The suite can report success while no product behavior is protected from regressions.',
    recommendation: 'Replace pending/empty tests with assertions that exercise the real branch or remove misleading tests.',
  },
  'fake-test': {
    confidence: 0.98,
    rank: 84,
    confidenceReason: 'The assertion compares constants or asserts true, so it cannot fail because of application logic.',
    impact: 'False test confidence lets broken generated code pass review and deployment checks.',
    recommendation: 'Assert real outputs, thrown errors, side effects, or rendered state from the unit under test.',
  },
  'no-assertion': {
    confidence: 0.92,
    rank: 82,
    confidenceReason: 'A test body exists but no known assertion API is called.',
    impact: 'The test may only check that code does not crash, which is weak regression protection.',
    recommendation: 'Add meaningful assertions or mark the test as an intentional smoke test.',
  },
  'missing-test-coverage': {
    confidence: 0.86,
    rank: 78,
    confidenceReason: 'No nearby or importing test file was found for an exported or multi-function source surface.',
    impact: 'Changes in this file can regress without a local safety net; this is especially risky for generated code.',
    recommendation: 'Add focused tests around exported functions, controller paths, and UI branches.',
  },
  'missing-error-handling': {
    confidence: 0.75,
    rank: 72,
    confidenceReason: 'The call shape is risky, but static analysis cannot always prove the caller handles the rejection.',
    impact: 'Malformed input, network failures, or database errors can become crashes, blank UI states, or silent data loss.',
    recommendation: 'Add try/catch, .catch(), error boundaries, or route-level error propagation as appropriate.',
  },
  'high-complexity': {
    confidence: 0.80,
    rank: 70,
    confidenceReason: 'Branch count and nesting depth are structural metrics, not intent guesses.',
    impact: 'Many paths in one function make edge cases harder to test and future changes easier to break.',
    recommendation: 'Split independent branches, extract pure helpers, and add tests for the highest-risk paths.',
  },
  'dependency-risk': {
    confidence: 0.80,
    rank: 68,
    confidenceReason: 'Imports and relative dependency edges are directly observed from the project graph.',
    impact: 'Tightly coupled or cyclic files make legacy-style changes harder because small edits can ripple widely.',
    recommendation: 'Break cycles and move shared code into stable lower-level modules.',
  },
  'dead-logic': {
    confidence: 0.94,
    rank: 66,
    confidenceReason: 'The condition or unreachable statement is syntactically constant.',
    impact: 'Dead branches often hide unfinished generated scaffolding or tests that never exercise the intended path.',
    recommendation: 'Remove unreachable branches or replace constants with real feature/config checks.',
  },
  'constant-condition': {
    confidence: 0.92,
    rank: 64,
    confidenceReason: 'The condition is a literal value, so the branch decision does not vary at runtime.',
    impact: 'Only one behavior path is reachable, which can mask incomplete implementation.',
    recommendation: 'Replace literal conditions with real state checks or delete unreachable code.',
  },
  'unguarded-input': {
    confidence: 0.70,
    rank: 60,
    confidenceReason: 'A parameter is used with a risky method and no obvious guard was found in the same function.',
    impact: 'Null, undefined, or wrong-shaped inputs can crash the function outside the happy path.',
    recommendation: 'Validate inputs at public boundaries or provide safe defaults before method calls.',
  },
  'hardcoded-data': {
    confidence: 0.90,
    rank: 58,
    confidenceReason: 'Literal data is directly embedded in source; context determines whether it is risky mock data or harmless configuration.',
    impact: 'Hardcoded domain records and static return values can make generated applications look complete without real data flow.',
    recommendation: 'Use seed files, fixtures, configuration, dependency injection, or real data sources depending on intent.',
  },
  'hallucination-pattern': {
    confidence: 0.84,
    rank: 56,
    confidenceReason: 'The value matches known placeholder, localhost, sequential, or synthetic data patterns.',
    impact: 'Placeholder values can leak into demos or production and make the system appear more integrated than it is.',
    recommendation: 'Move local defaults to config and replace fake datasets with realistic fixtures or live sources.',
  },
  'duplicate-logic': {
    confidence: 0.76,
    rank: 54,
    confidenceReason: 'A repeated normalized source block was found in multiple files.',
    impact: 'Copied logic drifts over time, causing one branch of behavior to be fixed while another remains broken.',
    recommendation: 'Extract shared helpers for true duplication or document intentional UI/layout repetition.',
  },
  'weak-assertion': {
    confidence: 0.82,
    rank: 52,
    confidenceReason: 'The assertion is structurally weak, though it may still be useful in a narrow smoke-test context.',
    impact: 'Weak assertions reduce the chance that regressions are caught before review.',
    recommendation: 'Assert behavior-specific values instead of generic truthiness or literal expectations.',
  },
  'config-risk': {
    confidence: 0.80,
    rank: 50,
    confidenceReason: 'A risky default configuration value is visible in source.',
    impact: 'Development defaults such as permissive CORS or localhost URLs can become deployment mistakes.',
    recommendation: 'Require explicit production configuration and fail fast when required values are missing.',
  },
  'fragile-function': {
    confidence: 0.72,
    rank: 48,
    confidenceReason: 'The function shape suggests narrow input handling; deeper runtime proof is not available.',
    impact: 'The function may work only for the generated demo case and fail for real user inputs.',
    recommendation: 'Add boundary tests and explicit validation for null, empty, malformed, and large inputs.',
  },
  'unused-parameter': {
    confidence: 0.76,
    rank: 46,
    confidenceReason: 'A declared parameter has no identifier reads inside the function body.',
    impact: 'Unused inputs suggest the function contract and implementation have drifted, or generated code accepted data it never uses.',
    recommendation: 'Remove unused parameters, prefix intentionally unused callback parameters with _, or implement the missing behavior.',
  },
  'constant-output': {
    confidence: 0.82,
    rank: 50,
    confidenceReason: 'Every observed return path returns a literal, empty array, or empty object.',
    impact: 'Callers may believe the function depends on inputs while it actually returns the same value for all cases.',
    recommendation: 'Confirm this is intentional; otherwise wire the function to real inputs or data sources and add edge-case tests.',
  },
};

const GROUP_TITLES: Record<IssueType, string> = {
  'secret-risk': 'Security-Sensitive Code',
  'side-effect': 'Hidden Side Effects',
  'empty-test': 'Empty or Pending Tests',
  'fake-test': 'Fake Tests',
  'no-assertion': 'Tests Without Assertions',
  'missing-test-coverage': 'Untested Source Surface',
  'missing-error-handling': 'Missing Error Handling',
  'high-complexity': 'High Complexity Hot Paths',
  'dependency-risk': 'Dependency Structure Risk',
  'dead-logic': 'Dead Logic',
  'constant-condition': 'Constant Conditions',
  'unguarded-input': 'Unguarded Input Usage',
  'hardcoded-data': 'Hardcoded or Mock Data',
  'hallucination-pattern': 'Placeholder or Synthetic Data',
  'duplicate-logic': 'Duplicate Logic',
  'weak-assertion': 'Weak Assertions',
  'config-risk': 'Risky Configuration Defaults',
  'fragile-function': 'Fragile Functions',
  'unused-parameter': 'Unused Parameters',
  'constant-output': 'Constant Function Output',
};

function stableHash(value: string): string {
  return createHash('sha1').update(value).digest('hex').slice(0, 12);
}

function relative(projectPath: string, file: string): string {
  return file.replace(projectPath, '').replace(/^[\\/]/, '');
}

function lineHasIgnore(line: string, rule: IssueType): boolean {
  const marker = line.match(/code-audit-ignore-(next-line|line)(?::\s*([a-z0-9-_*,\s]+))?/i);
  if (!marker) return false;
  const rules = marker[2]?.split(',').map(v => v.trim()).filter(Boolean) ?? [];
  return rules.length === 0 || rules.includes('*') || rules.includes(rule);
}

function isInlineSuppressed(issue: Issue, source: string): boolean {
  if (/code-audit-ignore-file/i.test(source)) return true;
  const lines = source.split('\n');
  const current = lines[issue.line - 1] ?? '';
  const previous = lines[issue.line - 2] ?? '';
  return lineHasIgnore(current, issue.type) || lineHasIgnore(previous, issue.type);
}

function globish(pattern: string, value: string): boolean {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`).test(value);
}

function isConfigSuppressed(issue: Issue, projectPath: string, config: AuditConfig): boolean {
  const rel = relative(projectPath, issue.file);
  return Boolean(
    config.ignoreTypes?.includes(issue.type) ||
    config.ignoreRules?.includes(issue.type) ||
    config.ignoreFingerprints?.includes(issue.fingerprint ?? '') ||
    config.ignoreFiles?.some(pattern => globish(pattern, rel)),
  );
}

function looksLikeConfigList(issue: Issue): boolean {
  const text = `${issue.description} ${issue.snippet ?? ''}`.toLowerCase();
  return (
    issue.type === 'hardcoded-data' &&
    /(extension|extensions|format|formats|mime|content-type|plugin|plugins|allowed|supported)/i.test(text)
  );
}

function adjustIssue(issue: Issue, projectPath: string): Issue {
  const profile = RULE_PROFILES[issue.type];
  const rel = relative(projectPath, issue.file);
  let severity = issue.severity;
  let rank = profile.rank;
  let confidence = profile.confidence;
  let impact = profile.impact;
  let recommendation = profile.recommendation;
  let confidenceReason = profile.confidenceReason;

  if (looksLikeConfigList(issue)) {
    severity = 'low';
    rank = 24;
    confidence = 0.62;
    impact = 'This looks more like a static configuration allowlist than fake application data, so it is low priority unless it controls production behavior.';
    recommendation = 'Keep small allowlists near configuration, or move them to a named config file if product teams change them often.';
    confidenceReason = 'Downgraded because the literal array appears to describe formats/plugins/extensions rather than domain records.';
  }

  if (issue.type === 'missing-test-coverage' && /eslint\.config|vite\.config|tailwind\.config|postcss\.config/.test(rel)) {
    severity = 'low';
    rank = 22;
    confidence = 0.60;
    impact = 'Configuration files usually need smoke/integration coverage more than one-to-one unit tests.';
    recommendation = 'Cover this indirectly through build or integration checks unless the config contains custom logic.';
    confidenceReason = 'Downgraded because the uncovered file is primarily tool configuration.';
  }

  if (issue.type === 'duplicate-logic' && /\.(jsx|tsx)$/.test(issue.file) && /<(ResponsiveContainer|CartesianGrid|BarChart|LineChart|PieChart|div)/.test(issue.snippet ?? '')) {
    severity = 'low';
    rank = 28;
    confidence = 0.58;
    impact = 'Repeated JSX layout may be intentional visual consistency, but copy-paste can still drift in chart behavior.';
    recommendation = 'Extract a shared chart shell only if the repeated block carries behavior, not just styling.';
    confidenceReason = 'Downgraded because the duplicate block appears to be UI/chart scaffolding.';
  }

  if (issue.type === 'missing-error-handling' && /return request\(/.test(issue.snippet ?? '')) {
    confidence = 0.62;
    confidenceReason = 'Lower confidence because a shared request wrapper may centralize error handling outside this call site.';
  }

  if (issue.type === 'side-effect' && /test|spec|__tests__/.test(rel)) {
    rank = Math.max(rank, 82);
    impact = 'Global mutation inside tests can pollute later tests and create order-dependent failures.';
    recommendation = 'Use framework mocks/spies and restore them after each test instead of assigning globals directly.';
  }

  return {
    ...issue,
    severity,
    confidence,
    rank,
    impact,
    recommendation,
    confidenceReason,
    fingerprint: issue.fingerprint ?? stableHash(`${issue.type}:${rel}:${issue.line}:${issue.description}`),
  };
}

function severityWeight(severity: Severity): number {
  if (severity === 'high') return 30;
  if (severity === 'medium') return 15;
  return 5;
}

function buildGroupId(issue: Issue, projectPath: string): string {
  const rel = relative(projectPath, issue.file);
  const area = rel.split(/[\\/]/).slice(0, 2).join('/');
  if (issue.type === 'side-effect' && /test|spec|__tests__/.test(rel)) return 'side-effect:tests';
  if (issue.type === 'missing-test-coverage') return `missing-test-coverage:${area}`;
  if (issue.type === 'duplicate-logic') return `duplicate-logic:${area}`;
  return `${issue.type}:${area || 'project'}`;
}

function buildGroups(issues: Issue[], projectPath: string): IssueGroup[] {
  const buckets = new Map<string, Issue[]>();
  issues.forEach(issue => {
    const id = buildGroupId(issue, projectPath);
    buckets.set(id, [...(buckets.get(id) ?? []), issue]);
  });

  const groups: IssueGroup[] = [];
  for (const [id, groupIssues] of buckets.entries()) {
    const sorted = groupIssues.slice().sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0));
    const representative = sorted[0];
    const files = Array.from(new Set(sorted.map(issue => relative(projectPath, issue.file)))).sort();
    const rank = Math.min(100, Math.round(
      (representative.rank ?? 0) +
      Math.min(18, Math.log2(sorted.length + 1) * 5) +
      (files.length > 1 ? 5 : 0),
    ));
    groups.push({
      id,
      title: `${GROUP_TITLES[representative.type]} (${sorted.length} occurrence${sorted.length === 1 ? '' : 's'})`,
      type: representative.type,
      severity: representative.severity,
      rank,
      count: sorted.length,
      files: files.slice(0, 8),
      representative,
      impact: representative.impact ?? RULE_PROFILES[representative.type].impact,
      recommendation: representative.recommendation ?? RULE_PROFILES[representative.type].recommendation,
      issueIndexes: sorted.map(issue => issues.indexOf(issue)),
    });
  }

  return groups.sort((a, b) => b.rank - a.rank);
}

function buildHotspots(files: FileAnalysis[], projectPath: string): Hotspot[] {
  return files
    .filter(file => file.issues.length > 0)
    .map(file => {
      const highSeverity = file.issues.filter(issue => issue.severity === 'high').length;
      const mediumSeverity = file.issues.filter(issue => issue.severity === 'medium').length;
      const lowSeverity = file.issues.filter(issue => issue.severity === 'low').length;
      const topTypes = Array.from(new Set(
        file.issues
          .slice()
          .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0))
          .map(issue => GROUP_TITLES[issue.type]),
      )).slice(0, 3);
      const topRank = Math.max(...file.issues.map(issue => issue.rank ?? 0));
      const rank = Math.min(100, Math.round(
        highSeverity * 20 +
        mediumSeverity * 8 +
        lowSeverity * 3 +
        Math.min(20, file.issues.length * 2) +
        topRank / 5,
      ));
      return {
        file: file.file,
        relativePath: relative(projectPath, file.file),
        rank,
        issueCount: file.issues.length,
        highSeverity,
        reasons: topTypes,
      };
    })
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 10);
}

export function applyIssueIntelligence(options: IntelligenceOptions): IntelligenceResult {
  const suppressedIssues: Issue[] = [];
  const activeIssues: Issue[] = [];

  for (const file of options.files) {
    const source = options.sources.get(file.file) ?? '';
    const nextIssues: Issue[] = [];

    for (const rawIssue of file.issues) {
      const issue = adjustIssue(rawIssue, options.projectPath);
      let suppressedBy: Issue['suppressedBy'];

      if (isInlineSuppressed(issue, source)) suppressedBy = 'inline';
      else if (options.cliIgnoreRules.includes(issue.type)) suppressedBy = 'cli';
      else if (isConfigSuppressed(issue, options.projectPath, options.config)) suppressedBy = 'config';

      if (suppressedBy) {
        suppressedIssues.push({ ...issue, suppressedBy });
      } else {
        nextIssues.push(issue);
        activeIssues.push(issue);
      }
    }

    file.issues = nextIssues.sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0));
  }

  activeIssues.sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0));
  const issueGroups = buildGroups(activeIssues, options.projectPath);
  const priorityGroups = issueGroups.slice(0, 8);
  const hotspots = buildHotspots(options.files, options.projectPath);

  return {
    activeIssues,
    suppressedIssues,
    issueGroups,
    priorityGroups,
    hotspots,
  };
}
