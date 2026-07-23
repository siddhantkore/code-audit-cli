import * as fs from 'fs';
import { AuditResult, IssueType, Severity } from '../types';
import { groupTitle, resolveRule } from '../engine/rules';
import { relativeFile, reportPath } from './util';

function sarifLevel(severity: Severity): 'error' | 'warning' | 'note' {
  if (severity === 'high') return 'error';
  if (severity === 'medium') return 'warning';
  return 'note';
}

/** GitHub code scanning sorts alerts by this, not by SARIF `level`. */
function securitySeverity(severity: Severity): string {
  if (severity === 'high') return '7.0';
  if (severity === 'medium') return '4.0';
  return '2.0';
}

export function buildSARIF(result: AuditResult): object {
  const ruleIds = Array.from(new Set(result.issues.map((issue) => issue.type))).sort();

  return {
    version: '2.1.0',
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    runs: [
      {
        tool: {
          driver: {
            name: 'code-audit-cli',
            informationUri: 'https://github.com/siddhantkore/code-audit-cli',
            rules: ruleIds.map((ruleId) => ({
              id: ruleId,
              name: ruleId,
              shortDescription: { text: groupTitle(ruleId as IssueType) },
              fullDescription: { text: resolveRule(ruleId as IssueType).impact },
              help: { text: resolveRule(ruleId as IssueType).recommendation },
            })),
          },
        },
        results: result.issues.map((issue) => ({
          ruleId: issue.type,
          level: sarifLevel(issue.severity),
          rank: issue.rank,
          message: { text: issue.description },
          // Stable across runs and line moves, so code-scanning UIs can track
          // an alert rather than reopening it after every edit.
          partialFingerprints: issue.fingerprint
            ? { codeAuditFingerprint: issue.fingerprint }
            : undefined,
          properties: {
            ruleId: issue.ruleId ?? issue.type,
            confidence: Number(issue.confidence.toFixed(2)),
            rank: issue.rank,
            fingerprint: issue.fingerprint,
            'security-severity': securitySeverity(issue.severity),
          },
          locations: [
            {
              physicalLocation: {
                artifactLocation: {
                  uri: relativeFile(result, issue),
                },
                region: {
                  startLine: Math.max(1, issue.line),
                  startColumn: Math.max(1, issue.column ?? 1),
                },
              },
            },
          ],
        })),
      },
    ],
  };
}

export function writeSARIFReport(result: AuditResult, outputDir: string): string {
  const filePath = reportPath(result, outputDir, 'sarif');
  fs.writeFileSync(filePath, JSON.stringify(buildSARIF(result), null, 2), 'utf-8');
  return filePath;
}
