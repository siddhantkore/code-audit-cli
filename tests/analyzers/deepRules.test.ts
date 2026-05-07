import { analyzeComplexity } from '../../src/analyzers/static/complexity';
import { analyzeDeadLogic } from '../../src/analyzers/static/deadLogic';
import { analyzeHallucinationPatterns } from '../../src/analyzers/static/hallucination';
import { analyzeHardcodedData } from '../../src/analyzers/static/hardcoded';
import { analyzeSecurity } from '../../src/analyzers/static/security';
import { analyzeSideEffects } from '../../src/analyzers/static/sideEffects';
import { analyzeFakeTests } from '../../src/analyzers/test/fakeTest';
import { parseSource } from '../../src/engine/parser';
import { IssueType } from '../../src/types';

function parseOrThrow(source: string, filePath: string) {
  const ast = parseSource(source, filePath);
  if (!ast) throw new Error(`Failed to parse ${filePath}`);
  return ast;
}

function analyzeTypes(issues: { type: IssueType }[]): IssueType[] {
  return issues.map(issue => issue.type);
}

describe('deep static analyzer behavior', () => {
  /**
   * Method: exercise every fake-test rule family in one realistic test file.
   * This catches fake confidence in tests: pending tests, empty tests, no assertions, literal assertions, and always-true asserts.
   */
  it('detects fake, empty, pending, weak, and assertion-free tests', () => {
    const source = `
      test("pending");
      it("empty", () => {});
      test("no assertions", () => { const value = runThing(); });
      test("literal expect", () => { expect(true); });
      test("same literal", () => { expect(true).toBe(true); });
      test("assert true", () => { assert(true); });
      test("literal comparison", () => { assert(1 === 1); });
    `;
    const issues = analyzeFakeTests(parseOrThrow(source, 'sample.test.ts'), '/project/sample.test.ts', source);
    const descriptions = issues.map(issue => issue.description).join('\n');

    expect(analyzeTypes(issues)).toEqual(expect.arrayContaining([
      'empty-test',
      'no-assertion',
      'weak-assertion',
      'fake-test',
    ]));
    expect(descriptions).toContain('Pending test');
    expect(descriptions).toContain('Empty test body');
    expect(descriptions).toContain('has no assertions');
    expect(descriptions).toContain('expect(true).toBe(true)');
    expect(descriptions).toContain('assert(true)');
    expect(descriptions).toContain('assert(literal === literal)');
  });

  /**
   * Method: cover dead-code constructs that generated code commonly leaves behind.
   * This protects branch, loop, ternary, unreachable-code, and short-circuit detection.
   */
  it('detects constant branches, infinite loops, unreachable statements, and short-circuits', () => {
    const source = `
      function demo(flag) {
        if (true) { flag = 1; } else { flag = 2; }
        if (0) { flag = 3; }
        const choice = false ? "a" : "b";
        while (true) { flag++; }
        return choice;
        flag = false && expensive();
      }
    `;
    const issues = analyzeDeadLogic(parseOrThrow(source, 'dead.ts'), '/project/dead.ts', source);
    const descriptions = issues.map(issue => issue.description).join('\n');

    expect(analyzeTypes(issues)).toEqual(expect.arrayContaining([
      'dead-logic',
      'constant-condition',
    ]));
    expect(descriptions).toContain('if(true)');
    expect(descriptions).toContain('if(0)');
    expect(descriptions).toContain('Constant ternary');
    expect(descriptions).toContain('while(true) loop with no break/return');
    expect(descriptions).toContain('Unreachable code');
  });

  /**
   * Method: cover security-sensitive source patterns without executing anything.
   * This verifies secret detection, CORS defaults, DOM sinks, JSX HTML injection, and query-template risks.
   */
  it('detects secrets, risky config, DOM sinks, JSX HTML injection, and query templates', () => {
    const source = `
      const apiKey = "sk-abcdefghijklmnopqrstuvwxyz123456";
      const config = { clientSecret: "abcdefghijklmnopqrstuvwxyz1234567890", origin: "*" };
      element.innerHTML = html;
      db.query(\`select * from users where id = \${userId}\`);
      export function View() {
        return <div dangerouslySetInnerHTML={{ __html: html }} />;
      }
    `;
    const issues = analyzeSecurity(parseOrThrow(source, 'View.tsx'), '/project/View.tsx', source);
    const descriptions = issues.map(issue => issue.description).join('\n');

    expect(analyzeTypes(issues)).toEqual(expect.arrayContaining([
      'secret-risk',
      'config-risk',
      'side-effect',
    ]));
    expect(descriptions).toContain("variable 'apiKey'");
    expect(descriptions).toContain("object property 'clientSecret'");
    expect(descriptions).toContain('CORS origin is set to "*"');
    expect(descriptions).toContain('innerHTML');
    expect(descriptions).toContain('dangerouslySetInnerHTML');
    expect(descriptions).toContain('Template literal is passed to a query-like call');
  });

  /**
   * Method: cover runtime side-effect patterns that affect app and test determinism.
   * The analyzer should flag global writes, process.env mutation, DOM mutation, eval-like calls, and string timers.
   */
  it('detects global mutation and dynamic execution side effects', () => {
    const source = `
      window.token = "x";
      process.env.API_KEY = "changed";
      document.title = "changed";
      eval("danger()");
      new Function("return danger")();
      setTimeout("danger()", 10);
    `;
    const issues = analyzeSideEffects(parseOrThrow(source, 'worker.js'), '/project/worker.js', source);
    const descriptions = issues.map(issue => issue.description).join('\n');

    expect(issues).toHaveLength(6);
    expect(descriptions).toContain('Global state mutation');
    expect(descriptions).toContain('Environment mutation');
    expect(descriptions).toContain('DOM mutation');
    expect(descriptions).toContain('eval() call detected');
    expect(descriptions).toContain('new Function() detected');
    expect(descriptions).toContain('setTimeout() called with a string argument');
  });

  /**
   * Method: verify hallucination detection across values, arrays, records, URLs, and identifiers.
   * This protects the AI-placeholder signals that should not be confused with import paths.
   */
  it('detects placeholder values, synthetic emails, sequential arrays, fake records, URLs, and variable names', () => {
    const source = `
      import thing from "placeholder";
      const email = "test@example.com";
      const name = "user1";
      const label = "placeholder";
      const url = "http://localhost:3000";
      const bins = [0, 1, 2, 3, 4];
      const records = [{ name: "user1", email: "test@example.com" }, { name: "user2", email: "user2@example.com" }];
      const user3 = {};
    `;
    const issues = analyzeHallucinationPatterns(parseOrThrow(source, 'mock.ts'), '/project/mock.ts', source);
    const descriptions = issues.map(issue => issue.description).join('\n');

    expect(descriptions).toContain('Synthetic email address detected');
    expect(descriptions).toContain('Sequential placeholder value detected');
    expect(descriptions).toContain('Placeholder string value');
    expect(descriptions).toContain('Placeholder URL detected');
    expect(descriptions).toContain('Sequential integer array');
    expect(descriptions).toContain('likely AI-generated mock dataset');
    expect(descriptions).toContain("Variable named 'user3'");
    expect(descriptions).not.toContain('import thing');
  });

  /**
   * Method: verify hardcoded data detection distinguishes domain records from tiny constants.
   * This protects literal return, object record, and assigned mock-array paths.
   */
  it('detects hardcoded arrays, object records, and constant data-returning functions', () => {
    const source = `
      const pipeline = ["todo", "doing", "done"];
      export const statuses = ["new", "paid", "shipped"];
      function getUsers() {
        return [{ id: 1, name: "A" }, { id: 2, name: "B" }, { id: 3, name: "C" }];
      }
      function getVendor() {
        return { id: 1, name: "Venue", city: "Pune" };
      }
    `;
    const issues = analyzeHardcodedData(parseOrThrow(source, 'data.ts'), '/project/data.ts', source);
    const descriptions = issues.map(issue => issue.description).join('\n');

    expect(descriptions).toContain("Variable 'pipeline' is assigned a hardcoded array");
    expect(descriptions).toContain("Variable 'statuses' is assigned a hardcoded array");
    expect(descriptions).toContain('Function returns a hardcoded array');
    expect(descriptions).toContain('Function returns a fully hardcoded object');
    expect(issues.some(issue => issue.severity === 'high')).toBe(true);
  });

  /**
   * Method: verify complexity flags branch-heavy logic but respects obvious input guards.
   * This protects both robustness detection and false-positive filtering for guarded public inputs.
   */
  it('detects high complexity and avoids unguarded-input findings when guards exist', () => {
    const source = `
      function classify(value) {
        if (value == null) return "";
        if (value.includes("a")) return "a";
        if (value.includes("b")) return "b";
        if (value.includes("c")) return "c";
        if (value.includes("d")) return "d";
        if (value.includes("e")) return "e";
        if (value.includes("f")) return "f";
        if (value.includes("g")) return "g";
        if (value.includes("h")) return "h";
        if (value.includes("i")) return "i";
        return value.trim();
      }
      function unsafeName(name) {
        return name.trim();
      }
    `;
    const issues = analyzeComplexity(parseOrThrow(source, 'complex.js'), '/project/complex.js', source);

    expect(issues).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'high-complexity',
        description: expect.stringContaining("Function 'classify'"),
      }),
      expect.objectContaining({
        type: 'unguarded-input',
        description: expect.stringContaining("Function 'unsafeName'"),
      }),
    ]));
    expect(issues.some(issue => issue.type === 'unguarded-input' && issue.description.includes("'classify'"))).toBe(false);
  });
});
