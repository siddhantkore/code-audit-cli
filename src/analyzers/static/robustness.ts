import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { Issue } from '../../types';
import { ParsedAST, getSnippet } from '../../engine/parser';

const IO_CALLS = new Set([
  'fetch',
  'axios',
  'request',
  'got',
  'readFile',
  'writeFile',
  'readFileSync',
  'writeFileSync',
  'query',
  'execute',
  'findMany',
  'findUnique',
]);

function calleeName(callee: t.CallExpression['callee']): string | null {
  if (t.isIdentifier(callee)) return callee.name;
  if (t.isMemberExpression(callee) && t.isIdentifier(callee.property)) return callee.property.name;
  return null;
}

function isInsideTry(nodePath: any): boolean {
  let current = nodePath.parentPath;
  while (current) {
    if (current.isTryStatement()) return true;
    if (
      current.isFunctionDeclaration() ||
      current.isFunctionExpression() ||
      current.isArrowFunctionExpression()
    ) {
      return false;
    }
    current = current.parentPath;
  }
  return false;
}

function hasCatchInChain(nodePath: any): boolean {
  let current = nodePath.parentPath;
  while (current) {
    if (
      current.isFunctionDeclaration() ||
      current.isFunctionExpression() ||
      current.isArrowFunctionExpression()
    ) {
      return false;
    }
    if (current.isCallExpression()) {
      const callee = current.node.callee;
      if (
        t.isMemberExpression(callee) &&
        t.isIdentifier(callee.property) &&
        callee.property.name === 'catch'
      ) {
        return true;
      }
    }
    current = current.parentPath;
  }
  return false;
}

export function analyzeRobustness(ast: ParsedAST, filePath: string, source: string): Issue[] {
  const issues: Issue[] = [];

  try {
    traverse(ast, {
      CallExpression(nodePath: any) {
        const node = nodePath.node as t.CallExpression;
        const name = calleeName(node.callee);
        const line = node.loc?.start.line ?? 0;

        if (
          name === 'parse' &&
          t.isMemberExpression(node.callee) &&
          t.isIdentifier(node.callee.object) &&
          node.callee.object.name === 'JSON' &&
          !isInsideTry(nodePath)
        ) {
          issues.push({
            type: 'missing-error-handling',
            ruleId: 'missing-error-handling/json-parse',
            severity: 'medium',
            file: filePath,
            line,
            description:
              'JSON.parse() is called outside a try/catch block; malformed input can crash this path.',
            confidence: 0.86,
            snippet: getSnippet(source, line),
          });
        }

        if (name && IO_CALLS.has(name) && !isInsideTry(nodePath) && !hasCatchInChain(nodePath)) {
          issues.push({
            type: 'missing-error-handling',
            ruleId: 'missing-error-handling/io-call',
            severity: 'medium',
            file: filePath,
            line,
            description: `I/O or external call '${name}()' has no obvious try/catch or .catch() handling.`,
            confidence: 0.7,
            snippet: getSnippet(source, line),
          });
        }

        if (
          t.isMemberExpression(node.callee) &&
          t.isIdentifier(node.callee.property) &&
          node.callee.property.name === 'then' &&
          !hasCatchInChain(nodePath)
        ) {
          issues.push({
            type: 'missing-error-handling',
            ruleId: 'missing-error-handling/promise-chain',
            severity: 'low',
            file: filePath,
            line,
            description:
              'Promise .then() chain has no visible .catch(); rejected promises may be swallowed by callers.',
            confidence: 0.66,
            snippet: getSnippet(source, line),
          });
        }
      },

      CatchClause(nodePath: any) {
        const body = nodePath.node.body.body;
        const line = nodePath.node.loc?.start.line ?? 0;
        if (body.length === 0) {
          issues.push({
            type: 'missing-error-handling',
            ruleId: 'missing-error-handling/empty-catch',
            severity: 'high',
            file: filePath,
            line,
            description:
              'Empty catch block suppresses failures and makes production behavior hard to diagnose.',
            confidence: 0.95,
            snippet: getSnippet(source, line),
          });
        }
      },
    } as any);
  } catch {
    return issues;
  }

  return dedup(issues);
}

function dedup(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const key = `${i.type}:${i.line}:${i.description}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
