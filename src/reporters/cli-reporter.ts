import chalk from 'chalk';
import { AuditResult, Hotspot, Issue, IssueGroup, Severity } from '../types';
import { toRelative } from '../engine/paths';

type CLIMode = 'summary' | 'concise' | 'full';

// ─── Colour helpers ──────────────────────────────────────────────────────────

const severityColor = (s: Severity) =>
  ({
    high: chalk.red,
    medium: chalk.yellow,
    low: chalk.blue,
  })[s] ?? chalk.white;

const riskColor = (score: number) => {
  if (score >= 75) return chalk.green;
  if (score >= 45) return chalk.yellow;
  return chalk.red;
};

// ─── Gauge bar ───────────────────────────────────────────────────────────────

function bar(value: number, width = 30): string {
  const filled = Math.round((value / 100) * width);
  const empty = width - filled;
  const color = value >= 75 ? chalk.green : value >= 45 ? chalk.yellow : chalk.red;
  return color('█'.repeat(filled)) + chalk.gray('░'.repeat(empty));
}

// ─── Section divider ─────────────────────────────────────────────────────────

function divider(label = '', char = '─', width = 60): string {
  if (!label) return chalk.gray(char.repeat(width));
  const padding = Math.max(0, width - label.length - 2);
  const left = Math.floor(padding / 2);
  const right = padding - left;
  return chalk.gray(char.repeat(left)) + ` ${chalk.bold(label)} ` + chalk.gray(char.repeat(right));
}

// ─── Severity badge ──────────────────────────────────────────────────────────

function badge(severity: Severity): string {
  const labels = { high: ' HIGH ', medium: ' MED  ', low: ' LOW  ' };
  return severityColor(severity).bold.inverse(labels[severity] ?? severity.toUpperCase());
}

// ─── Issue printer ───────────────────────────────────────────────────────────

function printIssue(issue: Issue, index: number, projectPath: string): void {
  const rel = toRelative(projectPath, issue.file);
  const loc = chalk.cyan(`${rel}:${issue.line}`);
  const rank = issue.rank !== undefined ? chalk.gray(`rank ${issue.rank}`) : '';
  const conf = chalk.gray(
    `(${Math.round(issue.confidence * 100)}% confidence${rank ? ` · ${rank}` : ''})`
  );

  console.log();
  console.log(`  ${chalk.gray(`${index + 1}.`)} ${badge(issue.severity)}  ${loc}  ${conf}`);
  console.log(`     ${chalk.gray(issue.ruleId ?? issue.type)}  →  ${issue.description}`);
  if (issue.impact) {
    console.log(`     ${chalk.gray('Impact')}  ${issue.impact}`);
  }

  if (issue.snippet) {
    const lines = issue.snippet.split('\n').slice(0, 3);
    for (const line of lines) {
      console.log(`     ${chalk.gray('│')} ${chalk.dim(line)}`);
    }
  }
}

function printGroup(group: IssueGroup, index: number, projectPath: string): void {
  const representative = group.representative;
  const rel = toRelative(projectPath, representative.file);
  const files = group.files.slice(0, 4).join(', ');
  const more = group.files.length > 4 ? ` +${group.files.length - 4} more` : '';

  console.log();
  console.log(
    `  ${chalk.gray(`${index + 1}.`)} ${badge(group.severity)}  ${chalk.white.bold(group.title)}  ${chalk.gray(`rank ${group.rank}`)}`
  );
  console.log(`     ${chalk.gray('First seen')} ${chalk.cyan(`${rel}:${representative.line}`)}`);
  console.log(`     ${chalk.gray('Files')}      ${files}${more}`);
  console.log(`     ${chalk.gray('Impact')}     ${group.impact}`);
  console.log(`     ${chalk.gray('Action')}     ${group.recommendation}`);
}

