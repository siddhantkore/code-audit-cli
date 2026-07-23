import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { Issue } from '../../types';
import { ParsedAST, getSnippet } from '../../engine/parser';

// ─── Helpers ────────────────────────────────────────────────────────────────

const TEST_FUNCTIONS = new Set(['it', 'test', 'specify']);
const DESCRIBE_FUNCTIONS = new Set(['describe', 'context']);
const ASSERTION_CALLEE_ROOTS = new Set(['expect', 'assert', 'should', 'chai', 'sinon']);

function isAssertionCall(node: t.CallExpression): boolean {
  if (t.isIdentifier(node.callee)) {
    return ASSERTION_CALLEE_ROOTS.has(node.callee.name);
  }
  if (t.isMemberExpression(node.callee)) {
    let root: t.Expression = node.callee;
    let current: t.Expression = root;
    while (t.isMemberExpression(current)) {
      if (t.isIdentifier(current.property) && current.property.name === 'should') return true;
      current = current.object;
    }
    root = current;
    return t.isIdentifier(root) && ASSERTION_CALLEE_ROOTS.has(root.name);
  }
  return false;
}

/** Returns true if a CallExpression is trivially expect(true).toBe(true) style */
function isTrivialAssertion(node: t.CallExpression): { trivial: boolean; reason: string } {
  // Pattern: expect(LITERAL).toBe(LITERAL) / expect(LITERAL).toEqual(LITERAL)
  if (!t.isIdentifier(node.callee) || node.callee.name !== 'expect') {
    return { trivial: false, reason: '' };
  }
  if (node.arguments.length !== 1) return { trivial: false, reason: '' };

  const arg = node.arguments[0];

  // expect(true), expect(1), expect(null), expect("string"), expect(false)
  if (
    t.isBooleanLiteral(arg) ||
    t.isNumericLiteral(arg) ||
    t.isNullLiteral(arg) ||
    t.isStringLiteral(arg)
  ) {
    return {
      trivial: true,
      reason: `expect() called with a literal value — assertion doesn't test real behaviour.`,
    };
  }

  return { trivial: false, reason: '' };
}

/** Count assertion calls inside a function body */
function countAssertions(fnPath: any): number {
  let count = 0;
  fnPath.traverse({
    CallExpression(innerPath: any) {
      if (isAssertionCall(innerPath.node as t.CallExpression)) count++;
      // also count assert.xxx(...)
      if (t.isMemberExpression((innerPath.node as t.CallExpression).callee)) {
        const callee = (innerPath.node as t.CallExpression).callee as t.MemberExpression;
        if (t.isIdentifier(callee.object) && ASSERTION_CALLEE_ROOTS.has(callee.object.name))
          count++;
      }
    },
  });
  return count;
}

function countTests(fnPath: any): number {
  let count = 0;
  fnPath.traverse({
    CallExpression(innerPath: any) {
      const callee = (innerPath.node as t.CallExpression).callee;
      if (t.isIdentifier(callee) && TEST_FUNCTIONS.has(callee.name)) count++;
    },
  });
  return count;
}

function isBareExpect(nodePath: any): boolean {
  const node = nodePath.node as t.CallExpression;
  if (!t.isIdentifier(node.callee) || node.callee.name !== 'expect') return false;
  return !nodePath.parentPath?.isMemberExpression();
}

function isTypeofAssertion(
  subject: t.Node | null | undefined,
  matcher: t.Node | null | undefined
): boolean {
  if (t.isUnaryExpression(subject) && subject.operator === 'typeof') return true;
  if (
    t.isBinaryExpression(subject) &&
    ((t.isUnaryExpression(subject.left) && subject.left.operator === 'typeof') ||
      (t.isUnaryExpression(subject.right) && subject.right.operator === 'typeof'))
  ) {
    return true;
  }
  return (
    t.isStringLiteral(matcher) &&
    ['string', 'number', 'boolean', 'object', 'function', 'undefined'].includes(matcher.value)
  );
}

