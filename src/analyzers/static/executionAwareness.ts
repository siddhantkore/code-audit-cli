import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { Issue } from '../../types';
import { ParsedAST, getSnippet } from '../../engine/parser';

function functionName(nodePath: any): string {
  const node = nodePath.node;
  if (t.isFunctionDeclaration(node) && node.id) return node.id.name;
  if (t.isFunctionExpression(node) && node.id) return node.id.name;
  if ((t.isObjectMethod(node) || t.isClassMethod(node)) && t.isIdentifier(node.key))
    return node.key.name;
  if (t.isVariableDeclarator(nodePath.parent) && t.isIdentifier(nodePath.parent.id))
    return nodePath.parent.id.name;
  if (t.isObjectProperty(nodePath.parent) && t.isIdentifier(nodePath.parent.key))
    return nodePath.parent.key.name;
  return 'anonymous';
}

function isConstantReturn(node: t.Node | null | undefined): boolean {
  if (!node) return false;
  if (
    t.isStringLiteral(node) ||
    t.isNumericLiteral(node) ||
    t.isBooleanLiteral(node) ||
    t.isNullLiteral(node)
  )
    return true;
  if (t.isIdentifier(node) && node.name === 'undefined') return true;
  if (t.isArrayExpression(node)) return node.elements.length === 0;
  if (t.isObjectExpression(node)) return node.properties.length === 0;
  return false;
}

function isPublicFunction(nodePath: any): boolean {
  let current = nodePath.parentPath;
  while (current) {
    if (current.isExportNamedDeclaration() || current.isExportDefaultDeclaration()) return true;
    if (current.isAssignmentExpression()) {
      const left = current.node.left;
      if (
        t.isMemberExpression(left) &&
        t.isIdentifier(left.object) &&
        left.object.name === 'module'
      )
        return true;
      if (
        t.isMemberExpression(left) &&
        t.isMemberExpression(left.object) &&
        t.isIdentifier(left.object.object) &&
        left.object.object.name === 'module' &&
        t.isIdentifier(left.object.property) &&
        left.object.property.name === 'exports'
      ) {
        return true;
      }
    }
    current = current.parentPath;
  }
  return false;
}

function collectParamNames(param: t.Node): string[] {
  if (t.isIdentifier(param)) return [param.name];
  if (t.isRestElement(param)) return collectParamNames(param.argument);
  if (t.isAssignmentPattern(param)) return collectParamNames(param.left);
  if (t.isObjectPattern(param) || t.isArrayPattern(param)) {
    return Object.keys(t.getBindingIdentifiers(param));
  }
  return [];
}

export function analyzeExecutionAwareness(
  ast: ParsedAST,
  filePath: string,
  source: string
): Issue[] {
  const issues: Issue[] = [];

  try {
    traverse(ast, {
      'FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod'(
        nodePath: any
      ) {
        const node = nodePath.node as t.Function;
        const name = functionName(nodePath);
        const line = node.loc?.start.line ?? 0;
        const params = node.params.flatMap(collectParamNames);
        if (params.length === 0) return;

        const paramNames = new Set(params);
        const used = new Set<string>();
        // Nested functions are traversed on purpose: a parameter captured by a
        // closure (`makeAdder(a) => (b) => a + b`) is used, and skipping inner
        // scopes reported every closure parameter as unused.
        nodePath.traverse({
          Identifier(innerPath: any) {
            if (!paramNames.has(innerPath.node.name)) return;
            if (!innerPath.isReferencedIdentifier()) return;
            used.add(innerPath.node.name);
          },
          JSXIdentifier(innerPath: any) {
            if (paramNames.has(innerPath.node.name)) used.add(innerPath.node.name);
          },
        });

        const unused = params.filter((param) => !param.startsWith('_') && !used.has(param));

        if (unused.length > 0 && name !== 'anonymous') {
          issues.push({
            type: 'unused-parameter',
            ruleId: 'unused-parameter/unused',
            severity: isPublicFunction(nodePath) ? 'medium' : 'low',
            file: filePath,
            line,
            description: `Function '${name}' accepts unused parameter${unused.length === 1 ? '' : 's'}: ${unused.join(', ')}.`,
            confidence: 0.76,
            snippet: getSnippet(source, line),
          });
        }

        // Only returns that belong to *this* function decide its output:
        // returns inside nested callbacks describe the callback, not the
        // exported surface.
        const returns: t.ReturnStatement[] = [];
        nodePath.traverse({
          Function(innerPath: any) {
            innerPath.skip();
          },
          ReturnStatement(returnPath: any) {
            returns.push(returnPath.node as t.ReturnStatement);
          },
        });

        if (
          returns.length > 0 &&
          returns.every((ret) => isConstantReturn(ret.argument)) &&
          isPublicFunction(nodePath)
        ) {
          issues.push({
            type: 'constant-output',
            ruleId: 'constant-output/constant-return',
            severity: returns.length > 1 ? 'medium' : 'low',
            file: filePath,
            line,
            description: `Exported function '${name}' returns constant output for every observed return path.`,
            confidence: 0.82,
            snippet: getSnippet(source, line),
          });
        }
      },
    } as any);
  } catch {
    return issues;
  }

  return issues;
}
