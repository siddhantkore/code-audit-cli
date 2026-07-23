import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { Issue } from '../../types';
import { ParsedAST, getSnippet } from '../../engine/parser';

/**
 * Checks whether an expression is entirely composed of literal values
 * (strings, numbers, booleans, null, undefined) — no variables or calls.
 */
function isLiteralExpression(node: t.Expression | null | undefined): boolean {
  if (!node) return false;
  if (
    t.isStringLiteral(node) ||
    t.isNumericLiteral(node) ||
    t.isBooleanLiteral(node) ||
    t.isNullLiteral(node)
  )
    return true;
  if (t.isIdentifier(node) && node.name === 'undefined') return true;
  if (t.isTemplateLiteral(node) && node.expressions.length === 0) return true;
  if (t.isArrayExpression(node)) {
    return (node.elements as (t.Expression | null)[]).every(
      (el) => el === null || isLiteralExpression(el as t.Expression)
    );
  }
  if (t.isObjectExpression(node)) {
    return node.properties.every((prop) => {
      if (!t.isObjectProperty(prop)) return false;
      return isLiteralExpression(prop.value as t.Expression);
    });
  }
  if (t.isUnaryExpression(node) && node.operator === '-') {
    return t.isNumericLiteral(node.argument);
  }
  return false;
}

/** Returns true if array looks like mock/demo data (3+ items, all primitives) */
function isMockArray(node: t.ArrayExpression): boolean {
  const els = node.elements.filter(Boolean) as t.Expression[];
  return els.length >= 3 && els.every((el) => isLiteralExpression(el));
}

/** Returns true if an object looks like a mock data record */
function isMockObject(node: t.ObjectExpression): boolean {
  if (node.properties.length < 3) return false;
  const keys = node.properties
    .filter(t.isObjectProperty)
    .map((p) => (t.isIdentifier(p.key) ? p.key.name : t.isStringLiteral(p.key) ? p.key.value : ''));
  const dataKeys =
    /^(id|name|title|email|phone|address|city|price|amount|status|role|description|image|photo|avatar|category|slug)$/i;
  const looksLikeRecord = node.properties.length >= 4 || keys.some((key) => dataKeys.test(key));
  if (!looksLikeRecord) return false;

  return node.properties.every((p) => {
    if (!t.isObjectProperty(p)) return false;
    return isLiteralExpression(p.value as t.Expression);
  });
}

function isDataLiteralExpression(node: t.Node | null | undefined): boolean {
  if (t.isArrayExpression(node)) return isMockArray(node);
  if (t.isObjectExpression(node)) return isMockObject(node);
  return false;
}

