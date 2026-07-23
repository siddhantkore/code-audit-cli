import { runProjectAnalyzers, ProjectAnalyzerFile } from '../../src/analyzers/project';
import { collectFileFacts } from '../../src/engine/facts';
import { applyIssueIntelligence } from '../../src/engine/issueIntelligence';
import { parseSource } from '../../src/engine/parser';
import { FileAnalysis, Issue } from '../../src/types';

function parseOrThrow(source: string, filePath: string) {
  const ast = parseSource(source, filePath);
  if (!ast) throw new Error(`Failed to parse ${filePath}`);
  return ast;
}

function analysis(relativePath: string, overrides: Partial<FileAnalysis> = {}): FileAnalysis {
  const file = `/project/${relativePath}`;
  return {
    file,
    relativePath,
    issues: [],
    isTest: false,
    linesOfCode: 20,
    imports: [],
    exports: [],
    functions: [],
    ...overrides,
  };
}

function projectFile(
  relativePath: string,
  source: string,
  overrides: Partial<FileAnalysis> = {}
): ProjectAnalyzerFile {
  return {
    analysis: analysis(relativePath, overrides),
    source,
  };
}

function issue(type: Issue['type'], file: string, line = 1, extra: Partial<Issue> = {}): Issue {
  return {
    type,
    severity: 'medium',
    file,
    line,
    description: `${type} finding`,
    confidence: 0.7,
    snippet: 'const value = true;',
    ...extra,
  };
}

