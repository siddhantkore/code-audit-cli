import { createHash } from 'crypto';
import { FileAnalysis, Hotspot, Issue, IssueGroup, Severity } from '../types';
import { AuditConfig } from './config';
import { FileContext, classifyFile, isConsoleExpected, isSampleDataExpected } from './fileContext';
import { toRelative } from './paths';
import { computeRank, groupTitle, resolveRule, severityCeiling } from './rules';

interface IntelligenceOptions {
  projectPath: string;
  files: FileAnalysis[];
  sources: Map<string, string>;
  config: AuditConfig;
  cliIgnoreRules: string[];
  /** Skip file-role calibration and report every raw finding. */
  strict?: boolean;
}

interface IntelligenceResult {
  activeIssues: Issue[];
  suppressedIssues: Issue[];
  issueGroups: IssueGroup[];
  priorityGroups: IssueGroup[];
  hotspots: Hotspot[];
}

/** A calibration decision for one finding. */
interface Calibration {
  severity?: Severity;
  /** Multiplier applied to the analyzer's own confidence. */
  confidenceFactor?: number;
  /** Absolute confidence override, for cases with a known calibrated value. */
  confidence?: number;
  impact?: string;
  recommendation?: string;
  confidenceReason?: string;
  /** Remove the finding: it is expected behavior for this kind of file. */
  drop?: boolean;
  reason: string;
}

function stableHash(value: string): string {
  return createHash('sha1').update(value).digest('hex').slice(0, 12);
}

function lineHasIgnore(line: string, rule: string, ruleId?: string): boolean {
  const marker = line.match(/code-audit-ignore-(next-line|line)(?::\s*([a-z0-9-_*,/\s]+))?/i);
  if (!marker) return false;
  const rules =
    marker[2]
      ?.split(',')
      .map((v) => v.trim())
      .filter(Boolean) ?? [];
  return (
    rules.length === 0 ||
    rules.includes('*') ||
    rules.includes(rule) ||
    (ruleId !== undefined && rules.includes(ruleId))
  );
}

/**
 * File-level opt-out. Only the first lines are inspected: scanning the whole
 * source meant any file that merely *mentioned* the marker (documentation,
 * this tool's own suppression code) silently disabled all of its findings.
 */