function printHotspot(hotspot: Hotspot, index: number): void {
  console.log(
    `  ${chalk.gray(`${index + 1}.`)} ${chalk.cyan(hotspot.relativePath)}  ` +
      chalk.gray(
        `rank ${hotspot.rank} · ${hotspot.issueCount} issues · ${hotspot.highSeverity} high`
      )
  );
  console.log(`     ${chalk.gray(hotspot.reasons.join(' · '))}`);
}

function printIssueTypeSummary(issues: Issue[]): void {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    counts.set(issue.type, (counts.get(issue.type) ?? 0) + 1);
  }

  const sorted = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12);

  for (const [type, count] of sorted) {
    console.log(`  ${chalk.white(type.padEnd(24))} ${chalk.bold(String(count).padStart(4))}`);
  }
}

function selectIssueDetails(issues: Issue[], top?: number, mode: CLIMode = 'concise'): Issue[] {
  if (top !== undefined) return issues.slice(0, Math.max(0, top));
  if (mode === 'summary') return [];
  if (mode === 'concise') return issues.slice(0, 7);

  const selected: Issue[] = [];
  const byType = new Map<string, number>();
  const limits: Record<string, number> = {
    'missing-test-coverage': 5,
    'duplicate-logic': 5,
    'hardcoded-data': 8,
  };

  for (const issue of issues) {
    const limit = limits[issue.type] ?? 10;
    const count = byType.get(issue.type) ?? 0;
    if (count >= limit) continue;
    selected.push(issue);
    byType.set(issue.type, count + 1);
    if (selected.length >= 30) break;
  }

  return selected;
}

// ─── Public API ──────────────────────────────────────────────────────────────

