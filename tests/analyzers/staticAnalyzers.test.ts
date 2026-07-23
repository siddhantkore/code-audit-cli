import { getSnippet, parseSource } from '../../src/engine/parser';
import { analyzeExecutionAwareness } from '../../src/analyzers/static/executionAwareness';
import { analyzeRobustness } from '../../src/analyzers/static/robustness';

function parseOrThrow(source: string, filePath: string) {
  const ast = parseSource(source, filePath);
  if (!ast) throw new Error(`Failed to parse ${filePath}`);
  return ast;
}

describe('static analyzers', () => {
  /**
   * Method: verify analyzer snippets include enough surrounding code for repair prompts.
   * This protects the default context used by every analyzer call.
   */
  it('returns three lines of snippet context by default', () => {
    const source = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'].join('\n');

    expect(getSnippet(source, 4)).toBe(
      ['one', 'two', 'three', 'four', 'five', 'six', 'seven'].join('\n')
    );
  });

  /**
   * Method: verify light execution awareness without executing project code.
   * The analyzer should catch unused public inputs and exported constant outputs.
   */
  it('detects unused parameters and constant output in exported functions', () => {
    const source = `
      export function status(userId: string, _context: unknown) {
        return "ok";
      }
    `;
    const ast = parseOrThrow(source, 'example.ts');

    const issues = analyzeExecutionAwareness(ast, '/project/example.ts', source);

    expect(issues.map((issue) => issue.type)).toEqual(
      expect.arrayContaining(['unused-parameter', 'constant-output'])
    );
    expect(issues.find((issue) => issue.type === 'unused-parameter')?.description).toContain(
      'userId'
    );
  });

  /**
   * Method: verify function-name and public-surface handling for CommonJS, object methods, and class methods.
   * This protects static execution awareness across the JavaScript styles users are likely to scan.
   */
  it('detects CJS constant exports and names object/class methods in unused-parameter findings', () => {
    const source = `
      module.exports.status = function status(input) {
        return "ok";
      };
      const handlers = {
        normalize(value) {
          return "same";
        }
      };
      class Formatter {
        label(text) {
          return "label";
        }
      }
    `;
    const ast = parseOrThrow(source, 'example.js');

    const issues = analyzeExecutionAwareness(ast, '/project/example.js', source);
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'constant-output',
          description: expect.stringContaining("Exported function 'status'"),
        }),
        expect.objectContaining({
          type: 'unused-parameter',
          description: expect.stringContaining("Function 'normalize'"),
        }),
        expect.objectContaining({
          type: 'unused-parameter',
          description: expect.stringContaining("Function 'label'"),
        }),
      ])
    );
    expect(descriptions).toContain('input');
    expect(descriptions).toContain('value');
    expect(descriptions).toContain('text');
  });

  /**
   * Method: verify missing error handling signals risky runtime paths.
   * This protects JSON parsing and empty catch detection.
   */
  it('detects JSON.parse outside try/catch and empty catch blocks', () => {
    const source = `
      export function parse(raw) {
        try {
          risky();
        } catch (err) {
        }
        return JSON.parse(raw);
      }
    `;
    const ast = parseOrThrow(source, 'example.js');

    const issues = analyzeRobustness(ast, '/project/example.js', source);

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'missing-error-handling',
          severity: 'high',
          description: expect.stringContaining('Empty catch block'),
        }),
        expect.objectContaining({
          type: 'missing-error-handling',
          severity: 'medium',
          description: expect.stringContaining('JSON.parse()'),
        }),
      ])
    );
  });

  /**
   * Method: verify I/O and promise handling both positive and negative paths.
   * This guards against noisy findings when callers use try/catch or .catch().
   */
  it('detects unhandled I/O and promise chains while respecting handled calls', () => {
    const source = `
      async function unsafe(raw) {
        await fetch("/api");
        readFile("data.json");
        return fetch("/next").then(r => r.json());
      }
      async function safe(raw) {
        try {
          await fetch("/api");
        } catch (err) {
          return null;
        }
        return fetch("/next").then(r => r.json()).catch(() => null);
      }
    `;
    const ast = parseOrThrow(source, 'io.js');

    const issues = analyzeRobustness(ast, '/project/io.js', source);
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(descriptions).toContain("fetch()' has no obvious try/catch");
    expect(descriptions).toContain("readFile()' has no obvious try/catch");
    expect(descriptions).toContain('Promise .then() chain has no visible .catch()');
    expect(
      issues.filter((issue) => issue.line === 3 && issue.snippet?.includes('await fetch("/api");'))
    ).toHaveLength(1);
    expect(issues.some((issue) => issue.snippet?.includes('catch(() => null)'))).toBe(false);
  });

  /**
   * Method: verify a safe JSON.parse shape does not produce a false positive.
   * This keeps robustness checks from punishing explicit try/catch handling.
   */
  it('does not flag JSON.parse when it is inside try/catch', () => {
    const source = `
      export function parse(raw) {
        try {
          return JSON.parse(raw);
        } catch (err) {
          return null;
        }
      }
    `;
    const ast = parseOrThrow(source, 'example.js');

    const issues = analyzeRobustness(ast, '/project/example.js', source);

    expect(issues.some((issue) => issue.description.includes('JSON.parse()'))).toBe(false);
  });
});
