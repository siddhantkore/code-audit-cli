import * as fs from 'fs';
import { AuditResult } from '../types';
import { relativeFile, reportPath } from './util';

/**
 * Write a JSON report to disk.
 * Returns the path of the written file.
 */
export function writeJSONReport(result: AuditResult, outputDir: string): string {
  const filePath = reportPath(result, outputDir, 'json');

  // Build a clean, minimal JSON structure
  const output = {
    schemaVersion: 2,
    score: result.score,
    risk: result.risk,
    timestamp: result.timestamp,
    project: result.projectPath,
    notes: result.notes,
    subScores: result.subScores,
    scoreExplanation: result.scoreExplanation,
    metrics: result.metrics,
    summary: result.summary,
    hotspots: result.hotspots.map((h) => ({
      file: h.relativePath,
      rank: h.rank,
      issueCount: h.issueCount,
      highSeverity: h.highSeverity,
      reasons: h.reasons,
    })),
    issueGroups: result.issueGroups.map((g) => ({
      id: g.id,
      title: g.title,
      type: g.type,
      ruleId: g.representative.ruleId,
      severity: g.severity,
      rank: g.rank,
      count: g.count,
      files: g.files,
      impact: g.impact,
      recommendation: g.recommendation,
      firstLocation: {
        file: relativeFile(result, g.representative),
        line: g.representative.line,
      },
    })),
    issues: result.issues.map((i) => ({
      type: i.type,
      ruleId: i.ruleId,
      severity: i.severity,
      rank: i.rank,
      file: relativeFile(result, i),
      line: i.line,
      description: i.description,
      impact: i.impact,
      recommendation: i.recommendation,
      confidenceReason: i.confidenceReason,
      fingerprint: i.fingerprint,
      confidence: parseFloat(i.confidence.toFixed(2)),
    })),
    suppressedIssues: result.suppressedIssues.map((i) => ({
      type: i.type,
      ruleId: i.ruleId,
      file: relativeFile(result, i),
      line: i.line,
      suppressedBy: i.suppressedBy,
      calibrationReason: i.calibrationReason,
      fingerprint: i.fingerprint,
    })),
    recommendations: result.recommendations,
  };

  fs.writeFileSync(filePath, JSON.stringify(output, null, 2), 'utf-8');
  return filePath;
}