function hasFileIgnoreMarker(source: string): boolean {
  const head = source.split('\n', 20).join('\n');
  return /(^|\s)(\/\/|\/\*|\*|#)\s*code-audit-ignore-file\b/i.test(head);
}

function isInlineSuppressed(issue: Issue, source: string, lines: string[]): boolean {
  if (hasFileIgnoreMarker(source)) return true;
  const current = lines[issue.line - 1] ?? '';
  const previous = lines[issue.line - 2] ?? '';
  return (
    lineHasIgnore(current, issue.type, issue.ruleId) ||
    lineHasIgnore(previous, issue.type, issue.ruleId)
  );
}

function globish(pattern: string, value: string): boolean {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`).test(value);
}

function isConfigSuppressed(issue: Issue, relativePath: string, config: AuditConfig): boolean {
  const ignoredRules = [...(config.ignoreTypes ?? []), ...(config.ignoreRules ?? [])];
  return Boolean(
    ignoredRules.includes(issue.type) ||
    (issue.ruleId !== undefined && ignoredRules.includes(issue.ruleId)) ||
    config.ignoreFingerprints?.includes(issue.fingerprint ?? '') ||
    config.ignoreFiles?.some((pattern) => globish(pattern, relativePath))
  );
}

function looksLikeConfigList(issue: Issue): boolean {
  const text = `${issue.description} ${issue.snippet ?? ''}`.toLowerCase();
  return (
    issue.type === 'hardcoded-data' &&
    /(extension|extensions|format|formats|mime|content-type|plugin|plugins|allowed|supported)/i.test(
      text
    )
  );
}

/**
 * Decide how a raw finding should be reported in this particular file.
 *
 * Analyzers are deliberately mechanical and context-free — they report what the
 * AST contains. This is where the tool decides whether that pattern is actually
 * a problem *here*: `console.log` in a CLI reporter, mock records inside a
 * fixtures directory, or complexity in generated code are not defects.
 */
function calibrate(issue: Issue, relativePath: string, context: FileContext): Calibration | null {
  const ruleId = issue.ruleId ?? issue.type;

  if (context.isDeclaration && issue.type !== 'secret-risk') {
    return { drop: true, reason: 'Type declaration file contains no runtime behavior to audit.' };
  }

  if (
    context.isGenerated &&
    (issue.type === 'high-complexity' ||
      issue.type === 'duplicate-logic' ||
      issue.type === 'unused-parameter' ||
      issue.type === 'hardcoded-data' ||
      ruleId === 'side-effect/console-call')
  ) {
    return {
      drop: true,
      reason: 'Generated or vendored file: style and structure findings are not actionable here.',
    };
  }

  if (ruleId === 'side-effect/console-call' && isConsoleExpected(context)) {
    return {
      drop: true,
      reason: `Console output is the expected behavior of a ${context.label}.`,
    };
  }

  if (ruleId === 'side-effect/todo-comment') {
    return {
      severity: 'low',
      confidence: 0.5,
      reason: 'Comment markers are tracked as context, not as defects.',
      confidenceReason:
        'The marker text is present; whether it represents unfinished work is a project decision.',
    };
  }

  if (
    (issue.type === 'hardcoded-data' || issue.type === 'hallucination-pattern') &&
    isSampleDataExpected(context) &&
    ruleId !== 'hallucination-pattern/unresolved-import'
  ) {
    return {
      drop: true,
      reason: `Literal sample data is the purpose of a ${context.label}.`,
    };
  }

  if (looksLikeConfigList(issue)) {
    return {
      severity: 'low',
      confidence: 0.62,
      impact:
        'This looks more like a static configuration allowlist than fake application data, so it is low priority unless it controls production behavior.',
      recommendation:
        'Keep small allowlists near configuration, or move them to a named config file if product teams change them often.',
      confidenceReason:
        'Downgraded because the literal array appears to describe formats/plugins/extensions rather than domain records.',
      reason: 'Literal array looks like a configuration allowlist.',
    };
  }

  if (
    issue.type === 'missing-test-coverage' &&
    (context.role === 'config' || context.role === 'script' || context.role === 'cli')
  ) {
    return {
      severity: 'low',
      confidence: 0.6,
      impact:
        'Entrypoints, scripts, and configuration usually need smoke or integration coverage more than one-to-one unit tests.',
      recommendation:
        'Cover this indirectly through build, CLI, or integration checks unless it contains branching business logic.',
      confidenceReason: `Downgraded because the uncovered file is a ${context.label}.`,
      reason: `Uncovered file is a ${context.label}.`,
    };
  }

  if (
    issue.type === 'duplicate-logic' &&
    /\.(jsx|tsx)$/.test(issue.file) &&
    /<(ResponsiveContainer|CartesianGrid|BarChart|LineChart|PieChart|div)/.test(issue.snippet ?? '')
  ) {
    return {
      severity: 'low',
      confidence: 0.58,
      impact:
        'Repeated JSX layout may be intentional visual consistency, but copy-paste can still drift in chart behavior.',
      recommendation:
        'Extract a shared chart shell only if the repeated block carries behavior, not just styling.',
      confidenceReason:
        'Downgraded because the duplicate block appears to be UI/chart scaffolding.',
      reason: 'Duplicate block is UI scaffolding.',
    };
  }

  if (issue.type === 'missing-error-handling' && /return request\(/.test(issue.snippet ?? '')) {
    return {
      confidence: 0.62,
      confidenceReason:
        'Lower confidence because a shared request wrapper may centralize error handling outside this call site.',
      reason: 'Call is delegated to a shared request wrapper.',
    };
  }

  if (ruleId === 'dead-logic/missing-default' && /\.[cm]?tsx?$/.test(relativePath)) {
    return {
      confidenceFactor: 0.7,
      confidenceReason:
        'TypeScript switches over union types are frequently exhaustive without a default branch.',
      reason: 'Exhaustive union switches are common in TypeScript.',
    };
  }

  if (issue.type === 'side-effect' && context.role === 'test') {
    return {
      impact:
        'Global mutation inside tests can pollute later tests and create order-dependent failures.',
      recommendation:
        'Use framework mocks/spies and restore them after each test instead of assigning globals directly.',
      reason: 'Side effect occurs in test scaffolding.',
    };
  }

  return null;
}

function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(0.99, Math.max(0.05, Number(value.toFixed(2))));
}

interface AdjustedIssue {
  issue: Issue;
  dropped: boolean;
}

function adjustIssue(
  rawIssue: Issue,
  projectPath: string,
  context: FileContext,
  strict: boolean
): AdjustedIssue {
  const rule = resolveRule(rawIssue.type, rawIssue.ruleId);
  const relativePath = toRelative(projectPath, rawIssue.file);
  const calibration = calibrate(rawIssue, relativePath, context);

  const severity = calibration?.severity ?? rawIssue.severity;
  // The analyzer's confidence is the starting point: it knows how strong the
  // individual match was. Calibration only nudges it.
  const confidence = clampConfidence(
    calibration?.confidence ?? rawIssue.confidence * (calibration?.confidenceFactor ?? 1)
  );

  const issue: Issue = {
    ...rawIssue,
    ruleId: rule.id,
    severity,
    confidence,
    rank: computeRank(severity, confidence, rule.weight),
    impact: calibration?.impact ?? rawIssue.impact ?? rule.impact,
    recommendation: calibration?.recommendation ?? rawIssue.recommendation ?? rule.recommendation,
    confidenceReason:
      calibration?.confidenceReason ?? rawIssue.confidenceReason ?? rule.confidenceReason,
    calibrationReason: calibration?.reason,
    fingerprint: rawIssue.fingerprint ?? buildFingerprint(rule.id, relativePath, rawIssue),
  };

  return { issue, dropped: Boolean(calibration?.drop) && !strict };
}

/**
 * Fingerprints are keyed on the offending code rather than its line number so
 * that suppressions survive edits elsewhere in the file.
 */
function buildFingerprint(ruleId: string, relativePath: string, issue: Issue): string {
  const anchor = issue.snippet?.replace(/\s+/g, ' ').trim() || `line:${issue.line}`;
  return stableHash(`${ruleId}|${relativePath}|${anchor}`);
}

function buildGroupId(issue: Issue, relativePath: string): string {
  // Group by directory, not by file: `engine/scorer.ts` and `engine/facts.ts`
  // hitting the same rule are one piece of work, not two.
  const area = relativePath.split('/').slice(0, -1).slice(0, 2).join('/') || 'project';
  const ruleId = issue.ruleId ?? issue.type;
  return `${ruleId}:${area}`;
}

function buildGroups(issues: Issue[], projectPath: string): IssueGroup[] {
  const buckets = new Map<string, { issues: Issue[]; indexes: number[] }>();

  issues.forEach((issue, index) => {
    const id = buildGroupId(issue, toRelative(projectPath, issue.file));
    const bucket = buckets.get(id) ?? { issues: [], indexes: [] };
    bucket.issues.push(issue);
    bucket.indexes.push(index);
    buckets.set(id, bucket);
  });

  const groups: IssueGroup[] = [];
  for (const [id, bucket] of buckets.entries()) {
    const order = bucket.issues
      .map((issue, position) => ({ issue, index: bucket.indexes[position] }))
      .sort((a, b) => (b.issue.rank ?? 0) - (a.issue.rank ?? 0));
    const representative = order[0].issue;
    const files = Array.from(
      new Set(order.map((entry) => toRelative(projectPath, entry.issue.file)))
    ).sort();

    // Volume raises priority within a severity band but never across it: ten
    // console statements must not outrank one leaked credential.
    const volumeBonus = Math.min(12, Math.log2(order.length + 1) * 4) + (files.length > 1 ? 2 : 0);
    const rank = Math.min(
      severityCeiling(representative.severity),
      Math.round((representative.rank ?? 0) + volumeBonus)
    );

    const rule = resolveRule(representative.type, representative.ruleId);
    groups.push({
      id,
      title: `${groupTitle(representative.type)} (${order.length} occurrence${order.length === 1 ? '' : 's'})`,
      type: representative.type,
      severity: representative.severity,
      rank,
      count: order.length,
      files: files.slice(0, 8),
      representative,
      impact: representative.impact ?? rule.impact,
      recommendation: representative.recommendation ?? rule.recommendation,
      issueIndexes: order.map((entry) => entry.index),
    });
  }

  return groups.sort((a, b) => b.rank - a.rank || b.count - a.count);
}

function buildHotspots(files: FileAnalysis[], projectPath: string): Hotspot[] {
  return files
    .filter((file) => file.issues.length > 0)
    .map((file) => {
      const highSeverity = file.issues.filter((issue) => issue.severity === 'high').length;
      const mediumSeverity = file.issues.filter((issue) => issue.severity === 'medium').length;
      const lowSeverity = file.issues.filter((issue) => issue.severity === 'low').length;
      const topTypes = Array.from(
        new Set(
          file.issues
            .slice()
            .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0))
            .map((issue) => groupTitle(issue.type))
        )
      ).slice(0, 3);
      const topRank = Math.max(...file.issues.map((issue) => issue.rank ?? 0));
      const rank = Math.min(
        100,
        Math.round(
          highSeverity * 20 +
            mediumSeverity * 8 +
            lowSeverity * 3 +
            Math.min(20, file.issues.length * 2) +
            topRank / 5
        )
      );
      return {
        file: file.file,
        relativePath: toRelative(projectPath, file.file),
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
  const strict = options.strict ?? false;

  for (const file of options.files) {
    const source = options.sources.get(file.file) ?? '';
    const lines = source.split('\n');
    const relativePath = toRelative(options.projectPath, file.file);
    const context = classifyFile(relativePath, source);
    const nextIssues: Issue[] = [];

    for (const rawIssue of file.issues) {
      const { issue, dropped } = adjustIssue(rawIssue, options.projectPath, context, strict);
      let suppressedBy: Issue['suppressedBy'];

      if (dropped) suppressedBy = 'context';
      else if (isInlineSuppressed(issue, source, lines)) suppressedBy = 'inline';
      else if (
        options.cliIgnoreRules.includes(issue.type) ||
        (issue.ruleId !== undefined && options.cliIgnoreRules.includes(issue.ruleId))
      )
        suppressedBy = 'cli';
      else if (isConfigSuppressed(issue, relativePath, options.config)) suppressedBy = 'config';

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