export function analyzeHardcodedData(ast: ParsedAST, filePath: string, source: string): Issue[] {
  const issues: Issue[] = [];

  // Track return statements per function to detect functions that
  // ONLY return hardcoded values
  interface FnInfo {
    name: string;
    line: number;
    returns: number;
    literalReturns: number;
    dataLiteralReturnLines: Set<number>;
    /** Parameter names declared by this function. */
    params: Set<string>;
    /** A parameter is read somewhere in the body — the output depends on input. */
    readsParams: boolean;
    /** Every return value is a bare boolean — a predicate, not mock data. */
    booleanOnly: boolean;
  }
  const fnStack: FnInfo[] = [];

  const paramNamesOf = (node: t.Function): Set<string> => {
    const names = new Set<string>();
    for (const param of node.params) {
      if (t.isIdentifier(param)) names.add(param.name);
      else if (t.isAssignmentPattern(param) && t.isIdentifier(param.left))
        names.add(param.left.name);
      else if (t.isRestElement(param) && t.isIdentifier(param.argument))
        names.add(param.argument.name);
      else if (t.isObjectPattern(param) || t.isArrayPattern(param)) {
        for (const name of Object.keys(t.getBindingIdentifiers(param))) names.add(name);
      }
    }
    return names;
  };

  const visitor = {
    // ── Enter functions ──────────────────────────────────────────
    'FunctionDeclaration|FunctionExpression|ArrowFunctionExpression': {
      enter(nodePath: any) {
        const node = nodePath.node as t.Function;
        let name = 'anonymous';
        if (t.isFunctionDeclaration(node) && node.id) {
          name = node.id.name;
        } else if (t.isVariableDeclarator(nodePath.parent) && t.isIdentifier(nodePath.parent.id)) {
          name = nodePath.parent.id.name;
        } else if (t.isObjectProperty(nodePath.parent) && t.isIdentifier(nodePath.parent.key)) {
          name = (nodePath.parent.key as t.Identifier).name;
        } else if (
          t.isAssignmentExpression(nodePath.parent) &&
          t.isMemberExpression(nodePath.parent.left)
        ) {
          name = 'method';
        }
        const frame: FnInfo = {
          name,
          line: node.loc?.start.line ?? 0,
          returns: 0,
          literalReturns: 0,
          dataLiteralReturnLines: new Set<number>(),
          params: paramNamesOf(node),
          readsParams: false,
          booleanOnly: true,
        };
        fnStack.push(frame);

        if (t.isArrowFunctionExpression(node) && !t.isBlockStatement(node.body)) {
          const body = node.body as t.Expression;
          const line = body.loc?.start.line ?? node.loc?.start.line ?? 0;
          frame.returns = 1;
          if (!t.isBooleanLiteral(body)) frame.booleanOnly = false;
          if (isLiteralExpression(body)) frame.literalReturns = 1;
          if (isDataLiteralExpression(body)) {
            frame.literalReturns = 1;
            frame.dataLiteralReturnLines.add(line);
            if (t.isArrayExpression(body) && isMockArray(body)) {
              issues.push({
                type: 'hardcoded-data',
                ruleId: 'hardcoded-data/array-return',
                severity: 'high',
                file: filePath,
                line,
                description: `Function returns a hardcoded array with ${body.elements.length} literal items — replace with real data source.`,
                confidence: 0.9,
                snippet: getSnippet(source, line),
              });
            }
            if (t.isObjectExpression(body) && isMockObject(body)) {
              issues.push({
                type: 'hardcoded-data',
                ruleId: 'hardcoded-data/object-return',
                severity: 'medium',
                file: filePath,
                line,
                description: `Function returns a fully hardcoded object — consider using a real model or factory.`,
                confidence: 0.75,
                snippet: getSnippet(source, line),
              });
            }
          }
        }
      },
      exit() {
        const info = fnStack.pop();
        if (!info || info.returns === 0) return;

        // A stub is a function whose output cannot vary: it never reads its
        // inputs and hands back canned data. Predicates (`isThing(x) => true`)
        // and lookup/mapping helpers do read their inputs and were previously
        // reported as "likely a mock or stub", which was simply wrong.
        if (info.readsParams || info.booleanOnly) return;

        const singleDirectDataReturn = info.returns === 1 && info.dataLiteralReturnLines.size === 1;
        if (info.literalReturns === info.returns && info.returns >= 1 && !singleDirectDataReturn) {
          issues.push({
            type: 'hardcoded-data',
            ruleId: 'hardcoded-data/literal-only-function',
            severity: info.returns > 1 ? 'high' : 'medium',
            file: filePath,
            line: info.line,
            description: `Function '${info.name}' always returns hardcoded/literal data and never reads its inputs — likely a mock or stub.`,
            confidence: info.returns > 1 ? 0.85 : 0.65,
            snippet: getSnippet(source, info.line),
          });
        }
      },
    },

    // Any read of a parameter — including from a nested closure — means the
    // enclosing function's behavior depends on its inputs.
    Identifier(nodePath: any) {
      if (!nodePath.isReferencedIdentifier()) return;
      const name = nodePath.node.name as string;
      for (const frame of fnStack) {
        if (frame.params.has(name)) frame.readsParams = true;
      }
    },

    // ── Analyse return statements ────────────────────────────────
    ReturnStatement(nodePath: any) {
      const node = nodePath.node as t.ReturnStatement;
      const top = fnStack[fnStack.length - 1];
      if (!top) return;

      top.returns++;

      const arg = node.argument;
      if (!t.isBooleanLiteral(arg)) top.booleanOnly = false;
      if (!arg) return;

      if (isLiteralExpression(arg as t.Expression)) {
        top.literalReturns++;
      }

      if (isDataLiteralExpression(arg)) {
        top.dataLiteralReturnLines.add(node.loc?.start.line ?? 0);
      }

      // Flag large hardcoded arrays directly regardless of function
      if (t.isArrayExpression(arg) && isMockArray(arg)) {
        issues.push({
          type: 'hardcoded-data',
          ruleId: 'hardcoded-data/array-return',
          severity: 'high',
          file: filePath,
          line: node.loc?.start.line ?? 0,
          description: `Function returns a hardcoded array with ${arg.elements.length} literal items — replace with real data source.`,
          confidence: 0.9,
          snippet: getSnippet(source, node.loc?.start.line ?? 0),
        });
      }

      // Flag hardcoded object records
      if (t.isObjectExpression(arg) && isMockObject(arg)) {
        issues.push({
          type: 'hardcoded-data',
          ruleId: 'hardcoded-data/object-return',
          severity: 'medium',
          file: filePath,
          line: node.loc?.start.line ?? 0,
          description: `Function returns a fully hardcoded object — consider using a real model or factory.`,
          confidence: 0.75,
          snippet: getSnippet(source, node.loc?.start.line ?? 0),
        });
      }
    },

    // ── Flag variables assigned to large literal arrays ──────────
    VariableDeclarator(nodePath: any) {
      const node = nodePath.node as t.VariableDeclarator;
      if (!t.isIdentifier(node.id)) return;
      const init = node.init;
      if (!init) return;

      if (t.isArrayExpression(init) && isMockArray(init)) {
        const exported =
          t.isExportNamedDeclaration(nodePath.parent) ||
          t.isExportDefaultDeclaration(nodePath.parent);
        issues.push({
          type: 'hardcoded-data',
          ruleId: 'hardcoded-data/array-variable',
          severity: exported ? 'high' : 'medium',
          file: filePath,
          line: node.loc?.start.line ?? 0,
          description: `Variable '${node.id.name}' is assigned a hardcoded array of ${(init as t.ArrayExpression).elements.length} items — use a seed script or real data source.`,
          confidence: exported ? 0.88 : 0.7,
          snippet: getSnippet(source, node.loc?.start.line ?? 0),
        });
      }
    },
  };

  try {
    traverse(ast, visitor as any);
  } catch {
    // Silently skip unparseable files
  }

  return dedup(issues);
}

/** Remove exact-duplicate issues (same file + line + type) */
function dedup(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const key = `${i.type}:${i.file}:${i.line}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
