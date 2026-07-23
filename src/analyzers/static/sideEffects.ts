import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { Issue } from '../../types';
import { ParsedAST, getSnippet } from '../../engine/parser';

const GLOBAL_OBJECTS = new Set(['window', 'global', 'globalThis', 'self']);

/**
 * Only names that are unambiguously promise-returning in every codebase.
 * Everything else (`save`, `send`, `query`, `load`, …) is inferred per file:
 * a name counts as async when it is declared async here, or awaited somewhere
 * else in the same file. Guessing from a name list produced false positives on
 * ordinary synchronous helpers.
 */
const ALWAYS_ASYNC_CALLS = new Set(['fetch']);
const CONSOLE_METHODS = new Set(['log', 'debug', 'warn']);
const COMMENT_MARKER = /\b(TODO|FIXME|HACK)\b/i;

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

function calleeName(callee: t.CallExpression['callee']): string | null {
  if (t.isIdentifier(callee)) return callee.name;
  if (t.isMemberExpression(callee) && t.isIdentifier(callee.property)) return callee.property.name;
  return null;
}

function isTestFile(filePath: string): boolean {
  return /\.(test|spec)\.[cm]?[jt]sx?$|__tests__[\\/]/.test(filePath);
}

function isAwaitedReturnedOrChained(nodePath: any): boolean {
  let current = nodePath.parentPath;
  while (current) {
    if (current.isAwaitExpression() || current.isReturnStatement() || current.isYieldExpression())
      return true;
    if (current.isMemberExpression()) {
      const prop = current.node.property;
      if (
        t.isIdentifier(prop) &&
        (prop.name === 'then' || prop.name === 'catch' || prop.name === 'finally')
      )
        return true;
    }
    if (
      current.isExpressionStatement() ||
      current.isVariableDeclarator() ||
      current.isAssignmentExpression()
    )
      return false;
    if (
      current.isFunctionDeclaration() ||
      current.isFunctionExpression() ||
      current.isArrowFunctionExpression()
    )
      return false;
    current = current.parentPath;
  }
  return false;
}

export function analyzeSideEffects(ast: ParsedAST, filePath: string, source: string): Issue[] {
  const issues: Issue[] = [];
  const testFile = isTestFile(filePath);
  const asyncFunctions = new Set<string>();
  const awaitedNames = new Set<string>();

  try {
    traverse(ast, {
      Function(nodePath: any) {
        const node = nodePath.node as t.Function;
        if (!node.async) return;
        if (t.isFunctionDeclaration(node) && node.id) asyncFunctions.add(node.id.name);
        if (
          (t.isObjectMethod(node) || t.isClassMethod(node)) &&
          t.isIdentifier((node as t.ObjectMethod).key)
        ) {
          asyncFunctions.add(((node as t.ObjectMethod).key as t.Identifier).name);
        }
        if (t.isVariableDeclarator(nodePath.parent) && t.isIdentifier(nodePath.parent.id)) {
          asyncFunctions.add(nodePath.parent.id.name);
        }
      },
      AwaitExpression(nodePath: any) {
        const argument = (nodePath.node as t.AwaitExpression).argument;
        if (!t.isCallExpression(argument)) return;
        const name = calleeName(argument.callee);
        if (name) awaitedNames.add(name);
      },
    } as any);

    for (const comment of ast.comments ?? []) {
      if (!COMMENT_MARKER.test(comment.value)) continue;
      const line = comment.loc?.start.line ?? 0;
      issues.push({
        type: 'side-effect',
        ruleId: 'side-effect/todo-comment',
        severity: 'low',
        file: filePath,
        line,
        description: `Comment marker '${comment.value.trim()}' indicates unfinished or risky generated code that needs review.`,
        confidence: 0.55,
        snippet: getSnippet(source, line),
      });
    }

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
            ruleId: 'side-effect/global-mutation',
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
              ruleId: 'side-effect/env-mutation',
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
            ruleId: 'side-effect/dom-mutation',
            severity: 'medium',
            file: filePath,
            line,
            description: `DOM mutation in non-UI file: '${memberExpressionToString(left)} = ...'. Consider moving to a component or utility.`,
            confidence: 0.7,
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
            ruleId: 'side-effect/eval',
            severity: 'high',
            file: filePath,
            line,
            description: `eval() call detected — executes arbitrary code, major security risk.`,
            confidence: 0.99,
            snippet: getSnippet(source, line),
          });
        }

        if (
          !testFile &&
          t.isMemberExpression(callee) &&
          t.isIdentifier(callee.object) &&
          callee.object.name === 'console' &&
          t.isIdentifier(callee.property) &&
          CONSOLE_METHODS.has(callee.property.name)
        ) {
          issues.push({
            type: 'side-effect',
            ruleId: 'side-effect/console-call',
            severity: 'low',
            file: filePath,
            line,
            description: `console.${callee.property.name}() call left in production source; route diagnostics through a logger or remove it.`,
            confidence: 0.7,
            snippet: getSnippet(source, line),
          });
        }

        const name = calleeName(callee);
        const knownAsync =
          !!name &&
          (asyncFunctions.has(name) || awaitedNames.has(name) || ALWAYS_ASYNC_CALLS.has(name));
        if (name && knownAsync && !isAwaitedReturnedOrChained(nodePath)) {
          issues.push({
            type: 'side-effect',
            ruleId: 'side-effect/unawaited-async',
            severity: 'medium',
            file: filePath,
            line,
            description: `Async call '${name}()' is not awaited, returned, or chained; rejections and ordering are lost.`,
            confidence: asyncFunctions.has(name) ? 0.82 : 0.7,
            snippet: getSnippet(source, line),
          });
        }

        // setTimeout/setInterval with string argument
        if (
          t.isIdentifier(callee) &&
          (callee.name === 'setTimeout' || callee.name === 'setInterval') &&
          node.arguments.length > 0 &&
          t.isStringLiteral(node.arguments[0])
        ) {
          issues.push({
            type: 'side-effect',
            ruleId: 'side-effect/timer-string',
            severity: 'medium',
            file: filePath,
            line,
            description: `${callee.name}() called with a string argument — equivalent to eval(). Use a function reference instead.`,
            confidence: 0.95,
            snippet: getSnippet(source, line),
          });
        }
      },

      DebuggerStatement(nodePath: any) {
        const line = nodePath.node.loc?.start.line ?? 0;
        issues.push({
          type: 'side-effect',
          ruleId: 'side-effect/debugger',
          severity: 'high',
          file: filePath,
          line,
          description:
            'debugger statement left in source; execution will pause when developer tools are attached.',
          confidence: 0.98,
          snippet: getSnippet(source, line),
        });
      },

      NewExpression(nodePath) {
        const node = nodePath.node;
        const line = node.loc?.start.line ?? 0;
        if (t.isIdentifier(node.callee) && node.callee.name === 'Function') {
          issues.push({
            type: 'side-effect',
            ruleId: 'side-effect/dynamic-function',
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
  return issues.filter((i) => {
    const key = `${i.type}:${i.file}:${i.line}:${i.description}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
