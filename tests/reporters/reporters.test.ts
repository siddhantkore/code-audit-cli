import * as fs from 'fs';
import { renderCLI } from '../../src/reporters/cli-reporter';
import { writeHTMLReport } from '../../src/reporters/html-reporter';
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
    hotspots: [{
      file: '/project/src/service.ts',
      relativePath: 'src/service.ts',
      rank: 88,
      issueCount: 1,
      highSeverity: 1,
      reasons: ['Missing Error Handling'],
    }],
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
    expect(run.tool.driver.rules).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'missing-error-handling' }),
      expect.objectContaining({ id: 'side-effect' }),
    ]));
    expect(run.results[0]).toEqual(expect.objectContaining({
      ruleId: 'missing-error-handling',
      level: 'error',
      message: { text: 'Unhandled fetch call' },
    }));
    expect(run.results[0].locations[0].physicalLocation.artifactLocation.uri).toBe('src/service.ts');
  });

  /**
   * Method: render CLI details with an explicit top limit.
   * This protects large-report output throttling without invoking the executable.
   */
  it('limits CLI issue details with top option', () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      renderCLI(result(), { top: 1 });
      const output = log.mock.calls.map(call => call.join(' ')).join('\n');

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
      const output = log.mock.calls.map(call => call.join(' ')).join('\n');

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
      const output = log.mock.calls.map(call => call.join(' ')).join('\n');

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
   * Method: build and write a dedicated fix prompt.
   * This protects the AI-ready markdown output independent from the HTML report.
   */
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
