import { analyzeComplexity } from '../../src/analyzers/static/complexity';
import { analyzeHardcodedData } from '../../src/analyzers/static/hardcoded';
import { analyzeSecurity } from '../../src/analyzers/static/security';
import { analyzeSideEffects } from '../../src/analyzers/static/sideEffects';
import { analyzeRobustness } from '../../src/analyzers/static/robustness';
import { analyzeDeadLogic } from '../../src/analyzers/static/deadLogic';
import { analyzeExecutionAwareness } from '../../src/analyzers/static/executionAwareness';
import { analyzeFakeTests } from '../../src/analyzers/test/fakeTest';
import { collectFileFacts } from '../../src/engine/facts';
import { parseSource } from '../../src/engine/parser';

function parseOrThrow(source: string, filePath: string) {
  const ast = parseSource(source, filePath);
  if (!ast) throw new Error(`Failed to parse ${filePath}`);
  return ast;
}

describe('analyzer edge coverage', () => {
  /**
   * Method: exercise literal helper branches that identify generated constant outputs.
   * This protects template, undefined, negative number, and assignment-expression function handling.
   */
  it('detects constant literal-returning functions without double-counting data literals', () => {
    const source = `
      const status = () => \`ready\`;
      exports.count = function () {
        return -1;
      };
      function maybe(flag) {
        if (flag) return undefined;
        return "fallback";
      }
      function users() {
        return [{ id: 1, name: "A" }, { id: 2, name: "B" }, { id: 3, name: "C" }];
      }
    `;
    const issues = analyzeHardcodedData(
      parseOrThrow(source, 'literal.js'),
      '/project/literal.js',
      source
    );
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(descriptions).toContain("Function 'status' always returns hardcoded/literal data");
    expect(descriptions).toContain("Function 'method' always returns hardcoded/literal data");
    // `maybe(flag)` branches on its input: it is real logic with literal
    // fallbacks, not a stub, and calling it a mock was a false positive.
    expect(descriptions).not.toContain("Function 'maybe'");
    expect(issues.filter((issue) => issue.description.includes('hardcoded array'))).toHaveLength(1);
  });

  /**
   * Method: run the stub detector over predicates and lookup helpers.
   * This protects ordinary functions that return literals from being reported
   * as mock data.
   */
  it('does not report predicates or input-driven mappers as stubs', () => {
    const source = `
      function isEnabled(flag) {
        if (flag) return true;
        return false;
      }
      function levelFor(severity) {
        switch (severity) {
          case 'high': return 'error';
          case 'medium': return 'warning';
          default: return 'note';
        }
      }
    `;
    const issues = analyzeHardcodedData(
      parseOrThrow(source, 'predicates.js'),
      '/project/predicates.js',
      source
    );

    expect(
      issues.filter((issue) => issue.ruleId === 'hardcoded-data/literal-only-function')
    ).toHaveLength(0);
  });

  /**
   * Method: cover supported test-framework aliases and assertion-root variants.
   * This protects specify(), assert.ok(), and should-style assertion counting.
   */
  it('handles alternate test and assertion styles', () => {
    const source = `
      specify("uses assert member", () => { assert.ok(runThing()); });
      test("uses should chain", () => { value.should.equal(1); });
      context("real suite", () => {
        it("works", () => { expect(runThing()).toEqual(1); });
      });
    `;
    const issues = analyzeFakeTests(
      parseOrThrow(source, 'alt.test.ts'),
      '/project/alt.test.ts',
      source
    );

    expect(issues).toEqual([]);
  });

  /**
   * Method: exercise function naming and export collection across less common module forms.
   * This protects project analysis facts for CommonJS and anonymous default exports.
   */
  it('collects facts for string properties and anonymous default exports', () => {
    const source = `
      export default function () { return true; }
      module.exports["named"] = function namedExport() { return true; };
      const obj = { arrow: () => true };
      class Runner { run() { return true; } }
    `;
    const facts = collectFileFacts(parseOrThrow(source, 'facts.ts'));

    expect(facts.exports).toEqual(expect.arrayContaining(['default', 'named']));
    expect(facts.functions).toEqual(expect.arrayContaining(['named', 'arrow', 'run']));
  });

  /**
   * Method: cover complexity branch counters across loop, catch, ternary, and logical expressions.
   * This protects cyclomatic scoring beyond repeated if-statements.
   */
  it('counts loop, catch, ternary, and logical complexity', () => {
    const source = `
      function complex(value) {
        for (const item of value.items) {
          if (!item) continue;
          if (item.skip) continue;
          if (item.retry) continue;
          if (item.done) continue;
          while (item.active && value.enabled) {
            try {
              item.count = item.ok ? item.count + 1 : item.count - 1;
            } catch (err) {
              break;
            }
          }
        }
        return value.items.length;
      }
    `;
    const issues = analyzeComplexity(
      parseOrThrow(source, 'complex.ts'),
      '/project/complex.ts',
      source
    );

    expect(issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'high-complexity' })])
    );
  });

  /**
   * Method: verify production-only diagnostics and literal secret scanning avoid noisy safe cases.
   * This protects test-file console allowances and raw private-key string detection.
   */
  it('allows test console usage and detects private key literals', () => {
    const testIssues = analyzeSideEffects(
      parseOrThrow('test("logs", () => { console.warn("ok"); });', 'sample.test.ts'),
      '/project/sample.test.ts',
      'test("logs", () => { console.warn("ok"); });'
    );
    const keySource = 'send("-----BEGIN PRIVATE KEY-----abc");';
    const securityIssues = analyzeSecurity(
      parseOrThrow(keySource, 'key.ts'),
      '/project/key.ts',
      keySource
    );

    expect(testIssues.some((issue) => issue.description.includes('console.warn'))).toBe(false);
    expect(securityIssues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'secret-risk',
          description: expect.stringContaining('string literal'),
        }),
      ])
    );
  });

  /**
   * Method: exercise handled and unhandled robustness branches across identifier and member callees.
   * This protects noisy/error-prone promise handling logic.
   */
  it('detects unhandled robustness risks and respects handled promise chains', () => {
    const source = `
      async function load(db, fs) {
        axios("/api");
        db.execute("select 1");
        fs.writeFileSync("x", "y");
        request("/legacy").catch(() => null);
        return got("/ok").then(r => r.body).catch(() => "");
      }
      async function guarded(raw) {
        try {
          return JSON.parse(raw);
        } catch (err) {
          return null;
        }
      }
    `;
    const issues = analyzeRobustness(
      parseOrThrow(source, 'robust.ts'),
      '/project/robust.ts',
      source
    );
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(descriptions).toContain("axios()' has no obvious try/catch");
    expect(descriptions).toContain("execute()' has no obvious try/catch");
    expect(descriptions).toContain("writeFileSync()' has no obvious try/catch");
    expect(descriptions).not.toContain("request()' has no obvious try/catch");
    expect(descriptions).not.toContain('got()');
    expect(descriptions).not.toContain('JSON.parse()');
  });

  /**
   * Method: cover side-effect helpers with nested member names, computed properties, and safe chained async calls.
   * This protects member formatting and async call classification.
   */
  it('handles nested side-effect roots and chained async calls', () => {
    const source = `
      globalThis.app.config = {};
      process.env["TOKEN"] = "x";
      document["title"] = "x";
      const run = async () => true;
      run().finally(() => cleanup());
      setInterval("tick()", 100);
      new Function("return 1");
    `;
    const issues = analyzeSideEffects(
      parseOrThrow(source, 'effects.js'),
      '/project/effects.js',
      source
    );
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(descriptions).toContain('globalThis.app.config');
    expect(descriptions).toContain('process.env.TOKEN');
    expect(descriptions).toContain('document.title');
    expect(descriptions).toContain('setInterval() called with a string argument');
    expect(descriptions).toContain('new Function() detected');
    expect(descriptions).not.toContain("fire-and-forget async call 'run()'");
  });

  /**
   * Method: exercise safe dead-logic paths and literal duplicate handling together.
   * This protects loop escape handling and duplicate switch case reporting.
   */
  it('allows escaping infinite loops and reports only real dead logic', () => {
    const source = `
      function ok(flag) {
        while (true) {
          if (flag) break;
          return 1;
        }
        switch (flag) {
          case 1: return "one";
          case 2: return "two";
          default: return "other";
        }
      }
      function bad(kind) {
        switch (kind) {
          case 1: return "one";
          case 1: return "again";
        }
      }
    `;
    const issues = analyzeDeadLogic(
      parseOrThrow(source, 'dead-extra.ts'),
      '/project/dead-extra.ts',
      source
    );
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(descriptions).not.toContain('while(true) loop with no break/return');
    expect(descriptions).toContain("Duplicate switch case '1'");
    expect(descriptions).toContain('switch statement has no default branch');
  });

  /**
   * Method: cover public CommonJS assignment detection and constant-return helpers.
   * This protects medium severity public unused inputs and empty object/array constant returns.
   */
  it('detects public CommonJS unused parameters and constant empty outputs', () => {
    const source = `
      module.exports.helper = function helper(input) {
        return {};
      };
      module.exports = {
        other(unused) {
          return [];
        }
      };
    `;
    const issues = analyzeExecutionAwareness(
      parseOrThrow(source, 'exec-extra.js'),
      '/project/exec-extra.js',
      source
    );

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'unused-parameter',
          severity: 'medium',
          description: expect.stringContaining('input'),
        }),
        expect.objectContaining({
          type: 'constant-output',
          description: expect.stringContaining("Exported function 'helper'"),
        }),
      ])
    );
  });
});
