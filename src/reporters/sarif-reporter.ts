import * as fs from 'fs';
import * as path from 'path';
import { AuditResult, Issue, Severity } from '../types';

function sarifLevel(severity: Severity): 'error' | 'warning' | 'note' {
  if (severity === 'high') return 'error';
  if (severity === 'medium') return 'warning';
  return 'note';
}

function relativeFile(issue: Issue, projectPath: string): string {
  return issue.file.replace(projectPath, '').replace(/^[\\/]/, '').split(path.sep).join('/');
}

export function buildSARIF(result: AuditResult): object {
  const ruleIds = Array.from(new Set(result.issues.map(issue => issue.type))).sort();

  return {
    version: '2.1.0',
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    runs: [{
      tool: {
        driver: {
          name: 'code-audit-cli',
          informationUri: 'https://github.com/siddhantkore/code-audit-cli',
          rules: ruleIds.map(ruleId => ({
            id: ruleId,
            shortDescription: { text: ruleId },
          })),
        },
      },
      results: result.issues.map(issue => ({
        ruleId: issue.type,
        level: sarifLevel(issue.severity),
        message: { text: issue.description },
        properties: {
          confidence: Number(issue.confidence.toFixed(2)),
          rank: issue.rank,
          fingerprint: issue.fingerprint,
        },
        locations: [{
          physicalLocation: {
            artifactLocation: {
              uri: relativeFile(issue, result.projectPath),
            },
            region: {
              startLine: Math.max(1, issue.line),
              startColumn: Math.max(1, issue.column ?? 1),
            },
          },
        }],
      })),
    }],
  };
}

export function writeSARIFReport(result: AuditResult, outputDir: string): string {
  fs.mkdirSync(outputDir, { recursive: true });

  const timestamp = new Date(result.timestamp)
    .toISOString()
    .replace(/[:.]/g, '-')
    .slice(0, 19);

  const filePath = path.join(outputDir, `audit-report-${timestamp}.sarif`);
  fs.writeFileSync(filePath, JSON.stringify(buildSARIF(result), null, 2), 'utf-8');
  return filePath;
}
