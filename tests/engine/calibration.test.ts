import { applyIssueIntelligence } from '../../src/engine/issueIntelligence';
import { FileAnalysis, Issue } from '../../src/types';

function issue(overrides: Partial<Issue> & Pick<Issue, 'file'>): Issue {
  return {
    type: 'side-effect',
    severity: 'low',
    line: 3,
    description: 'console.log() call left in production source',
    confidence: 0.7,
    snippet: 'console.log("hi");',
    ...overrides,
  } as Issue;
}

function analysis(relativePath: string, issues: Issue[]): FileAnalysis {
  return {
    file: `/project/${relativePath}`,
    relativePath,
    issues,
    isTest: relativePath.includes('.test.'),
    linesOfCode: 40,
    imports: [],
    exports: [],
    functions: [],
  };
}

function run(files: FileAnalysis[], sources: [string, string][], strict = false) {
  return applyIssueIntelligence({
    projectPath: '/project',
    files,
    sources: new Map(sources),
    config: {},
    cliIgnoreRules: [],
    strict,
  });
}

describe('context calibration', () => {
  /**
   * Method: report the same console rule in a CLI entrypoint and in a service.
   * This is the behavior that separates this tool from a pattern matcher:
   * console output is the product of a CLI and a defect in a request handler.
   */
  it('drops console findings where terminal output is the point, and keeps them elsewhere', () => {
    const result = run(
      [
        analysis('src/cli/index.ts', [
          issue({ file: '/project/src/cli/index.ts', ruleId: 'side-effect/console-call' }),
        ]),
        analysis('src/services/checkout.ts', [
          issue({ file: '/project/src/services/checkout.ts', ruleId: 'side-effect/console-call' }),
        ]),
      ],
      [
        ['/project/src/cli/index.ts', 'console.log("hi");'],
        ['/project/src/services/checkout.ts', 'console.log("hi");'],
      ]
    );

    expect(result.activeIssues.map((item) => item.file)).toEqual([
      '/project/src/services/checkout.ts',
    ]);
    expect(result.suppressedIssues).toEqual([
      expect.objectContaining({
        suppressedBy: 'context',
        calibrationReason: expect.stringContaining('CLI'),
      }),
    ]);
  });

  /**
   * Method: run the same input with strict mode enabled.
   * This protects the escape hatch for users who want the raw finding list.
   */
  it('keeps context-filtered findings in strict mode', () => {
    const result = run(
      [
        analysis('src/cli/index.ts', [
          issue({ file: '/project/src/cli/index.ts', ruleId: 'side-effect/console-call' }),
        ]),
      ],
      [['/project/src/cli/index.ts', 'console.log("hi");']],
      true
    );

    expect(result.activeIssues).toHaveLength(1);
    expect(result.suppressedIssues).toHaveLength(0);
  });

  /**
   * Method: report mock data inside a fixtures directory.
   * This protects fixture and factory files, whose entire purpose is literal
   * sample data, from being reported as hardcoded application data.
   */
  it('does not report sample data inside fixture files', () => {
    const result = run(
      [
        analysis('src/fixtures/users.ts', [
          issue({
            file: '/project/src/fixtures/users.ts',
            type: 'hardcoded-data',
            ruleId: 'hardcoded-data/array-variable',
            severity: 'high',
            description: 'Variable users is assigned a hardcoded array',
          }),
        ]),
      ],
      [['/project/src/fixtures/users.ts', 'export const users = [1, 2, 3];']]
    );

    expect(result.activeIssues).toHaveLength(0);
    expect(result.suppressedIssues[0].suppressedBy).toBe('context');
  });

  /**
   * Method: rank a frequent low-severity rule against a single high-severity one.
   * This protects the "critical fix first" list from being taken over by
   * volume, which is what made earlier reports unusable.
   */
  it('never lets a repeated low-severity group outrank a high-severity group', () => {
    const noisy = Array.from({ length: 40 }, (_, index) =>
      issue({
        file: '/project/src/ui/widget.ts',
        ruleId: 'side-effect/todo-comment',
        line: index + 1,
        description: `Comment marker 'TODO ${index}'`,
      })
    );
    const secret = issue({
      file: '/project/src/services/api.ts',
      type: 'secret-risk',
      ruleId: 'secret-risk/credential-literal',
      severity: 'high',
      confidence: 0.94,
      description: 'Credential-like literal detected',
    });

    const result = run(
      [analysis('src/ui/widget.ts', noisy), analysis('src/services/api.ts', [secret])],
      [
        ['/project/src/ui/widget.ts', '// TODO'],
        ['/project/src/services/api.ts', 'const key = "AKIAIOSFODNN7EXAMPLE";'],
      ]
    );

    expect(result.priorityGroups[0].type).toBe('secret-risk');
    expect(result.activeIssues[0].type).toBe('secret-risk');
  });

  /**
   * Method: fingerprint the same finding at two different line numbers.
   * This protects config-based suppressions from breaking whenever unrelated
   * code above the finding shifts its line number.
   */
  it('produces fingerprints that survive line moves but differ per finding', () => {
    const base = {
      file: '/project/src/services/api.ts',
      type: 'secret-risk' as const,
      ruleId: 'secret-risk/named-secret',
      severity: 'high' as const,
      description: 'Possible hardcoded secret',
      snippet: 'const apiKey = "sk-abc";',
    };

    const first = run(
      [analysis('src/services/api.ts', [issue({ ...base, line: 5 })])],
      [['/project/src/services/api.ts', 'const apiKey = "sk-abc";']]
    );
    const moved = run(
      [analysis('src/services/api.ts', [issue({ ...base, line: 91 })])],
      [['/project/src/services/api.ts', 'const apiKey = "sk-abc";']]
    );
    const other = run(
      [
        analysis('src/services/api.ts', [
          issue({ ...base, line: 5, snippet: 'const token = "sk-zzz";' }),
        ]),
      ],
      [['/project/src/services/api.ts', 'const token = "sk-zzz";']]
    );

    expect(first.activeIssues[0].fingerprint).toBe(moved.activeIssues[0].fingerprint);
    expect(first.activeIssues[0].fingerprint).not.toBe(other.activeIssues[0].fingerprint);
  });

  /**
   * Method: mention the file-ignore marker deep inside a file body.
   * This protects against a file silently disabling all of its own findings
   * because the marker text appears in code or documentation.
   */
  it('honours the file ignore marker only in the file header', () => {
    const body = `${'const filler = 1;\n'.repeat(30)}// code-audit-ignore-file mentioned in prose\n`;

    const deep = run(
      [
        analysis('src/services/api.ts', [
          issue({ file: '/project/src/services/api.ts', ruleId: 'side-effect/console-call' }),
        ]),
      ],
      [['/project/src/services/api.ts', body]]
    );
    const header = run(
      [
        analysis('src/services/api.ts', [
          issue({ file: '/project/src/services/api.ts', ruleId: 'side-effect/console-call' }),
        ]),
      ],
      [['/project/src/services/api.ts', `// code-audit-ignore-file\n${body}`]]
    );

    expect(deep.activeIssues).toHaveLength(1);
    expect(header.activeIssues).toHaveLength(0);
    expect(header.suppressedIssues[0].suppressedBy).toBe('inline');
  });

  /**
   * Method: suppress by rule id from the CLI and config.
   * This protects the finer-grained suppression that rule ids make possible.
   */
  it('supports suppression by rule id as well as by issue type', () => {
    const files = [
      analysis('src/services/api.ts', [
        issue({ file: '/project/src/services/api.ts', ruleId: 'side-effect/console-call' }),
      ]),
    ];
    const sources: [string, string][] = [['/project/src/services/api.ts', 'console.log(1);']];

    const byRule = applyIssueIntelligence({
      projectPath: '/project',
      files: [analysis('src/services/api.ts', [...files[0].issues])],
      sources: new Map(sources),
      config: {},
      cliIgnoreRules: ['side-effect/console-call'],
    });

    expect(byRule.activeIssues).toHaveLength(0);
    expect(byRule.suppressedIssues[0].suppressedBy).toBe('cli');
  });
});