describe('facts, project analysis, and issue intelligence', () => {
  /**
   * Method: collect file facts from mixed ESM and CommonJS syntax.
   * This protects project-level test-gap and dependency analysis from missing exports/imports.
   */
  it('collects imports, requires, exports, assignments, and function names', () => {
    const source = `
      import fs from "fs";
      const service = require("./service");
      export function named() { return service; }
      export const value = () => fs;
      export { value as renamed };
      export default class Runner {}
      exports.helper = function helper() {};
      module.exports.extra = () => true;
      const localArrow = () => false;
      const obj = { method() { return true; } };
    `;

    const facts = collectFileFacts(parseOrThrow(source, 'facts.js'));

    expect(facts.imports).toEqual(expect.arrayContaining(['./service', 'fs']));
    expect(facts.exports).toEqual(
      expect.arrayContaining(['named', 'renamed', 'Runner', 'helper', 'extra'])
    );
    expect(facts.functions).toEqual(
      expect.arrayContaining(['named', 'value', 'helper', 'extra', 'localArrow', 'method'])
    );
  });

  /**
   * Method: exercise cross-file project analysis with dependency cycles, high fan-in, duplicate blocks, and missing tests.
   * This protects behavior that a single-file analyzer cannot see.
   */
  it('detects missing test surfaces, circular dependencies, high fan-in, and duplicate blocks', () => {
    const repeatedBlock = `
      const total = items.reduce((sum, item) => sum + item.price, 0);
      const tax = total * 0.18;
      const discount = total > 100 ? 10 : 0;
      const payable = total + tax - discount;
      const status = payable > 0 ? "open" : "closed";
      return { total, tax, discount, payable, status };
    `;
    const files: ProjectAnalyzerFile[] = [
      projectFile('src/a.ts', `import { b } from "./b"; export function a(){ return b(); }`, {
        imports: ['./b'],
        exports: ['a'],
        functions: ['a'],
      }),
      projectFile('src/b.ts', `import { a } from "./a"; export function b(){ return a(); }`, {
        imports: ['./a'],
        exports: ['b'],
        functions: ['b'],
      }),
      projectFile('src/fan.ts', 'export const fan = true;', {
        imports: Array.from({ length: 16 }, (_, index) => `dep-${index}`),
        exports: ['fan'],
        functions: [],
      }),
      projectFile('src/one.ts', `export function calcOne(items){${repeatedBlock}}`, {
        exports: ['calcOne'],
        functions: ['calcOne'],
      }),
      projectFile('src/two.ts', `export function calcTwo(items){${repeatedBlock}}`, {
        exports: ['calcTwo'],
        functions: ['calcTwo'],
      }),
      projectFile(
        'src/a.test.ts',
        'import { a } from "./a"; test("a", () => expect(a).toBeDefined());',
        {
          isTest: true,
          imports: ['./a'],
        }
      ),
    ];

    const result = runProjectAnalyzers(files);
    const allIssues = Array.from(result.issuesByFile.values()).flat();
    const descriptions = allIssues.map((item) => item.description).join('\n');

    expect(result.dependencyEdges).toBe(3);
    expect(result.duplicateBlocks).toBeGreaterThanOrEqual(1);
    expect(result.sourceFilesWithoutTests).toBeGreaterThanOrEqual(3);
    expect(descriptions).toContain('Circular dependency detected');
    expect(descriptions).toContain('high fan-in');
    expect(descriptions).toContain('Repeated logic block');
    expect(descriptions).toContain('No nearby or importing test file found');
    expect(
      allIssues.some(
        (item) => item.file.endsWith('/src/a.ts') && item.type === 'missing-test-coverage'
      )
    ).toBe(false);
  });

  /**
   * Method: verify cross-file import validation catches generated paths that do not exist.
   * This protects the hallucination signal that requires project-level file knowledge.
   */
  it('flags unresolved relative imports while ignoring non-source asset imports', () => {
    const files: ProjectAnalyzerFile[] = [
      projectFile(
        'src/service.ts',
        `
        import { missing } from "./missing";
        import styles from "./service.css";
        export function service() { return missing; }
      `,
        {
          imports: ['./missing', './service.css'],
          exports: ['service'],
          functions: ['service'],
        }
      ),
    ];

    const result = runProjectAnalyzers(files);
    const allIssues = Array.from(result.issuesByFile.values()).flat();

    expect(allIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'hallucination-pattern',
          severity: 'high',
          description: expect.stringContaining("Relative import './missing' does not resolve"),
        }),
      ])
    );
    expect(allIssues.some((item) => item.description.includes('service.css'))).toBe(false);
  });

  /**
   * Method: verify issue intelligence transforms raw findings into actionable report data.
   * This covers suppressions, false-positive downgrades, confidence calibration, grouping, and hotspots.
   */
  it('calibrates, suppresses, groups, and ranks issues by project impact', () => {
    const files = [
      analysis('src/config.ts', {
        issues: [
          issue('hardcoded-data', '/project/src/config.ts', 2, {
            description: "Variable 'formats' is assigned a hardcoded array of 3 items.",
            snippet: "const supportedFormats = ['jpg', 'png', 'webp'];",
          }),
          issue('missing-error-handling', '/project/src/config.ts', 3, {
            snippet: 'return request("/users")',
          }),
          issue('secret-risk', '/project/src/config.ts', 4, {
            fingerprint: 'known-secret',
          }),
        ],
      }),
      analysis('src/__tests__/setup.test.ts', {
        isTest: true,
        issues: [
          issue('side-effect', '/project/src/__tests__/setup.test.ts', 1, {
            severity: 'high',
            description: 'Global state mutation in tests',
            snippet: 'global.fetch = jest.fn()',
          }),
        ],
      }),
      analysis('src/generated.ts', {
        issues: [issue('duplicate-logic', '/project/src/generated.ts', 1)],
      }),
    ];
    const sources = new Map([
      [
        '/project/src/config.ts',
        'const supportedFormats = ["jpg", "png", "webp"];\nreturn request("/users");',
      ],
      ['/project/src/__tests__/setup.test.ts', 'global.fetch = jest.fn();'],
      ['/project/src/generated.ts', '// code-audit-ignore-file\nconst x = true;'],
    ]);

    const result = applyIssueIntelligence({
      projectPath: '/project',
      files,
      sources,
      config: {
        ignoreFingerprints: ['known-secret'],
      },
      cliIgnoreRules: [],
    });

    const configListIssue = result.activeIssues.find((item) => item.type === 'hardcoded-data');
    const requestIssue = result.activeIssues.find((item) => item.type === 'missing-error-handling');
    const testSideEffect = result.activeIssues.find((item) => item.type === 'side-effect');

    expect(configListIssue).toEqual(
      expect.objectContaining({
        severity: 'low',
        confidence: 0.62,
        confidenceReason: expect.stringContaining('Downgraded'),
      })
    );
    expect(requestIssue).toEqual(
      expect.objectContaining({
        confidence: 0.62,
        confidenceReason: expect.stringContaining('shared request wrapper'),
      })
    );
    expect(testSideEffect?.rank).toBeGreaterThanOrEqual(82);
    expect(result.suppressedIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'secret-risk', suppressedBy: 'config' }),
        expect.objectContaining({ type: 'duplicate-logic', suppressedBy: 'inline' }),
      ])
    );
    expect(result.issueGroups.length).toBeGreaterThan(0);
    expect(result.priorityGroups[0].rank).toBeGreaterThanOrEqual(
      result.priorityGroups.at(-1)?.rank ?? 0
    );
    expect(result.hotspots[0].relativePath).toBe('src/__tests__/setup.test.ts');
  });

  /**
   * Method: verify lower-priority calibration and alternate suppression routes.
   * This protects config-file downgrades, JSX duplicate downgrades, CLI suppression, and config file globs.
   */
  it('downgrades config/test-noise cases and supports CLI and file-pattern suppressions', () => {
    const files = [
      analysis('eslint.config.js', {
        issues: [
          issue('missing-test-coverage', '/project/eslint.config.js', 1, {
            severity: 'high',
            description:
              'Project has no test files; this source surface has no regression safety net.',
          }),
        ],
      }),
      analysis('src/Chart.tsx', {
        issues: [
          issue('duplicate-logic', '/project/src/Chart.tsx', 5, {
            snippet: '<ResponsiveContainer width="100%" height="100%">',
          }),
          issue('hallucination-pattern', '/project/src/Chart.tsx', 6),
        ],
      }),
      analysis('src/generated/client.ts', {
        issues: [issue('secret-risk', '/project/src/generated/client.ts', 1)],
      }),
    ];
    const sources = new Map([
      ['/project/eslint.config.js', 'module.exports = [];'],
      ['/project/src/Chart.tsx', '<ResponsiveContainer width="100%" height="100%">'],
      ['/project/src/generated/client.ts', 'const secret = "x";'],
    ]);

    const result = applyIssueIntelligence({
      projectPath: '/project',
      files,
      sources,
      config: {
        ignoreFiles: ['src/generated/*'],
      },
      cliIgnoreRules: ['hallucination-pattern'],
    });

    expect(result.activeIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'missing-test-coverage',
          severity: 'low',
          confidenceReason: expect.stringContaining('configuration file'),
        }),
        expect.objectContaining({
          type: 'duplicate-logic',
          severity: 'low',
          confidenceReason: expect.stringContaining('UI/chart scaffolding'),
        }),
      ])
    );
    expect(result.suppressedIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'secret-risk', suppressedBy: 'config' }),
        expect.objectContaining({ type: 'hallucination-pattern', suppressedBy: 'cli' }),
      ])
    );
  });
});
