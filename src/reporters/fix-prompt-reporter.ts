import * as fs from 'fs';
import { AuditResult, Issue } from '../types';
import { relativeFile, reportPath } from './util';

/**
 * The prompt is meant to be pasted into an assistant, so it has to fit in a
 * context window and describe one achievable batch of work. On a large project
 * an uncapped prompt reached thousands of findings, which is neither.
 */
const MAX_PROMPT_ISSUES = 120;
const MAX_ISSUES_PER_FILE = 12;

export function buildFixPrompt(result: AuditResult): string {
  const actionable = result.issues
    .filter((item) => item.severity !== 'low')
    .slice()
    .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0));
  const selected = actionable.slice(0, MAX_PROMPT_ISSUES);

  const grouped = new Map<string, Issue[]>();
  for (const issue of selected) {
    const rel = relativeFile(result, issue);
    grouped.set(rel, [...(grouped.get(rel) ?? []), issue]);
  }

  const lines = [
    '# Code Audit Fix Prompt',
    '',
    'Please fix these code-audit findings file by file. Preserve intended behavior and add or update tests for each behavior change.',
    '',
    `Project: ${result.projectPath}`,
    `Score: ${result.score}/100 (${result.risk} risk)`,
    `Issues: ${result.summary.totalIssues} total, ${result.summary.highSeverity} high, ${result.summary.mediumSeverity} medium, ${result.summary.lowSeverity} low`,
  ];

  if (grouped.size === 0) {
    lines.push('', 'No high or medium findings were detected.');
    return lines.join('\n');
  }

  if (actionable.length > selected.length) {
    lines.push(
      '',
      `This prompt covers the ${selected.length} highest-priority findings of ${actionable.length}. Re-run the audit after fixing them to get the next batch.`
    );
  }

  for (const [file, issues] of grouped) {
    lines.push('', `## ${file}`);
    issues.slice(0, MAX_ISSUES_PER_FILE).forEach((issue, index) => {
      lines.push(
        '',
        `${index + 1}. Line ${issue.line} - ${issue.ruleId ?? issue.type} [${issue.severity.toUpperCase()}]: ${issue.description}`
      );
      if (issue.impact) lines.push(`   Impact: ${issue.impact}`);
      if (issue.recommendation) lines.push(`   Expected fix: ${issue.recommendation}`);
      if (issue.snippet) lines.push('', '```', issue.snippet, '```');
    });
    if (issues.length > MAX_ISSUES_PER_FILE) {
      lines.push('', `Additional findings in this file: ${issues.length - MAX_ISSUES_PER_FILE}`);
    }
  }

  return lines.join('\n');
}

export function writeFixPromptReport(result: AuditResult, outputDir: string): string {
  const filePath = reportPath(result, outputDir, 'fix-prompt.md');
  fs.writeFileSync(filePath, buildFixPrompt(result), 'utf-8');
  return filePath;
}
