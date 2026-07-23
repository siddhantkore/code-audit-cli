import * as fs from 'fs';
import { renderCLI } from '../../src/reporters/cli-reporter';
import { writeHTMLReport } from '../../src/reporters/html-reporter';
import { writeJSONReport } from '../../src/reporters/json-reporter';
import { buildSARIF } from '../../src/reporters/sarif-reporter';
import { buildMarkdownReport, writeMarkdownReport } from '../../src/reporters/markdown-reporter';
import { buildFixPrompt, writeFixPromptReport } from '../../src/reporters/fix-prompt-reporter';
import { AuditResult, Issue } from '../../src/types';
import { createTempProject } from '../helpers/tempProject';

function issue(overrides: Partial<Issue> = {}): Issue {
  return {
    type: 'missing-error-handling',
    severity: 'high',
    file: '/project/src/service.ts',
    line: 3,
    description: 'Unhandled fetch call',
    confidence: 0.9,
    rank: 88,
    snippet: 'await fetch("/api");',
    ...overrides,
  };
}

function result(overrides: Partial<AuditResult> = {}): AuditResult {
  const issues = [
    issue(),
    issue({
      type: 'side-effect',
      severity: 'medium',
      file: '/project/src/worker.ts',
      line: 8,
      description: 'Fire-and-forget async call',
      rank: 75,
    }),
  ];

  return {
    projectPath: '/project',
    timestamp: '2026-05-14T00:00:00.000Z',
    score: 62,
    risk: 'medium',
    subScores: {
      dataIntegrity: 90,
      testReliability: 60,
      logicRobustness: 55,
      sideEffectSafety: 70,
    },
    scoreExplanation: {
      weights: {
        dataIntegrity: 0.3,
        testReliability: 0.3,
        logicRobustness: 0.25,
        sideEffectSafety: 0.15,
      },
      deductions: [{ score: 'logicRobustness', points: 12, reason: 'risky paths' }],
      notes: [],
    },
    metrics: {
      totalLinesOfCode: 42,
      filesWithIssues: 2,
      sourceFilesWithoutTests: 1,
      dependencyEdges: 1,
      duplicateBlocks: 0,
    },
    files: [],
    issues,
    suppressedIssues: [],
    issueGroups: [],
    priorityGroups: [],
    hotspots: [
      {
        file: '/project/src/service.ts',
        relativePath: 'src/service.ts',
        rank: 88,
        issueCount: 1,
        highSeverity: 1,
        reasons: ['Missing Error Handling'],
      },
    ],
    summary: {
      totalFiles: 2,
      totalIssues: issues.length,
      highSeverity: 1,
      mediumSeverity: 1,
      lowSeverity: 0,
      testFiles: 0,
      sourceFiles: 2,
      suppressedIssues: 0,
    },
    notes: [],
    recommendations: ['Add error handling.'],
    ...overrides,
  };
}

