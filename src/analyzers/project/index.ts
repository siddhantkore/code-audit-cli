import { createHash } from 'crypto';
import * as path from 'path';
import { FileAnalysis, Issue } from '../../types';

/**
 * Basenames that repeat across a project. `index.test.ts` says nothing about
 * which of the twelve `index.ts` files is covered, so these names only count
 * as covered when a test actually imports the file.
 */
const GENERIC_BASENAMES = new Set([
  'index',
  'main',
  'app',
  'utils',
  'util',
  'helpers',
  'helper',
  'types',
  'constants',
  'config',
  'setup',
]);

export interface ProjectAnalyzerFile {
  analysis: FileAnalysis;
  source: string;
}

/** A test file outside the scanned path (e.g. `tests/` when scanning `src/`). */
export interface ExternalTestFile {
  file: string;
  imports: string[];
}

export interface ProjectAnalyzerOptions {
  externalTests?: ExternalTestFile[];
}

export interface ProjectAnalyzerResult {
  issuesByFile: Map<string, Issue[]>;
  duplicateBlocks: number;
  sourceFilesWithoutTests: number;
  dependencyEdges: number;
}

function addIssue(map: Map<string, Issue[]>, issue: Issue): void {
  const existing = map.get(issue.file) ?? [];
  existing.push(issue);
  map.set(issue.file, existing);
}

function basenameWithoutExt(filePath: string): string {
  return path.basename(filePath).replace(/\.(test|spec)?\.?[cm]?[jt]sx?$/, '');
}

function resolveRelativeImport(
  fromFile: string,
  specifier: string,
  sourceFiles: Map<string, ProjectAnalyzerFile>
): string | null {
  if (!specifier.startsWith('.')) return null;

  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.mjs`,
    `${base}.cjs`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
    path.join(base, 'index.js'),
    path.join(base, 'index.jsx'),
  ];

  return candidates.find((candidate) => sourceFiles.has(candidate)) ?? null;
}

function shouldValidateRelativeImport(specifier: string): boolean {
  if (!specifier.startsWith('.')) return false;
  const ext = path.extname(specifier);
  return ext === '' || ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'].includes(ext);
}

function importLine(source: string, specifier: string): number {
  const quoted = [`'${specifier}'`, `"${specifier}"`, `\`${specifier}\``];
  const lines = source.split('\n');
  const found = lines.findIndex((line) => quoted.some((token) => line.includes(token)));
  return found >= 0 ? found + 1 : 1;
}

function analyzeTestGaps(
  files: ProjectAnalyzerFile[],
  issuesByFile: Map<string, Issue[]>,
  externalTests: ExternalTestFile[] = []
): number {
  const tests = files.filter((f) => f.analysis.isTest);
  const sources = files.filter((f) => !f.analysis.isTest);
  if (sources.length === 0) return 0;

  const testCount = tests.length + externalTests.length;
  const sourceMap = new Map(sources.map((file) => [file.analysis.file, file]));

  // Precise coverage: a test that imports the file.
  const coveredFiles = new Set<string>();
  // Fuzzy coverage: a test file named after the source file. Only trusted for
  // distinctive names, because `index.test.ts` matches every `index.ts`.
  const coveredBasenames = new Set<string>();

  const record = (testFile: string, imports: string[]) => {
    const base = basenameWithoutExt(testFile);
    if (!GENERIC_BASENAMES.has(base)) coveredBasenames.add(base);
    for (const specifier of imports) {
      const resolved = resolveRelativeImport(testFile, specifier, sourceMap);
      if (resolved) coveredFiles.add(resolved);
    }
  };

  for (const test of tests) record(test.analysis.file, test.analysis.imports ?? []);
  for (const test of externalTests) record(test.file, test.imports);

  let missing = 0;
  let emitted = 0;
  for (const source of sources) {
    const facts = source.analysis;
    const hasPublicSurface =
      (facts.exports?.length ?? 0) > 0 || (facts.functions?.length ?? 0) >= 2;
    if (!hasPublicSurface) continue;

    const covered =
      coveredFiles.has(facts.file) || coveredBasenames.has(basenameWithoutExt(facts.file));
    if (covered) continue;

    missing++;
    if (emitted < 25) {
      addIssue(issuesByFile, {
        type: 'missing-test-coverage',
        ruleId: 'missing-test-coverage/no-test-file',
        severity: testCount === 0 ? 'high' : 'medium',
        file: facts.file,
        line: 1,
        description:
          testCount === 0
            ? 'Project has no test files; this source surface has no regression safety net.'
            : 'No nearby or importing test file found for this source surface.',
        confidence: testCount === 0 ? 0.94 : 0.72,
        snippet: source.source
          .split('\n')
          .find((line) => line.trim().length > 0)
          ?.trim(),
      });
      emitted++;
    }
  }

  return missing;
}