export function renderCLI(
  result: AuditResult,
  options: { top?: number; mode?: CLIMode } = {}
): void {
  const { score, risk, subScores, summary, issues, recommendations } = result;
  const mode = options.mode ?? 'concise';
  const color = riskColor(score);

  console.log();
  console.log(divider('CODE AUDIT REPORT', '═'));
  console.log(chalk.gray(`  Project  : ${result.projectPath}`));
  console.log(chalk.gray(`  Scanned  : ${new Date(result.timestamp).toLocaleString()}`));
  console.log(
    chalk.gray(
      `  Files    : ${summary.totalFiles} (${summary.sourceFiles} source, ${summary.testFiles} test)`
    )
  );
  console.log(
    chalk.gray(
      `  LOC      : ${result.metrics.totalLinesOfCode}   Dependency edges: ${result.metrics.dependencyEdges}`
    )
  );
  console.log();

  // ── Trust Score ─────────────────────────────────────────────
  console.log(divider('TRUST SCORE'));
  console.log();
  console.log(
    `  ${color.bold(`${score}/100`)}  ${bar(score)}  ${color.bold(risk.toUpperCase() + ' RISK')}`
  );
  console.log();

  // ── Sub-scores ───────────────────────────────────────────────
  console.log(divider('SUB-SCORES'));
  console.log();
  const sub = [
    ['Data Integrity', subScores.dataIntegrity],
    ['Test Reliability', subScores.testReliability],
    ['Logic Robustness', subScores.logicRobustness],
    ['Side-Effect Safety', subScores.sideEffectSafety],
  ] as [string, number][];

  for (const [label, val] of sub) {
    const pad = label.padEnd(20);
    console.log(
      `  ${chalk.white(pad)} ${bar(val, 20)}  ${riskColor(val).bold(String(val).padStart(3))}`
    );
  }
  console.log();

  // ── Summary counts ───────────────────────────────────────────
  console.log(divider('ISSUES SUMMARY'));
  console.log();
  console.log(
    `  Total: ${chalk.bold(summary.totalIssues)}   ` +
      `${chalk.red.bold(summary.highSeverity + ' high')}   ` +
      `${chalk.yellow.bold(summary.mediumSeverity + ' medium')}   ` +
      `${chalk.blue.bold(summary.lowSeverity + ' low')}`
  );
  console.log(
    chalk.gray(
      `  Files with issues: ${result.metrics.filesWithIssues}   ` +
        `Untested source surfaces: ${result.metrics.sourceFilesWithoutTests}   ` +
        `Duplicate blocks: ${result.metrics.duplicateBlocks}   ` +
        `Suppressed: ${summary.suppressedIssues}`
    )
  );

  const contextSuppressed = result.suppressedIssues.filter(
    (issue) => issue.suppressedBy === 'context'
  ).length;
  if (contextSuppressed > 0) {
    console.log(
      chalk.gray(
        `  ${contextSuppressed} finding(s) were calibrated away as expected for their file type (--strict to see them).`
      )
    );
  }

  for (const note of result.notes) {
    console.log(chalk.yellow(`  ! ${note}`));
  }

  if (issues.length === 0) {
    console.log();
    console.log(chalk.green('  ✓ No issues detected.'));
  }

  if (issues.length > 0) {
    console.log();
    console.log(divider('ISSUE TYPES'));
    console.log();
    printIssueTypeSummary(issues);
  }

  // ── Impact-prioritized groups ────────────────────────────────
  if (mode === 'full' && result.priorityGroups.length > 0) {
    console.log();
    console.log(divider('CRITICAL FIX FIRST'));
    result.priorityGroups
      .slice(0, 5)
      .forEach((group, i) => printGroup(group, i, result.projectPath));
  }

  const stabilityGroups = result.issueGroups
    .filter(
      (group) => !result.priorityGroups.slice(0, 5).some((priority) => priority.id === group.id)
    )
    .slice(0, 5);
  if (mode === 'full' && stabilityGroups.length > 0) {
    console.log();
    console.log(divider('STABILITY RISKS'));
    stabilityGroups.forEach((group, i) => printGroup(group, i, result.projectPath));
  }

  // ── Hotspots ─────────────────────────────────────────────────
  if (mode === 'full' && result.hotspots.length > 0) {
    console.log();
    console.log(divider('HOTSPOTS'));
    console.log();
    result.hotspots.slice(0, 6).forEach(printHotspot);
  }

  // ── Score explanation ────────────────────────────────────────
  if (mode === 'full') {
    console.log();
    console.log(divider('SCORE BREAKDOWN'));
    console.log();
    for (const deduction of result.scoreExplanation.deductions) {
      console.log(
        `  ${chalk.yellow(`-${deduction.points}`)} ${chalk.white(deduction.score)}  ${chalk.gray(deduction.reason)}`
      );
    }
    if (result.scoreExplanation.deductions.length === 0) {
      console.log(chalk.green('  No score deductions were applied.'));
    }
  }

  // ── Issue list ────────────────────────────────────────────────
  const selectedIssues = selectIssueDetails(issues, options.top, mode);
  if (selectedIssues.length > 0) {
    console.log();
    console.log(divider('ISSUE DETAILS'));
    selectedIssues.forEach((issue, i) => printIssue(issue, i, result.projectPath));
    if (issues.length > selectedIssues.length) {
      console.log();
      const reason =
        options.top !== undefined
          ? `top ${selectedIssues.length} ranked issues`
          : `${selectedIssues.length} highest-ranked issues`;
      console.log(
        chalk.gray(`  Showing ${reason}. JSON/HTML reports include all ${issues.length}.`)
      );
    }
  } else if (mode === 'summary' && issues.length > 0) {
    console.log();
    console.log(
      chalk.gray(`  Details and recommendations are available in the generated report files.`)
    );
  }

  // ── Recommendations ───────────────────────────────────────────
  if (mode === 'full') {
    console.log();
    console.log(divider('RECOMMENDATIONS'));
    console.log();
    recommendations.forEach((rec, i) => {
      console.log(`  ${chalk.cyan(`${i + 1}.`)} ${rec}`);
    });
  }

  console.log();
  console.log(divider('', '═'));
  console.log();
}
