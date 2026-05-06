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
    metrics:    result.metrics,
    summary:    result.summary,
    issues:     result.issues.map(i => ({
      type:        i.type,
      severity:    i.severity,
      file:        i.file.replace(result.projectPath, '').replace(/^[\\/]/, ''),
      line:        i.line,
      description: i.description,
      confidence:  parseFloat(i.confidence.toFixed(2)),
    })),
    recommendations: result.recommendations,
  };

  fs.writeFileSync(filePath, JSON.stringify(output, null, 2), 'utf-8');
  return filePath;
}
