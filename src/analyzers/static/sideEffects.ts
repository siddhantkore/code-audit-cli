import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { Issue } from '../../types';
import { ParsedAST, getSnippet } from '../../engine/parser';

const GLOBAL_OBJECTS = new Set(['window', 'global', 'globalThis', 'self']);

function getMemberRoot(node: t.MemberExpression): string | null {
  let current: t.Expression = node;
  while (t.isMemberExpression(current)) {
    current = current.object;
  }
  return t.isIdentifier(current) ? current.name : null;
}

function memberExpressionToString(node: t.MemberExpression): string {
  const obj = t.isIdentifier(node.object)
    ? node.object.name
    : t.isMemberExpression(node.object)
      ? memberExpressionToString(node.object)
      : '...';
  const prop = t.isIdentifier(node.property)
    ? node.property.name
    : t.isStringLiteral(node.property)
      ? node.property.value
      : '?';
  return `${obj}.${prop}`;
}

export function analyzeSideEffects(
  ast: ParsedAST,
  filePath: string,
  source: string,
): Issue[] {
  const issues: Issue[] = [];

  try {
    traverse(ast, {
      AssignmentExpression(nodePath) {
        const node = nodePath.node;
        const left = node.left;
        const line = node.loc?.start.line ?? 0;

        if (!t.isMemberExpression(left)) return;

        const root = getMemberRoot(left);
        if (!root) return;

        // window.x = ... / global.x = ...
        if (GLOBAL_OBJECTS.has(root)) {
          issues.push({
            type: 'side-effect',
            severity: 'high',
            file: filePath,
            line,
            description: `Global state mutation: assignment to '${memberExpressionToString(left)}'. Avoid polluting global scope.`,
            confidence: 0.92,
            snippet: getSnippet(source, line),
          });
          return;
        }

        // process.env.X = ... (runtime env mutation)
        if (root === 'process') {
          const str = memberExpressionToString(left);
          if (str.startsWith('process.env')) {
            issues.push({
              type: 'side-effect',
              severity: 'high',
              file: filePath,
              line,
              description: `Environment mutation: '${str} = ...' modifies process.env at runtime — use config files instead.`,
              confidence: 0.88,
              snippet: getSnippet(source, line),
            });
            return;
          }
        }

        // document.xxx = ... outside of obvious UI files
        if (root === 'document' && !/\.(jsx|tsx)$/.test(filePath)) {
          issues.push({
            type: 'side-effect',
            severity: 'medium',
            file: filePath,
            line,
            description: `DOM mutation in non-UI file: '${memberExpressionToString(left)} = ...'. Consider moving to a component or utility.`,
            confidence: 0.70,
            snippet: getSnippet(source, line),
          });
        }
      },

      // ── Detect eval() calls ────────────────────────────────────
      CallExpression(nodePath) {
        const node = nodePath.node;
        const callee = node.callee;
        const line = node.loc?.start.line ?? 0;

        if (t.isIdentifier(callee) && callee.name === 'eval') {
          issues.push({
            type: 'side-effect',
            severity: 'high',
            file: filePath,
            line,
            description: `eval() call detected — executes arbitrary code, major security risk.`,
            confidence: 0.99,
            snippet: getSnippet(source, line),
          });
        }

        // setTimeout/setInterval with string argument
        if (t.isIdentifier(callee) &&
            (callee.name === 'setTimeout' || callee.name === 'setInterval') &&
            node.arguments.length > 0 && t.isStringLiteral(node.arguments[0])) {
          issues.push({
            type: 'side-effect',
            severity: 'medium',
            file: filePath,
            line,
            description: `${callee.name}() called with a string argument — equivalent to eval(). Use a function reference instead.`,
            confidence: 0.95,
            snippet: getSnippet(source, line),
          });
        }
      },

      NewExpression(nodePath) {
        const node = nodePath.node;
        const line = node.loc?.start.line ?? 0;
        if (t.isIdentifier(node.callee) && node.callee.name === 'Function') {
          issues.push({
            type: 'side-effect',
            severity: 'high',
            file: filePath,
            line,
            description: `new Function() detected — equivalent to eval(), avoid dynamic code execution.`,
            confidence: 0.95,
            snippet: getSnippet(source, line),
          });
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
  return issues.filter(i => {
    const key = `${i.type}:${i.line}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