function analyzeDependencies(
  files: ProjectAnalyzerFile[],
  issuesByFile: Map<string, Issue[]>
): number {
  const sourceFiles = new Map(files.map((file) => [file.analysis.file, file]));
  const graph = new Map<string, string[]>();
  let edges = 0;

  for (const file of files) {
    const resolvedImports = (file.analysis.imports ?? [])
      .map((specifier) => resolveRelativeImport(file.analysis.file, specifier, sourceFiles))
      .filter((resolved): resolved is string => Boolean(resolved));
    graph.set(file.analysis.file, resolvedImports);
    edges += resolvedImports.length;

    for (const specifier of file.analysis.imports ?? []) {
      if (!shouldValidateRelativeImport(specifier)) continue;
      if (resolveRelativeImport(file.analysis.file, specifier, sourceFiles)) continue;
      const line = importLine(file.source, specifier);
      addIssue(issuesByFile, {
        type: 'hallucination-pattern',
        ruleId: 'hallucination-pattern/unresolved-import',
        severity: 'high',
        file: file.analysis.file,
        line,
        description: `Relative import '${specifier}' does not resolve to a scanned source file; verify the path or generated import.`,
        confidence: 0.9,
        snippet: file.source
          .split('\n')
          .slice(Math.max(0, line - 2), line + 1)
          .join('\n')
          .trim(),
      });
    }

    if (!file.analysis.isTest && (file.analysis.imports?.length ?? 0) >= 16) {
      addIssue(issuesByFile, {
        type: 'dependency-risk',
        ruleId: 'dependency-risk/fan-in',
        severity: 'medium',
        file: file.analysis.file,
        line: 1,
        description: `File imports ${file.analysis.imports?.length ?? 0} modules; high fan-in makes changes harder to reason about.`,
        confidence: 0.7,
        snippet: file.source
          .split('\n')
          .find((line) => line.trim().length > 0)
          ?.trim(),
      });
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const reported = new Set<string>();

  const dfs = (file: string, stack: string[]) => {
    if (visiting.has(file)) {
      const cycle = stack.slice(stack.indexOf(file)).concat(file);
      const key = cycle.slice().sort().join('|');
      if (!reported.has(key)) {
        reported.add(key);
        const target = sourceFiles.get(file);
        if (target) {
          addIssue(issuesByFile, {
            type: 'dependency-risk',
            ruleId: 'dependency-risk/circular',
            severity: 'high',
            file,
            line: 1,
            description: `Circular dependency detected: ${cycle.map((f) => path.basename(f)).join(' -> ')}.`,
            confidence: 0.88,
            snippet: target.source
              .split('\n')
              .find((line) => line.trim().length > 0)
              ?.trim(),
          });
        }
      }
      return;
    }
    if (visited.has(file)) return;

    visiting.add(file);
    for (const next of graph.get(file) ?? []) dfs(next, stack.concat(next));
    visiting.delete(file);
    visited.add(file);
  };

  for (const file of graph.keys()) dfs(file, [file]);
  return edges;
}

function normalizeLine(line: string): string {
  return line
    .trim()
    .replace(/\/\/.*$/, '')
    .replace(/\s+/g, ' ');
}

function analyzeDuplicates(
  files: ProjectAnalyzerFile[],
  issuesByFile: Map<string, Issue[]>
): number {
  const blockMap = new Map<string, { file: string; line: number; text: string }[]>();
  const windowSize = 6;

  for (const file of files.filter((f) => !f.analysis.isTest)) {
    const lines = file.source.split('\n').map(normalizeLine);
    for (let i = 0; i <= lines.length - windowSize; i++) {
      const block = lines.slice(i, i + windowSize);
      if (block.some((line) => line.length < 6)) continue;
      const joined = block.join('\n');
      if (joined.length < 120) continue;
      // Key on a digest, not the block text: keeping every 6-line window of
      // every file in memory grew with the square of project size.
      const key = createHash('sha1').update(joined).digest('base64');
      const existing = blockMap.get(key) ?? [];
      existing.push({ file: file.analysis.file, line: i + 1, text: block[0] });
      blockMap.set(key, existing);
    }
  }

  let duplicateBlocks = 0;
  let emitted = 0;
  const reportedPairs = new Set<string>();
  for (const occurrences of blockMap.values()) {
    const uniqueFiles = new Set(occurrences.map((o) => o.file));
    if (uniqueFiles.size < 2) continue;

    const first = occurrences[0];
    const others = Array.from(uniqueFiles)
      .filter((file) => file !== first.file)
      .slice(0, 3)
      .map((file) => path.basename(file));
    const pairKey = [path.basename(first.file), ...others].sort().join('|');
    if (reportedPairs.has(pairKey)) continue;
    reportedPairs.add(pairKey);

    duplicateBlocks++;
    if (emitted >= 20) continue;

    addIssue(issuesByFile, {
      type: 'duplicate-logic',
      ruleId: 'duplicate-logic/repeated-block',
      severity: 'medium',
      file: first.file,
      line: first.line,
      description: `Repeated logic block also appears in ${others.join(', ')}; copy-paste drift can hide bugs.`,
      confidence: 0.76,
      snippet: first.text,
    });
    emitted++;
  }

  return duplicateBlocks;
}

export function runProjectAnalyzers(
  files: ProjectAnalyzerFile[],
  options: ProjectAnalyzerOptions = {}
): ProjectAnalyzerResult {
  const issuesByFile = new Map<string, Issue[]>();

  const sourceFilesWithoutTests = analyzeTestGaps(files, issuesByFile, options.externalTests);
  const dependencyEdges = analyzeDependencies(files, issuesByFile);
  const duplicateBlocks = analyzeDuplicates(files, issuesByFile);

  return {
    issuesByFile,
    duplicateBlocks,
    sourceFilesWithoutTests,
    dependencyEdges,
  };
}