export function analyzeFakeTests(ast: ParsedAST, filePath: string, source: string): Issue[] {
  const issues: Issue[] = [];
  let previousAssertion: { text: string; line: number } | null = null;

  try {
    traverse(ast, {
      CallExpression(nodePath) {
        const node = nodePath.node;
        const callee = node.callee;

        // ── it/test() ─────────────────────────────────────────
        if (t.isIdentifier(callee) && TEST_FUNCTIONS.has(callee.name)) {
          const line = node.loc?.start.line ?? 0;
          const testName = t.isStringLiteral(node.arguments[0])
            ? `"${(node.arguments[0] as t.StringLiteral).value}"`
            : '<unnamed>';
          const callback = node.arguments[1];

          // Pending test (only a title, no callback)
          if (!callback && node.arguments.length === 1 && t.isStringLiteral(node.arguments[0])) {
            issues.push({
              type: 'empty-test',
              ruleId: 'empty-test/pending',
              severity: 'medium',
              file: filePath,
              line,
              description: `Pending test ${testName} — no implementation provided.`,
              confidence: 0.95,
              snippet: getSnippet(source, line),
            });
            return;
          }

          if (!callback) return;

          // Empty arrow / function body
          if (t.isArrowFunctionExpression(callback) || t.isFunctionExpression(callback)) {
            const body = callback.body;

            if (t.isBlockStatement(body) && body.body.length === 0) {
              issues.push({
                type: 'empty-test',
                ruleId: 'empty-test/empty-body',
                severity: 'high',
                file: filePath,
                line,
                description: `Empty test body: ${callee.name}(${testName}) has no code — provides false coverage confidence.`,
                confidence: 0.99,
                snippet: getSnippet(source, line),
              });
              return;
            }

            // Count assertions in the body
            const assertionCount = countAssertions(nodePath.get('arguments.1') as any);
            if (assertionCount === 0) {
              issues.push({
                type: 'no-assertion',
                ruleId: 'no-assertion/missing-assertion',
                severity: 'high',
                file: filePath,
                line,
                description: `Test ${testName} has no assertions — it will always pass regardless of logic.`,
                confidence: 0.92,
                snippet: getSnippet(source, line),
              });
            }
          }
        }

        // ── describe/context() with no tests inside ─────────────
        if (t.isIdentifier(callee) && DESCRIBE_FUNCTIONS.has(callee.name)) {
          const callback = node.arguments[1];
          if (t.isArrowFunctionExpression(callback) || t.isFunctionExpression(callback)) {
            const testCount = countTests(nodePath.get('arguments.1') as any);
            if (testCount === 0) {
              const line = node.loc?.start.line ?? 0;
              issues.push({
                type: 'weak-assertion',
                ruleId: 'weak-assertion/empty-suite',
                severity: 'low',
                file: filePath,
                line,
                description: `${callee.name}() block contains no it()/test() cases; the suite shell provides no coverage.`,
                confidence: 0.82,
                snippet: getSnippet(source, line),
              });
            }
          }
        }

        // ── expect(literal) patterns ──────────────────────────
        if (isBareExpect(nodePath)) {
          issues.push({
            type: 'weak-assertion',
            ruleId: 'weak-assertion/no-matcher',
            severity: 'medium',
            file: filePath,
            line: node.loc?.start.line ?? 0,
            description:
              'expect(value) has no matcher; add a specific .toBe/.toEqual/.toThrow-style assertion.',
            confidence: 0.92,
            snippet: getSnippet(source, node.loc?.start.line ?? 0),
          });
        }

        const { trivial, reason } = isTrivialAssertion(node);
        if (trivial) {
          issues.push({
            type: 'weak-assertion',
            ruleId: 'weak-assertion/literal-expect',
            severity: 'medium',
            file: filePath,
            line: node.loc?.start.line ?? 0,
            description: reason,
            confidence: 0.9,
            snippet: getSnippet(source, node.loc?.start.line ?? 0),
          });
        }

        // ── assert(true) / assert(1 === 1) ────────────────────
        if (t.isIdentifier(callee) && callee.name === 'assert') {
          const arg = node.arguments[0];
          if (t.isBooleanLiteral(arg) && arg.value === true) {
            issues.push({
              type: 'fake-test',
              ruleId: 'fake-test/assert-true',
              severity: 'high',
              file: filePath,
              line: node.loc?.start.line ?? 0,
              description: `assert(true) — trivial assertion that always passes and tests nothing.`,
              confidence: 0.99,
              snippet: getSnippet(source, node.loc?.start.line ?? 0),
            });
          }
          if (t.isBinaryExpression(arg)) {
            const { left, right, operator } = arg;
            // e.g. assert(1 === 1), assert("a" === "a")
            if (operator === '===' || operator === '==' || operator === '!==') {
              const bothLiterals =
                (t.isStringLiteral(left) || t.isNumericLiteral(left) || t.isBooleanLiteral(left)) &&
                (t.isStringLiteral(right) ||
                  t.isNumericLiteral(right) ||
                  t.isBooleanLiteral(right));
              if (bothLiterals) {
                issues.push({
                  type: 'fake-test',
                  ruleId: 'fake-test/literal-comparison',
                  severity: 'high',
                  file: filePath,
                  line: node.loc?.start.line ?? 0,
                  description: `assert(literal ${operator} literal) — always evaluates to the same value, tests nothing real.`,
                  confidence: 0.97,
                  snippet: getSnippet(source, node.loc?.start.line ?? 0),
                });
              }
            }
          }
        }

        // ── expect(x).toBe(x) where x is the SAME literal ─────
        // Match: expect(call/var).toBe(true) where .toBe receives a boolean
        if (t.isMemberExpression(callee)) {
          const method = t.isIdentifier(callee.property) ? callee.property.name : '';
          const object = callee.object;

          if (method === 'toBe' && t.isCallExpression(object)) {
            const innerCallee = (object as t.CallExpression).callee;
            if (t.isIdentifier(innerCallee) && innerCallee.name === 'expect') {
              const matcher = node.arguments[0];
              const subject = (object as t.CallExpression).arguments[0];

              if (isTypeofAssertion(subject, matcher)) {
                issues.push({
                  type: 'weak-assertion',
                  ruleId: 'weak-assertion/typeof-only',
                  severity: 'low',
                  file: filePath,
                  line: node.loc?.start.line ?? 0,
                  description:
                    'Assertion only checks typeof; add a behavior or value assertion for the unit under test.',
                  confidence: 0.72,
                  snippet: getSnippet(source, node.loc?.start.line ?? 0),
                });
              }

              // toBe(true) on a literal subject
              if (
                t.isBooleanLiteral(matcher) &&
                matcher.value === true &&
                t.isBooleanLiteral(subject) &&
                subject.value === true
              ) {
                issues.push({
                  type: 'fake-test',
                  ruleId: 'fake-test/expect-true',
                  severity: 'high',
                  file: filePath,
                  line: node.loc?.start.line ?? 0,
                  description: `expect(true).toBe(true) — trivially true assertion that tests nothing.`,
                  confidence: 0.99,
                  snippet: getSnippet(source, node.loc?.start.line ?? 0),
                });
              }

              // toBe(number) on same literal number
              if (
                t.isNumericLiteral(matcher) &&
                t.isNumericLiteral(subject) &&
                matcher.value === subject.value
              ) {
                issues.push({
                  type: 'fake-test',
                  ruleId: 'fake-test/same-literal',
                  severity: 'high',
                  file: filePath,
                  line: node.loc?.start.line ?? 0,
                  description: `expect(${subject.value}).toBe(${matcher.value}) — same literal compared to itself, not testing real logic.`,
                  confidence: 0.98,
                  snippet: getSnippet(source, node.loc?.start.line ?? 0),
                });
              }
            }
          }

          if (t.isCallExpression(object)) {
            const innerCallee = object.callee;
            if (t.isIdentifier(innerCallee) && innerCallee.name === 'expect') {
              const text = String(nodePath.toString());
              const line = node.loc?.start.line ?? 0;
              if (previousAssertion?.text === text && previousAssertion.line + 1 === line) {
                issues.push({
                  type: 'weak-assertion',
                  ruleId: 'weak-assertion/duplicate-assertion',
                  severity: 'low',
                  file: filePath,
                  line,
                  description:
                    'Identical consecutive assertion detected; verify this is not copy-pasted test logic.',
                  confidence: 0.84,
                  snippet: getSnippet(source, line),
                });
              }
              previousAssertion = { text, line };
            }
          }
        }
      },
    } as any);
  } catch {
    // Silently skip
  }

  return dedup(issues);
}

function dedup(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const key = `${i.type}:${i.line}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