describe('reporters', () => {
  /**
   * Method: build SARIF from a representative audit result.
   * This protects rule mapping, severity levels, and source locations for code-scanning integrations.
   */
  it('builds SARIF with rules and locations', () => {
    const sarif = buildSARIF(result()) as any;
    const run = sarif.runs[0];

    expect(sarif.version).toBe('2.1.0');
    expect(run.tool.driver.rules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'missing-error-handling' }),
        expect.objectContaining({ id: 'side-effect' }),
      ])
    );
    expect(run.results[0]).toEqual(
      expect.objectContaining({
        ruleId: 'missing-error-handling',
        level: 'error',
        message: { text: 'Unhandled fetch call' },
      })
    );
    expect(run.results[0].locations[0].physicalLocation.artifactLocation.uri).toBe(
      'src/service.ts'
    );
  });

  /**
   * Method: inspect the SARIF fields that code-scanning platforms consume.
   * This protects alert de-duplication (partial fingerprints), alert ordering
   * (security-severity), and human-readable rule help.
   */
  it('emits SARIF fingerprints, severity metadata, and rule help', () => {
    const sarif = buildSARIF(
      result({
        issues: [issue({ fingerprint: 'abc123', ruleId: 'missing-error-handling/io-call' })],
      })
    ) as any;
    const run = sarif.runs[0];

    expect(run.results[0].partialFingerprints).toEqual({ codeAuditFingerprint: 'abc123' });
    expect(run.results[0].properties['security-severity']).toBe('7.0');
    expect(run.results[0].properties.ruleId).toBe('missing-error-handling/io-call');
    expect(run.results[0].rank).toBe(88);
    expect(run.tool.driver.rules[0].help.text.length).toBeGreaterThan(10);
    expect(run.tool.driver.rules[0].shortDescription.text).not.toBe('missing-error-handling');
  });

  /**
   * Method: write two reports from results generated in the same second.
   * This protects report history from being silently overwritten.
   */
  it('writes distinct report files for runs within the same second', () => {
    const project = createTempProject('code-audit-timestamps-');
    try {
      const first = writeMarkdownReport(
        result({ timestamp: '2026-05-14T00:00:00.100Z' }),
        project.root
      );
      const second = writeMarkdownReport(
        result({ timestamp: '2026-05-14T00:00:00.900Z' }),
        project.root
      );

      expect(first).not.toBe(second);
      expect(fs.existsSync(first)).toBe(true);
      expect(fs.existsSync(second)).toBe(true);
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: render scan notes into the console and markdown outputs.
   * This protects warnings such as "tests live outside the scanned path" from
   * being visible only in the JSON report.
   */
  it('surfaces scan notes in CLI and markdown output', () => {
    const withNotes = result({ notes: ['Tests were found outside the scanned path.'] });
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      renderCLI(withNotes, { mode: 'summary' });
      const output = log.mock.calls.map((call) => call.join(' ')).join('\n');
      expect(output).toContain('Tests were found outside the scanned path.');
    } finally {
      log.mockRestore();
    }

    expect(buildMarkdownReport(withNotes)).toContain('## Scan Notes');
  });

  /**
   * Method: render CLI details with an explicit top limit.
   * This protects large-report output throttling without invoking the executable.
   */
  it('limits CLI issue details with top option', () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      renderCLI(result(), { top: 1 });
      const output = log.mock.calls.map((call) => call.join(' ')).join('\n');

      expect(output).toContain('Showing top 1 ranked issues');
      expect(output).toContain('Unhandled fetch call');
      expect(output).not.toContain('Fire-and-forget async call');
    } finally {
      log.mockRestore();
    }
  });

  /**
   * Method: render concise CLI output by default.
   * This protects terminal output from expanding into every detailed section.
   */
  it('renders concise CLI output with issue type summary by default', () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      renderCLI(result());
      const output = log.mock.calls.map((call) => call.join(' ')).join('\n');

      expect(output).toContain('ISSUE TYPES');
      expect(output).toContain('missing-error-handling');
      expect(output).toContain('side-effect');
      expect(output).toContain('ISSUE DETAILS');
      expect(output).not.toContain('RECOMMENDATIONS');
      expect(output).not.toContain('CRITICAL FIX FIRST');
    } finally {
      log.mockRestore();
    }
  });

  /**
   * Method: render summary-only CLI output for report-generating modes.
   * This protects --all from printing full recommendations and issue details.
   */
  it('renders summary CLI output without issue details', () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      renderCLI(result(), { mode: 'summary' });
      const output = log.mock.calls.map((call) => call.join(' ')).join('\n');

      expect(output).toContain('TRUST SCORE');
      expect(output).toContain('ISSUE TYPES');
      expect(output).not.toContain('ISSUE DETAILS');
      expect(output).not.toContain('RECOMMENDATIONS');
      expect(output).toContain('generated report files');
    } finally {
      log.mockRestore();
    }
  });

  /**
   * Method: write HTML and inspect the generated content.
   * This protects zero-browser report generation, hotspot links, and the AI-fix prompt section.
   */
  it('writes HTML with fix prompt and clickable hotspot paths', () => {
    const project = createTempProject('code-audit-report-');
    try {
      const filePath = writeHTMLReport(result(), project.root);
      const html = fs.readFileSync(filePath, 'utf-8');

      expect(html).toContain('Fix Prompt');
      expect(html).toContain('Code Audit Fix Prompt');
      expect(html).toContain('href="src/service.ts"');
      expect(html).toContain('await fetch(&quot;/api&quot;);');
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: build and write markdown reports.
   * This protects the standalone human-readable report format.
   */
  it('builds and writes markdown report content', () => {
    const project = createTempProject('code-audit-markdown-');
    try {
      const markdown = buildMarkdownReport(result());
      expect(markdown).toContain('# Code Audit Report');
      expect(markdown).toContain('## Issue Types');
      expect(markdown).toContain('missing-error-handling: 1');
      expect(markdown).toContain('## Fix Prompt');

      const filePath = writeMarkdownReport(result(), project.root);
      const written = fs.readFileSync(filePath, 'utf-8');
      expect(filePath).toMatch(/\.md$/);
      expect(written).toContain('Unhandled fetch call');
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: write the JSON report and read it back.
   * This protects the machine-readable contract other tools consume: relative
   * paths, rule ids, fingerprints, and suppression reasons.
   */
  it('writes JSON with relative paths, rule ids, and suppression detail', () => {
    const project = createTempProject('code-audit-json-');
    try {
      const filePath = writeJSONReport(
        result({
          notes: ['Tests were found outside the scanned path.'],
          suppressedIssues: [
            issue({
              severity: 'low',
              ruleId: 'side-effect/console-call',
              suppressedBy: 'context',
              calibrationReason: 'Console output is expected in a CLI entrypoint.',
            }),
          ],
        }),
        project.root
      );
      const report = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

      expect(filePath).toMatch(/\.json$/);
      expect(report.schemaVersion).toBe(2);
      expect(report.notes).toEqual(['Tests were found outside the scanned path.']);
      expect(report.issues[0].file).toBe('src/service.ts');
      expect(report.issues[0].file.startsWith('/')).toBe(false);
      expect(report.issues[0].confidence).toBe(0.9);
      expect(report.suppressedIssues[0]).toEqual(
        expect.objectContaining({
          suppressedBy: 'context',
          ruleId: 'side-effect/console-call',
          calibrationReason: expect.stringContaining('CLI'),
        })
      );
    } finally {
      project.cleanup();
    }
  });

  /**
   * Method: render the verbose console report.
   * This protects the sections that only `--verbose` prints.
   */
  it('renders full CLI output with groups, hotspots, breakdown, and recommendations', () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      renderCLI(
        result({
          issueGroups: [
            {
              id: 'missing-error-handling/io-call:src',
              title: 'Missing Error Handling (1 occurrence)',
              type: 'missing-error-handling',
              severity: 'high',
              rank: 90,
              count: 1,
              files: ['src/service.ts'],
              representative: issue(),
              impact: 'Failures become crashes.',
              recommendation: 'Add try/catch.',
              issueIndexes: [0],
            },
          ],
          priorityGroups: [
            {
              id: 'missing-error-handling/io-call:src',
              title: 'Missing Error Handling (1 occurrence)',
              type: 'missing-error-handling',
              severity: 'high',
              rank: 90,
              count: 1,
              files: ['src/service.ts'],
              representative: issue(),
              impact: 'Failures become crashes.',
              recommendation: 'Add try/catch.',
              issueIndexes: [0],
            },
          ],
        }),
        { mode: 'full' }
      );
      const output = log.mock.calls.map((call) => call.join(' ')).join('\n');

      expect(output).toContain('CRITICAL FIX FIRST');
      expect(output).toContain('HOTSPOTS');
      expect(output).toContain('SCORE BREAKDOWN');
      expect(output).toContain('RECOMMENDATIONS');
      expect(output).toContain('Add error handling.');
    } finally {
      log.mockRestore();
    }
  });

  /**
   * Method: build and write a dedicated fix prompt.
   * This protects the AI-ready markdown output independent from the HTML report.
   */
  /**
   * Method: build a fix prompt for a project with far more findings than a
   * prompt can carry.
   * This keeps the AI-ready output pasteable: an uncapped prompt on a large
   * project ran to thousands of findings and no longer fit in a context window.
   */
  it('caps the fix prompt to the highest-priority findings', () => {
    const many = Array.from({ length: 400 }, (_, index) =>
      issue({ line: index + 1, rank: index, file: `/project/src/mod${index % 20}.ts` })
    );
    const prompt = buildFixPrompt(result({ issues: many }));
    const findingLines = prompt.split('\n').filter((line) => /^\d+\. Line /.test(line));

    expect(findingLines.length).toBeLessThanOrEqual(120);
    expect(prompt).toContain('highest-priority findings of 400');
    // Highest-ranked findings must survive the cap.
    expect(prompt).toContain('Line 400 -');
  });

  it('builds and writes dedicated fix prompt', () => {
    const project = createTempProject('code-audit-fix-prompt-');
    try {
      const prompt = buildFixPrompt(result());
      expect(prompt).toContain('# Code Audit Fix Prompt');
      expect(prompt).toContain('## src/service.ts');
      expect(prompt).toContain('Line 3 - missing-error-handling');
      expect(prompt).toContain('await fetch("/api");');
      expect(prompt).toContain('Fire-and-forget async call');

      const filePath = writeFixPromptReport(result(), project.root);
      const written = fs.readFileSync(filePath, 'utf-8');
      expect(filePath).toMatch(/\.fix-prompt\.md$/);
      expect(written).toContain('Please fix these code-audit findings file by file');
    } finally {
      project.cleanup();
    }
  });
});
