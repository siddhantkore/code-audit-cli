import * as fs from 'fs';
import * as path from 'path';
import { AuditResult } from '../types';

/**
 * Write a JSON report to disk.
 * Returns the path of the written file.
 */
export function writeJSONReport(result: AuditResult, outputDir: string): string {
  fs.mkdirSync(outputDir, { recursive: true });

  const timestamp = new Date(result.timestamp)
    .toISOString()
    .replace(/[:.]/g, '-')
    .slice(0, 19);

  const filePath = path.join(outputDir, `audit-report-${timestamp}.json`);

  // Build a clean, minimal JSON structure
  const output = {
    score:      result.score,
    risk:       result.risk,
    timestamp:  result.timestamp,
    project:    result.projectPath,
    subScores:  result.subScores,
    scoreExplanation: result.scoreExplanation,
    metrics:    result.metrics,
    summary:    result.summary,
    hotspots:   result.hotspots.map(h => ({
      file: h.relativePath,
      rank: h.rank,
      issueCount: h.issueCount,
      highSeverity: h.highSeverity,
      reasons: h.reasons,
    })),
    issueGroups: result.issueGroups.map(g => ({
      id: g.id,
      title: g.title,
      type: g.type,
      severity: g.severity,
      rank: g.rank,
      count: g.count,
      files: g.files,
      impact: g.impact,
      recommendation: g.recommendation,
      firstLocation: {
        file: g.representative.file.replace(result.projectPath, '').replace(/^[\\/]/, ''),
        line: g.representative.line,
      },
    })),
    issues:     result.issues.map(i => ({
      type:        i.type,
      severity:    i.severity,
      rank:        i.rank,
      file:        i.file.replace(result.projectPath, '').replace(/^[\\/]/, ''),
      line:        i.line,
      description: i.description,
      impact:      i.impact,
      recommendation: i.recommendation,
      confidenceReason: i.confidenceReason,
      fingerprint: i.fingerprint,
      confidence:  parseFloat(i.confidence.toFixed(2)),
    })),
    suppressedIssues: result.suppressedIssues.map(i => ({
      type: i.type,
      file: i.file.replace(result.projectPath, '').replace(/^[\\/]/, ''),
      line: i.line,
      suppressedBy: i.suppressedBy,
      fingerprint: i.fingerprint,
    })),
    recommendations: result.recommendations,
  };

  fs.writeFileSync(filePath, JSON.stringify(output, null, 2), 'utf-8');
  return filePath;
}
