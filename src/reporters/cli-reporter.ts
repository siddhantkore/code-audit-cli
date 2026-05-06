import chalk from 'chalk';
import { AuditResult, Issue, Severity } from '../types';

// ─── Colour helpers ──────────────────────────────────────────────────────────

const severityColor = (s: Severity) => ({
  high:   chalk.red,
  medium: chalk.yellow,
  low:    chalk.blue,
}[s] ?? chalk.white);

const riskColor = (score: number) => {
  if (score >= 75) return chalk.green;
  if (score >= 45) return chalk.yellow;
  return chalk.red;
};

// ─── Gauge bar ───────────────────────────────────────────────────────────────

function bar(value: number, width = 30): string {
  const filled = Math.round((value / 100) * width);
  const empty  = width - filled;
  const color  = value >= 75 ? chalk.green : value >= 45 ? chalk.yellow : chalk.red;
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
  const rel = issue.file.replace(projectPath, '').replace(/^[\\/]/, '');
  const loc  = chalk.cyan(`${rel}:${issue.line}`);
  const conf = chalk.gray(`(${Math.round(issue.confidence * 100)}% confidence)`);

  console.log();
  console.log(`  ${chalk.gray(`${index + 1}.`)} ${badge(issue.severity)}  ${loc}  ${conf}`);
  console.log(`     ${chalk.gray(issue.type)}  →  ${issue.description}`);

  if (issue.snippet) {
    const lines = issue.snippet.split('\n').slice(0, 3);
    for (const line of lines) {
      console.log(`     ${chalk.gray('│')} ${chalk.dim(line)}`);
    }
  }
}

// ─── Public API ──────────────────────────────────────────────────────────────

export function renderCLI(result: AuditResult): void {
  const { score, risk, subScores, summary, issues, recommendations } = result;
  const color = riskColor(score);

  console.log();
  console.log(divider('CODE AUDIT REPORT', '═'));
  console.log(chalk.gray(`  Project  : ${result.projectPath}`));
  console.log(chalk.gray(`  Scanned  : ${new Date(result.timestamp).toLocaleString()}`));
  console.log(chalk.gray(`  Files    : ${summary.totalFiles} (${summary.sourceFiles} source, ${summary.testFiles} test)`));
  console.log(chalk.gray(`  LOC      : ${result.metrics.totalLinesOfCode}   Dependency edges: ${result.metrics.dependencyEdges}`));
  console.log();

  // ── Trust Score ─────────────────────────────────────────────
  console.log(divider('TRUST SCORE'));
  console.log();
  console.log(`  ${color.bold(`${score}/100`)}  ${bar(score)}  ${color.bold(risk.toUpperCase() + ' RISK')}`);
  console.log();

  // ── Sub-scores ───────────────────────────────────────────────
  console.log(divider('SUB-SCORES'));
  console.log();
  const sub = [
    ['Data Integrity',    subScores.dataIntegrity],
    ['Test Reliability',  subScores.testReliability],
    ['Logic Robustness',  subScores.logicRobustness],
    ['Side-Effect Safety',subScores.sideEffectSafety],
  ] as [string, number][];

  for (const [label, val] of sub) {
    const pad = label.padEnd(20);
    console.log(`  ${chalk.white(pad)} ${bar(val, 20)}  ${riskColor(val).bold(String(val).padStart(3))}`);
  }
  console.log();

  // ── Summary counts ───────────────────────────────────────────
  console.log(divider('ISSUES SUMMARY'));
  console.log();
  console.log(
    `  Total: ${chalk.bold(summary.totalIssues)}   ` +
    `${chalk.red.bold(summary.highSeverity + ' high')}   ` +
    `${chalk.yellow.bold(summary.mediumSeverity + ' medium')}   ` +
    `${chalk.blue.bold(summary.lowSeverity + ' low')}`,
  );
  console.log(chalk.gray(
    `  Files with issues: ${result.metrics.filesWithIssues}   ` +
    `Untested source surfaces: ${result.metrics.sourceFilesWithoutTests}   ` +
    `Duplicate blocks: ${result.metrics.duplicateBlocks}`,
  ));

  if (issues.length === 0) {
    console.log();
    console.log(chalk.green('  ✓ No issues detected.'));
  }

  // ── Issue list ────────────────────────────────────────────────
  if (issues.length > 0) {
    console.log();
    console.log(divider('ISSUES'));
    issues.forEach((issue, i) => printIssue(issue, i, result.projectPath));
  }

  // ── Recommendations ───────────────────────────────────────────
  console.log();
  console.log(divider('RECOMMENDATIONS'));
  console.log();
  recommendations.forEach((rec, i) => {
    console.log(`  ${chalk.cyan(`${i + 1}.`)} ${rec}`);
  });

  console.log();
  console.log(divider('', '═'));
  console.log();
}
