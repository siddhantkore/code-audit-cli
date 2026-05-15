import * as fs from 'fs';
import * as path from 'path';
import { AuditResult, Issue, Severity } from '../types';
import { buildFixPrompt } from './fix-prompt-reporter';

function relativeFile(result: AuditResult, issue: Issue): string {
  return issue.file.replace(result.projectPath, '').replace(/^[\\/]/, '');
}

function timestampPath(result: AuditResult, outputDir: string): string {
  const timestamp = new Date(result.timestamp)
    .toISOString()
    .replace(/[:.]/g, '-')
    .slice(0, 19);

  return path.join(outputDir, `audit-report-${timestamp}.md`);
}

function issueTypeCounts(issues: Issue[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    counts.set(issue.type, (counts.get(issue.type) ?? 0) + 1);
  }
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function severityRank(severity: Severity): number {
  return { high: 0, medium: 1, low: 2 }[severity];
}

function topIssues(result: AuditResult, limit = 25): Issue[] {
  return result.issues
    .slice()
    .sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0) || severityRank(a.severity) - severityRank(b.severity))
    .slice(0, limit);
}

export function buildMarkdownReport(result: AuditResult): string {
  const lines = [
    '# Code Audit Report',
    '',
    `Project: ${result.projectPath}`,
    `Scanned: ${new Date(result.timestamp).toLocaleString()}`,
    `Score: ${result.score}/100 (${result.risk} risk)`,
    '',
    '## Summary',
    '',
    `- Files: ${result.summary.totalFiles} (${result.summary.sourceFiles} source, ${result.summary.testFiles} test)`,
    `- LOC: ${result.metrics.totalLinesOfCode}`,
    `- Issues: ${result.summary.totalIssues} total, ${result.summary.highSeverity} high, ${result.summary.mediumSeverity} medium, ${result.summary.lowSeverity} low`,
    `- Files with issues: ${result.metrics.filesWithIssues}`,
    `- Untested source surfaces: ${result.metrics.sourceFilesWithoutTests}`,
    `- Duplicate blocks: ${result.metrics.duplicateBlocks}`,
    `- Suppressed issues: ${result.summary.suppressedIssues}`,
    '',
    '## Sub-Scores',
    '',
    `- Data Integrity: ${result.subScores.dataIntegrity}`,
    `- Test Reliability: ${result.subScores.testReliability}`,
    `- Logic Robustness: ${result.subScores.logicRobustness}`,
    `- Side-Effect Safety: ${result.subScores.sideEffectSafety}`,
    '',
    '## Issue Types',
    '',
  ];

  const typeCounts = issueTypeCounts(result.issues);
  if (typeCounts.length === 0) {
    lines.push('No issues detected.');
  } else {
    for (const [type, count] of typeCounts) {
      lines.push(`- ${type}: ${count}`);
    }
  }

  lines.push('', '## Hotspots', '');
  if (result.hotspots.length === 0) {
    lines.push('No hotspots detected.');
  } else {
    for (const hotspot of result.hotspots.slice(0, 10)) {
      lines.push(`- ${hotspot.relativePath}: rank ${hotspot.rank}, ${hotspot.issueCount} issues, ${hotspot.highSeverity} high`);
    }
  }

  lines.push('', '## Priority Groups', '');
  if (result.issueGroups.length === 0) {
    lines.push('No grouped issues detected.');
  } else {
    for (const group of result.issueGroups.slice(0, 15)) {
      lines.push(`- ${group.title}: ${group.severity}, rank ${group.rank}, ${group.files.join(', ')}`);
      lines.push(`  Action: ${group.recommendation}`);
    }
  }

  lines.push('', '## Top Issues', '');
  const rankedIssues = topIssues(result);
  if (rankedIssues.length === 0) {
    lines.push('No issues detected.');
  } else {
    rankedIssues.forEach((issue, index) => {
      lines.push(
        `${index + 1}. ${issue.severity.toUpperCase()} ${relativeFile(result, issue)}:${issue.line} - ${issue.type} - ${issue.description}`,
      );
      if (issue.recommendation) lines.push(`   Recommendation: ${issue.recommendation}`);
      if (issue.snippet) lines.push('', '```', issue.snippet, '```', '');
    });
  }

  lines.push('', '## Recommendations', '');
  if (result.recommendations.length === 0) {
    lines.push('No recommendations generated.');
  } else {
    result.recommendations.forEach((recommendation, index) => {
      lines.push(`${index + 1}. ${recommendation}`);
    });
  }

  lines.push('', '## Fix Prompt', '', buildFixPrompt(result));

  return lines.join('\n');
}

export function writeMarkdownReport(result: AuditResult, outputDir: string): string {
  fs.mkdirSync(outputDir, { recursive: true });
  const filePath = timestampPath(result, outputDir);
  fs.writeFileSync(filePath, buildMarkdownReport(result), 'utf-8');
  return filePath;
}
