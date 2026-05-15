import * as fs from 'fs';
import * as path from 'path';
import { AuditResult, Issue } from '../types';

function relativeFile(result: AuditResult, issue: Issue): string {
  return issue.file.replace(result.projectPath, '').replace(/^[\\/]/, '');
}

function timestampPath(result: AuditResult, outputDir: string, suffix: string): string {
  const timestamp = new Date(result.timestamp)
    .toISOString()
    .replace(/[:.]/g, '-')
    .slice(0, 19);

  return path.join(outputDir, `audit-report-${timestamp}.${suffix}`);
}

export function buildFixPrompt(result: AuditResult): string {
  const grouped = new Map<string, Issue[]>();
  for (const issue of result.issues.filter(item => item.severity !== 'low')) {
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

  for (const [file, issues] of grouped) {
    lines.push('', `## ${file}`);
    issues.slice(0, 12).forEach((issue, index) => {
      lines.push(
        '',
        `${index + 1}. Line ${issue.line} - ${issue.type} [${issue.severity.toUpperCase()}]: ${issue.description}`,
      );
      if (issue.impact) lines.push(`   Impact: ${issue.impact}`);
      if (issue.recommendation) lines.push(`   Expected fix: ${issue.recommendation}`);
      if (issue.snippet) lines.push('', '```', issue.snippet, '```');
    });
    if (issues.length > 12) {
      lines.push('', `Additional findings in this file: ${issues.length - 12}`);
    }
  }

  return lines.join('\n');
}

export function writeFixPromptReport(result: AuditResult, outputDir: string): string {
  fs.mkdirSync(outputDir, { recursive: true });
  const filePath = timestampPath(result, outputDir, 'fix-prompt.md');
  fs.writeFileSync(filePath, buildFixPrompt(result), 'utf-8');
  return filePath;
}
