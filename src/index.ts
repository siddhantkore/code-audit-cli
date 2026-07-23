/**
 * code-audit — programmatic API
 *
 * Usage:
 *   import { audit } from 'code-audit-cli';
 *   const result = await audit({ path: './src' });
 */

import * as fs from 'fs';
import * as path from 'path';
import { scanDirectory, readFile, countLines } from './engine/scanner';
import { parseSource } from './engine/parser';
import { collectFileFacts } from './engine/facts';
import { runAnalyzers } from './analyzers';
import { runProjectAnalyzers, ExternalTestFile, ProjectAnalyzerFile } from './analyzers/project';
import { loadAuditConfig } from './engine/config';
import { applyIssueIntelligence } from './engine/issueIntelligence';
import { computeResult } from './engine/scorer';
import { toRelative } from './engine/paths';
import { AuditResult, ScanOptions, FileAnalysis } from './types';

export { AuditResult, ScanOptions } from './types';
export { listRules } from './engine/rules';

/** Cap on how many out-of-scan test files are parsed for coverage matching. */
const EXTERNAL_TEST_LIMIT = 300;

/** Nearest ancestor directory that looks like the project root. */
function findProjectRoot(startPath: string, maxLevels = 6): string | null {
  let current = startPath;
  for (let level = 0; level < maxLevels; level++) {
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
    if (
      fs.existsSync(path.join(current, 'package.json')) ||
      fs.existsSync(path.join(current, '.git'))
    ) {
      return current;
    }
  }
  return null;
}

/**
 * Find tests that live outside the scanned path.
 *
 * Scanning `./src` in a repository whose tests live in `tests/` used to report
 * "no test files found" and zero the Test Reliability score. Those tests are
 * still the project's safety net, so they are parsed for their imports and used
 * for coverage matching — without being audited themselves.
 */
function discoverExternalTests(
  scanPath: string,
  ignore: string[]
): { tests: ExternalTestFile[]; note?: string } {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(scanPath);
  } catch {
    return { tests: [] };
  }

  const scanRoot = stat.isDirectory() ? scanPath : path.dirname(scanPath);

  // If the scanned directory is itself the project root, "no tests found" is
  // the truth about this project — do not borrow tests from a parent repo.
  if (
    fs.existsSync(path.join(scanRoot, 'package.json')) ||
    fs.existsSync(path.join(scanRoot, '.git'))
  ) {
    return { tests: [] };
  }

  const projectRoot = findProjectRoot(scanRoot);
  if (!projectRoot) return { tests: [] };

  let candidates;
  try {
    candidates = scanDirectory(projectRoot, ignore).filter(
      (file) => file.isTest && !file.absolutePath.startsWith(scanRoot + path.sep)
    );
  } catch {
    return { tests: [] };
  }

  if (candidates.length === 0) return { tests: [] };

  const tests: ExternalTestFile[] = [];
  for (const candidate of candidates.slice(0, EXTERNAL_TEST_LIMIT)) {
    const source = readFile(candidate.absolutePath);
    if (!source) continue;
    const ast = parseSource(source, candidate.absolutePath);
    const facts = ast ? collectFileFacts(ast) : { imports: [], exports: [], functions: [] };
    tests.push({ file: candidate.absolutePath, imports: facts.imports });
  }

  return {
    tests,
    note:
      `${tests.length} test file(s) were found outside the scanned path (under ${toRelative(path.dirname(projectRoot), projectRoot)}/). ` +
      'They were used for test-coverage matching but not audited — scan the project root to include them.',
  };
}

export async function audit(options: ScanOptions): Promise<AuditResult> {
  const projectPath = path.resolve(options.path);
  const ignore = options.ignore ?? [];
  const files = scanDirectory(projectPath, ignore);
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
      file: scannedFile.absolutePath,
      relativePath: scannedFile.relativePath,
      issues,
      isTest: scannedFile.isTest,
      linesOfCode: countLines(source),
      imports: facts.imports,
      exports: facts.exports,
      functions: facts.functions,
    };

    fileAnalyses.push(analysis);
    projectFiles.push({ analysis, source });
  }

  const hasLocalTests = fileAnalyses.some((file) => file.isTest);
  const external = hasLocalTests ? { tests: [] } : discoverExternalTests(projectPath, ignore);

  const projectAnalysis = runProjectAnalyzers(projectFiles, { externalTests: external.tests });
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
    strict: options.strict,
  });

  const notes: string[] = [];
  if (external.note) notes.push(external.note);
  if (fileAnalyses.length === 0) {
    notes.push('No supported source files were found in the scanned path.');
  }

  return computeResult(projectPath, fileAnalyses, intelligence, {
    sourceFilesWithoutTests: projectAnalysis.sourceFilesWithoutTests,
    duplicateBlocks: projectAnalysis.duplicateBlocks,
    dependencyEdges: projectAnalysis.dependencyEdges,
    externalTestFiles: external.tests.length,
    notes,
  });
}
