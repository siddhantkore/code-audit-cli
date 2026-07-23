import * as fs from 'fs';
import * as path from 'path';
import { AuditResult, Issue } from '../types';
import { toRelative } from '../engine/paths';

/** Project-relative POSIX path for a finding, shared by every reporter. */
export function relativeFile(result: AuditResult, issue: Pick<Issue, 'file'>): string {
  return toRelative(result.projectPath, issue.file);
}

/**
 * Build the output path for a report and make sure its directory exists.
 * Milliseconds are included so two runs in the same second do not silently
 * overwrite each other's reports.
 */
export function reportPath(result: AuditResult, outputDir: string, extension: string): string {
  fs.mkdirSync(outputDir, { recursive: true });
  const timestamp = new Date(result.timestamp).toISOString().replace(/[:.]/g, '-').slice(0, 23);
  return path.join(outputDir, `audit-report-${timestamp}.${extension}`);
}
