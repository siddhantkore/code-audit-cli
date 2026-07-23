import { analyzeComplexity } from '../../src/analyzers/static/complexity';
import { analyzeDeadLogic } from '../../src/analyzers/static/deadLogic';
import { analyzeHallucinationPatterns } from '../../src/analyzers/static/hallucination';
import { analyzeHardcodedData } from '../../src/analyzers/static/hardcoded';
import { analyzeSecurity } from '../../src/analyzers/static/security';
import { analyzeSideEffects } from '../../src/analyzers/static/sideEffects';
import { analyzeExecutionAwareness } from '../../src/analyzers/static/executionAwareness';
import { analyzeFakeTests } from '../../src/analyzers/test/fakeTest';
import { parseSource } from '../../src/engine/parser';
import { IssueType } from '../../src/types';

function parseOrThrow(source: string, filePath: string) {
  const ast = parseSource(source, filePath);
  if (!ast) throw new Error(`Failed to parse ${filePath}`);
  return ast;
}

function analyzeTypes(issues: { type: IssueType }[]): IssueType[] {
  return issues.map((issue) => issue.type);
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
      test("bare expect", () => { const result = runThing(); expect(result); });
      test("same literal", () => { expect(true).toBe(true); });
      test("assert true", () => { assert(true); });
      test("literal comparison", () => { assert(1 === 1); });
      test("typeof only", () => { expect(typeof runThing()).toBe("string"); });
      test("duplicate assertions", () => {
        expect(user.name).toBe("Alice");
        expect(user.name).toBe("Alice");
      });
      describe("empty suite", () => {
        beforeEach(() => setup());
      });
    `;
    const issues = analyzeFakeTests(
      parseOrThrow(source, 'sample.test.ts'),
      '/project/sample.test.ts',
      source
    );
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(analyzeTypes(issues)).toEqual(
      expect.arrayContaining(['empty-test', 'no-assertion', 'weak-assertion', 'fake-test'])
    );
    expect(descriptions).toContain('Pending test');
    expect(descriptions).toContain('Empty test body');
    expect(descriptions).toContain('has no assertions');
    expect(descriptions).toContain('has no matcher');
    expect(descriptions).toContain('expect(true).toBe(true)');
    expect(descriptions).toContain('assert(true)');
    expect(descriptions).toContain('assert(literal === literal)');
    expect(descriptions).toContain('only checks typeof');
    expect(descriptions).toContain('Identical consecutive assertion');
    expect(descriptions).toContain('contains no it()/test() cases');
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
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(analyzeTypes(issues)).toEqual(
      expect.arrayContaining(['dead-logic', 'constant-condition'])
    );
    expect(descriptions).toContain('if(true)');
    expect(descriptions).toContain('if(0)');
    expect(descriptions).toContain('Constant ternary');
    expect(descriptions).toContain('while(true) loop with no break/return');
    expect(descriptions).toContain('Unreachable code');
  });

  /**
   * Method: cover switch and catch anti-patterns often emitted by generated control flow.
   * This protects default-case, duplicate-case, log-only catch, and do/while(false) detection.
   */
  it('detects switch gaps, duplicate cases, log-only catch blocks, and do-while false blocks', () => {
    const source = `
      function route(kind) {
        switch (kind) {
          case "a": return 1;
          case "a": return 2;
        }
        try {
          risky();
        } catch (err) {
          console.error(err);
        }
        do {
          work();
        } while (false);
      }
    `;
    const issues = analyzeDeadLogic(parseOrThrow(source, 'dead.ts'), '/project/dead.ts', source);
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(descriptions).toContain('switch statement has no default branch');
    expect(descriptions).toContain("Duplicate switch case 'a'");
    expect(descriptions).toContain('catch block only logs the error');
    expect(descriptions).toContain('do/while(false)');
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
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(analyzeTypes(issues)).toEqual(
      expect.arrayContaining(['secret-risk', 'config-risk', 'side-effect'])
    );
    expect(descriptions).toContain("variable 'apiKey'");
    expect(descriptions).toContain("object property 'clientSecret'");
    expect(descriptions).toContain('CORS origin is set to "*"');
    expect(descriptions).toContain('innerHTML');
    expect(descriptions).toContain('dangerouslySetInnerHTML');
    expect(descriptions).toContain('Template literal is passed to a query-like call');
  });

  /**
   * Method: verify credential and environment endpoint signals beyond generic secret names.
   * This protects AWS keys, database URLs with credentials, and localhost production config detection.
   */
  it('detects AWS keys, credential URLs, and localhost URLs in source', () => {
    const source = `
      const aws = "AKIAIOSFODNN7EXAMPLE";
      const databaseUrl = "postgres://user:pass@db.example.com/app";
      const endpoints = { api: "http://localhost:3000" };
    `;
    const issues = analyzeSecurity(
      parseOrThrow(source, 'service.ts'),
      '/project/service.ts',
      source
    );
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(issues.filter((issue) => issue.type === 'secret-risk')).toHaveLength(2);
    expect(descriptions).toContain("variable 'aws'");
    expect(descriptions).toContain("variable 'databaseUrl'");
    expect(descriptions).toContain('Localhost URL');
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
    const issues = analyzeSideEffects(
      parseOrThrow(source, 'worker.js'),
      '/project/worker.js',
      source
    );
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(issues).toHaveLength(6);
    expect(descriptions).toContain('Global state mutation');
    expect(descriptions).toContain('Environment mutation');
    expect(descriptions).toContain('DOM mutation');
    expect(descriptions).toContain('eval() call detected');
    expect(descriptions).toContain('new Function() detected');
    expect(descriptions).toContain('setTimeout() called with a string argument');
  });

  /**
   * Method: verify async and diagnostic side-effect checks distinguish dropped work from handled work.
   * This protects fire-and-forget async calls while allowing awaited, returned, and chained promises.
   */
  it('detects unawaited async calls, console diagnostics, debugger, and TODO markers', () => {
    const source = `
      // TODO: wire this to real queue
      async function publish() { return true; }
      async function handler() {
        publish();
        await fetch("/ok");
        return fetch("/returned");
      }
      fetch("/chained").then(r => r.json());
      console.warn("debug");
      debugger;
    `;
    const issues = analyzeSideEffects(
      parseOrThrow(source, 'worker.ts'),
      '/project/worker.ts',
      source
    );
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(descriptions).toContain('Comment marker');
    expect(descriptions).toContain("Async call 'publish()' is not awaited");
    expect(descriptions).toContain('console.warn() call left in production source');
    expect(descriptions).toContain('debugger statement');
    expect(descriptions).not.toContain("Async call 'fetch()'");
    expect(issues.map((issue) => issue.ruleId)).toEqual(
      expect.arrayContaining([
        'side-effect/todo-comment',
        'side-effect/unawaited-async',
        'side-effect/console-call',
        'side-effect/debugger',
      ])
    );
  });

  /**
   * Method: call synchronous local helpers whose names appear on generic
   * "async-sounding" name lists.
   * This protects against the previous name-based guess, which reported every
   * `save()`/`send()`/`query()` call in a file as an unawaited promise.
   */
  it('does not treat synchronous helpers with async-sounding names as promises', () => {
    const source = `
      function save(record) { return record.id; }
      function query(sql) { return sql.trim(); }
      function handler(record) {
        save(record);
        query("select 1");
      }
    `;
    const issues = analyzeSideEffects(
      parseOrThrow(source, 'store.ts'),
      '/project/store.ts',
      source
    );

    expect(issues.filter((issue) => issue.ruleId === 'side-effect/unawaited-async')).toHaveLength(
      0
    );
  });

  /**
   * Method: call a helper that is awaited elsewhere in the same file.
   * This protects the per-file async inference that replaced the name list.
   */
  it('flags an unawaited call to a helper that is awaited elsewhere in the file', () => {
    const source = `
      async function run() {
        await persist({ id: 1 });
      }
      function fireAndForget() {
        persist({ id: 2 });
      }
    `;
    const issues = analyzeSideEffects(
      parseOrThrow(source, 'store.ts'),
      '/project/store.ts',
      source
    );

    expect(
      issues.some(
        (issue) =>
          issue.ruleId === 'side-effect/unawaited-async' && issue.description.includes('persist')
      )
    ).toBe(true);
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
    const issues = analyzeHallucinationPatterns(
      parseOrThrow(source, 'mock.ts'),
      '/project/mock.ts',
      source
    );
    const descriptions = issues.map((issue) => issue.description).join('\n');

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
   * Method: ensure common fake data in tests is downgraded or suppressed, not reported like production mock data.
   * This protects the primary hallucination false-positive fix.
   */
  it('suppresses common test emails and downgrades placeholder records in test files', () => {
    const source = `
      const email = "test@example.com";
      const records = [{ name: "user1", email: "user1@example.com" }, { name: "user2", email: "user2@example.com" }];
    `;
    const issues = analyzeHallucinationPatterns(
      parseOrThrow(source, 'sample.test.ts'),
      '/project/sample.test.ts',
      source
    );

    expect(issues.some((issue) => issue.description.includes('test@example.com'))).toBe(false);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((issue) => issue.severity === 'low')).toBe(true);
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
    const issues = analyzeHardcodedData(
      parseOrThrow(source, 'data.ts'),
      '/project/data.ts',
      source
    );
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(descriptions).toContain("Variable 'pipeline' is assigned a hardcoded array");
    expect(descriptions).toContain("Variable 'statuses' is assigned a hardcoded array");
    expect(descriptions).toContain('Function returns a hardcoded array');
    expect(descriptions).toContain('Function returns a fully hardcoded object');
    expect(issues.some((issue) => issue.severity === 'high')).toBe(true);
  });

  /**
   * Method: verify function-level hardcoded data does not double-report the same literal return.
   * This protects issue lists from duplicate findings on the same root cause.
   */
  it('does not double-fire for a function that returns one hardcoded data literal', () => {
    const source = `
      function getUsers() {
        return [{ id: 1, name: "A" }, { id: 2, name: "B" }, { id: 3, name: "C" }];
      }
    `;
    const issues = analyzeHardcodedData(
      parseOrThrow(source, 'data.ts'),
      '/project/data.ts',
      source
    );

    expect(issues).toHaveLength(1);
    expect(issues[0].description).toContain('Function returns a hardcoded array');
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
    const issues = analyzeComplexity(
      parseOrThrow(source, 'complex.js'),
      '/project/complex.js',
      source
    );

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'high-complexity',
          description: expect.stringContaining("Function 'classify'"),
        }),
        expect.objectContaining({
          type: 'unguarded-input',
          description: expect.stringContaining("Function 'unsafeName'"),
        }),
      ])
    );
    expect(
      issues.some(
        (issue) => issue.type === 'unguarded-input' && issue.description.includes("'classify'")
      )
    ).toBe(false);
  });

  /**
   * Method: cover function length and parameter-count complexity signals.
   * This protects non-branch complexity findings that catch over-generated functions.
   */
  it('detects long functions and over-parameterized functions', () => {
    const longBody = Array.from(
      { length: 61 },
      (_, index) => `const value${index} = ${index};`
    ).join('\n');
    const source = `
      function oversized(a, b, c, d, e, f) {
        ${longBody}
        return a + b + c + d + e + f;
      }
    `;
    const issues = analyzeComplexity(
      parseOrThrow(source, 'complex.js'),
      '/project/complex.js',
      source
    );
    const descriptions = issues.map((issue) => issue.description).join('\n');

    expect(descriptions).toContain('non-blank lines of its own logic');
    expect(descriptions).toContain('accepts 6 parameters');
  });

  /**
   * Method: measure a function whose body is mostly nested handlers.
   * This protects against charging a container function for lines that belong
   * to the callbacks inside it, which reported the same code several times.
   */
  it('does not report a container function for the length of its nested handlers', () => {
    const handler = (name: string) =>
      `${name}() {\n${Array.from({ length: 40 }, (_, i) => `  const v${i} = ${i};`).join('\n')}\n}`;
    const source = `
      function register(app) {
        app.on({
          ${handler('first')},
          ${handler('second')}
        });
      }
    `;
    const issues = analyzeComplexity(
      parseOrThrow(source, 'register.js'),
      '/project/register.js',
      source
    );
    const longFunctions = issues.filter(
      (issue) => issue.ruleId === 'high-complexity/long-function'
    );

    expect(longFunctions.map((issue) => issue.description)).not.toEqual(
      expect.arrayContaining([expect.stringContaining("Function 'register'")])
    );
  });

  /**
   * Method: verify destructured, defaulted, and rest parameters are checked for actual reads.
   * This protects unused-input detection beyond plain identifier parameters.
   */
  it('detects unused destructured and rest parameters and counts closure reads as usage', () => {
    const source = `
      export function normalize({ used, viaClosure }, rest = [], ...neverRead) {
        function nested() {
          return viaClosure;
        }
        return used + rest.length + nested();
      }
    `;
    const issues = analyzeExecutionAwareness(
      parseOrThrow(source, 'exec.ts'),
      '/project/exec.ts',
      source
    );
    const unused = issues.find((issue) => issue.type === 'unused-parameter');
    const reportedParams = unused?.description.split(': ')[1].replace('.', '').split(', ');

    // `viaClosure` is read by a nested function, so it is used — reporting it
    // was a false positive on every factory/closure-style helper.
    expect(reportedParams).toEqual(['neverRead']);
  });

  /**
   * Method: return a closure that consumes an outer parameter.
   * This protects the most common closure shape from being reported as an
   * unused input.
   */
  it('treats parameters captured by a returned closure as used', () => {
    const source = `
      export function makeAdder(base) {
        return (value) => base + value;
      }
    `;
    const issues = analyzeExecutionAwareness(
      parseOrThrow(source, 'closure.ts'),
      '/project/closure.ts',
      source
    );

    expect(issues.filter((issue) => issue.type === 'unused-parameter')).toHaveLength(0);
  });
});
