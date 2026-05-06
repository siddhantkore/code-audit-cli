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
import { collectFileFacts } from './engine/facts';
import { runAnalyzers } from './analyzers';
import { runProjectAnalyzers, ProjectAnalyzerFile } from './analyzers/project';
import { loadAuditConfig } from './engine/config';
import { applyIssueIntelligence } from './engine/issueIntelligence';
import { computeResult } from './engine/scorer';
import { AuditResult, ScanOptions, FileAnalysis } from './types';

export { AuditResult, ScanOptions } from './types';

export async function audit(options: ScanOptions): Promise<AuditResult> {
  const projectPath = path.resolve(options.path);
  const files = scanDirectory(projectPath, options.ignore ?? []);
  const config = loadAuditConfig(projectPath, options.configPath);

  const fileAnalyses: FileAnalysis[] = [];
  const projectFiles: ProjectAnalyzerFile[] = [];
  const sources = new Map<string, string>();

  for (const scannedFile of files) {
    const source = readFile(scannedFile.absolutePath);
    if (!source) continue;
    sources.set(scannedFile.absolutePath, source);

    const ast = parseSource(source, scannedFile.absolutePath);
    const facts = ast ? collectFileFacts(ast) : { imports: [], exports: [], functions: [] };

    const issues = ast
      ? runAnalyzers({
          ast,
          filePath: scannedFile.absolutePath,
          source,
          isTest: scannedFile.isTest,
        })
      : [];

    const analysis = {
      file:         scannedFile.absolutePath,
      relativePath: scannedFile.relativePath,
      issues,
      isTest:       scannedFile.isTest,
      linesOfCode:  countLines(source),
      imports:      facts.imports,
      exports:      facts.exports,
      functions:    facts.functions,
    };

    fileAnalyses.push(analysis);
    projectFiles.push({ analysis, source });
  }

  const projectAnalysis = runProjectAnalyzers(projectFiles);
  for (const file of fileAnalyses) {
    const projectIssues = projectAnalysis.issuesByFile.get(file.file) ?? [];
    file.issues.push(...projectIssues);
    file.issues.sort((a, b) => a.line - b.line);
  }

  const intelligence = applyIssueIntelligence({
    projectPath,
    files: fileAnalyses,
    sources,
    config,
    cliIgnoreRules: options.ignoreRules ?? [],
  });

  return computeResult(projectPath, fileAnalyses, intelligence);
}
