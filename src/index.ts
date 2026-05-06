/**
 * code-audit — programmatic API
 *
 * Usage:
 *   import { audit } from 'code-audit';
 *   const result = await audit({ path: './src' });
 */

import * as path from 'path';
import { scanDirectory, readFile, countLines } from './engine/scanner';
import { parseSource } from './engine/parser';
import { runAnalyzers } from './analyzers';
import { computeResult } from './engine/scorer';
import { AuditResult, ScanOptions, FileAnalysis } from './types';

export { AuditResult, ScanOptions } from './types';

export async function audit(options: ScanOptions): Promise<AuditResult> {
  const projectPath = path.resolve(options.path);
  const files = scanDirectory(projectPath, options.ignore ?? []);

  const fileAnalyses: FileAnalysis[] = [];

  for (const scannedFile of files) {
    const source = readFile(scannedFile.absolutePath);
    if (!source) continue;

    const ast = parseSource(source, scannedFile.absolutePath);

    const issues = ast
      ? runAnalyzers({
          ast,
          filePath: scannedFile.absolutePath,
          source,
          isTest: scannedFile.isTest,
        })
      : [];

    fileAnalyses.push({
      file:         scannedFile.absolutePath,
      relativePath: scannedFile.relativePath,
      issues,
      isTest:       scannedFile.isTest,
      linesOfCode:  countLines(source),
    });
  }

  return computeResult(projectPath, fileAnalyses);
}
