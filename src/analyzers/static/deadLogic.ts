import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { Issue } from '../../types';
import { ParsedAST, getSnippet } from '../../engine/parser';

export function analyzeDeadLogic(ast: ParsedAST, filePath: string, source: string): Issue[] {
  const issues: Issue[] = [];

  try {
    traverse(ast, {
      // ── if (true) / if (false) ─────────────────────────────────
      IfStatement(nodePath) {
        const node = nodePath.node;
        const test = node.test;
        const line = node.loc?.start.line ?? 0;

        if (t.isBooleanLiteral(test)) {
          issues.push({
            type: 'dead-logic',
            ruleId: 'dead-logic/constant-if',
            severity: 'high',
            file: filePath,
            line,
            description: `Constant condition: if(${test.value}) — the ${test.value ? 'else' : 'then'} branch will never execute.`,
            confidence: 0.98,
            snippet: getSnippet(source, line),
          });
          return;
        }

        // if (1) / if (0) / if (null) / if ("string")
        if (t.isNumericLiteral(test) || t.isStringLiteral(test) || t.isNullLiteral(test)) {
          issues.push({
            type: 'constant-condition',
            ruleId: 'constant-condition/literal-if',
            severity: 'medium',
            file: filePath,
            line,
            description: `Constant condition: if(${t.isNullLiteral(test) ? 'null' : (test as t.StringLiteral | t.NumericLiteral).value}) — condition never changes at runtime.`,
            confidence: 0.95,
            snippet: getSnippet(source, line),
          });
        }
      },

      // ── Ternary with constant condition ───────────────────────
      ConditionalExpression(nodePath) {
        const node = nodePath.node;
        const test = node.test;
        const line = node.loc?.start.line ?? 0;

        if (t.isBooleanLiteral(test)) {
          issues.push({
            type: 'dead-logic',
            ruleId: 'dead-logic/constant-ternary',
            severity: 'medium',
            file: filePath,
            line,
            description: `Constant ternary: ${test.value} ? ... : ... — always takes the '${test.value ? 'then' : 'else'}' branch.`,
            confidence: 0.97,
            snippet: getSnippet(source, line),
          });
        }
      },

      // ── while (true) without a break ──────────────────────────
      WhileStatement(nodePath) {
        const node = nodePath.node;
        const test = node.test;
        const line = node.loc?.start.line ?? 0;

        if (!t.isBooleanLiteral(test) || !test.value) return;

        // Check for at least one break statement
        let hasBreak = false;
        nodePath.traverse({
          BreakStatement() {
            hasBreak = true;
          },
          ReturnStatement() {
            hasBreak = true;
          },
        });

        if (!hasBreak) {
          issues.push({
            type: 'dead-logic',
            ruleId: 'dead-logic/infinite-loop',
            severity: 'high',
            file: filePath,
            line,
            description: `while(true) loop with no break/return — potential infinite loop.`,
            confidence: 0.85,
            snippet: getSnippet(source, line),
          });
        }
      },

      // ── Unreachable code after return/throw ───────────────────
      BlockStatement(nodePath) {
        const body = nodePath.node.body;
        let foundTerminator = false;
        for (const stmt of body) {
          if (foundTerminator && !t.isFunctionDeclaration(stmt)) {
            // There are statements after a return/throw — unreachable
            const line = stmt.loc?.start.line ?? 0;
            issues.push({
              type: 'dead-logic',
              ruleId: 'dead-logic/unreachable-code',
              severity: 'medium',
              file: filePath,
              line,
              description: `Unreachable code: statement after return/throw will never execute.`,
              confidence: 0.9,
              snippet: getSnippet(source, line),
            });
            break; // Report only the first unreachable line per block
          }
          if (t.isReturnStatement(stmt) || t.isThrowStatement(stmt)) {
            foundTerminator = true;
          }
        }
      },

      // ── Logical shortcuts: false && x, true || x ──────────────
      LogicalExpression(nodePath) {
        const node = nodePath.node;
        const line = node.loc?.start.line ?? 0;

        if (t.isBooleanLiteral(node.left)) {
          const isAnd = node.operator === '&&';
          const isOr = node.operator === '||';
          const leftVal = node.left.value;

          if ((isAnd && !leftVal) || (isOr && leftVal)) {
            issues.push({
              type: 'dead-logic',
              ruleId: 'dead-logic/short-circuit',
              severity: 'low',
              file: filePath,
              line,
              description: `Short-circuit: ${leftVal} ${node.operator} ... — right-hand side is never evaluated.`,
              confidence: 0.93,
              snippet: getSnippet(source, line),
            });
          }
        }
      },

      SwitchStatement(nodePath: any) {
        const node = nodePath.node as t.SwitchStatement;
        const line = node.loc?.start.line ?? 0;
        const hasDefault = node.cases.some((item) => item.test === null);
        if (!hasDefault) {
          issues.push({
            type: 'dead-logic',
            ruleId: 'dead-logic/missing-default',
            severity: 'low',
            file: filePath,
            line,
            description:
              'switch statement has no default branch; unexpected input values can fall through silently.',
            confidence: 0.68,
            snippet: getSnippet(source, line),
          });
        }

        const seenCases = new Set<string>();
        for (const switchCase of node.cases) {
          if (!switchCase.test) continue;
          const key =
            t.isStringLiteral(switchCase.test) || t.isNumericLiteral(switchCase.test)
              ? String(switchCase.test.value)
              : null;
          if (!key) continue;
          if (seenCases.has(key)) {
            const duplicateLine = switchCase.loc?.start.line ?? line;
            issues.push({
              type: 'dead-logic',
              ruleId: 'dead-logic/duplicate-case',
              severity: 'medium',
              file: filePath,
              line: duplicateLine,
              description: `Duplicate switch case '${key}' is unreachable because an earlier case handles the same value.`,
              confidence: 0.96,
              snippet: getSnippet(source, duplicateLine),
            });
            continue;
          }
          seenCases.add(key);
        }
      },

      CatchClause(nodePath: any) {
        const body = nodePath.node.body.body;
        if (body.length !== 1) return;
        const only = body[0];
        if (!t.isExpressionStatement(only) || !t.isCallExpression(only.expression)) return;
        const callee = only.expression.callee;
        if (
          !t.isMemberExpression(callee) ||
          !t.isIdentifier(callee.object) ||
          callee.object.name !== 'console'
        )
          return;
        const line = nodePath.node.loc?.start.line ?? 0;
        issues.push({
          type: 'dead-logic',
          ruleId: 'dead-logic/log-only-catch',
          severity: 'medium',
          file: filePath,
          line,
          description:
            'catch block only logs the error; the failure is not recovered, rethrown, or surfaced to callers.',
          confidence: 0.76,
          snippet: getSnippet(source, line),
        });
      },

      DoWhileStatement(nodePath: any) {
        const node = nodePath.node as t.DoWhileStatement;
        if (!t.isBooleanLiteral(node.test) || node.test.value !== false) return;
        const line = node.loc?.start.line ?? 0;
        issues.push({
          type: 'dead-logic',
          ruleId: 'dead-logic/do-while-false',
          severity: 'low',
          file: filePath,
          line,
          description:
            'do/while(false) executes only once; use a block or helper function unless this control-flow trick is intentional.',
          confidence: 0.72,
          snippet: getSnippet(source, line),
        });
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
