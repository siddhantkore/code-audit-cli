import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { Issue } from '../../types';
import { ParsedAST, getSnippet } from '../../engine/parser';

function functionName(nodePath: any): string {
  const node = nodePath.node;
  if (t.isFunctionDeclaration(node) && node.id) return node.id.name;
  if (t.isFunctionExpression(node) && node.id) return node.id.name;
  if ((t.isObjectMethod(node) || t.isClassMethod(node)) && t.isIdentifier(node.key)) return node.key.name;
  if (t.isVariableDeclarator(nodePath.parent) && t.isIdentifier(nodePath.parent.id)) return nodePath.parent.id.name;
  if (t.isObjectProperty(nodePath.parent) && t.isIdentifier(nodePath.parent.key)) return nodePath.parent.key.name;
  return 'anonymous';
}

function isConstantReturn(node: t.Node | null | undefined): boolean {
  if (!node) return false;
  if (t.isStringLiteral(node) || t.isNumericLiteral(node) || t.isBooleanLiteral(node) || t.isNullLiteral(node)) return true;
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
      if (t.isMemberExpression(left) && t.isIdentifier(left.object) && left.object.name === 'module') return true;
      if (t.isMemberExpression(left) && t.isMemberExpression(left.object) &&
          t.isIdentifier(left.object.object) && left.object.object.name === 'module' &&
          t.isIdentifier(left.object.property) && left.object.property.name === 'exports') {
        return true;
      }
    }
    current = current.parentPath;
  }
  return false;
}

export function analyzeExecutionAwareness(
  ast: ParsedAST,
  filePath: string,
  source: string,
): Issue[] {
  const issues: Issue[] = [];

  try {
    traverse(ast, {
      'FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod'(nodePath: any) {
        const node = nodePath.node as t.Function;
        const name = functionName(nodePath);
        const line = node.loc?.start.line ?? 0;
        const params = node.params.filter(t.isIdentifier) as t.Identifier[];
        if (params.length === 0) return;

        const used = new Set<string>();
        nodePath.traverse({
          Identifier(innerPath: any) {
            if (innerPath.isBindingIdentifier()) return;
            used.add(innerPath.node.name);
          },
        });

        const unused = params
          .map(param => param.name)
          .filter(param => !param.startsWith('_') && !used.has(param));

        if (unused.length > 0 && name !== 'anonymous') {
          issues.push({
            type: 'unused-parameter',
            severity: isPublicFunction(nodePath) ? 'medium' : 'low',
            file: filePath,
            line,
            description: `Function '${name}' accepts unused parameter${unused.length === 1 ? '' : 's'}: ${unused.join(', ')}.`,
            confidence: 0.76,
            snippet: getSnippet(source, line),
          });
        }

        const returns: t.ReturnStatement[] = [];
        nodePath.traverse({
          ReturnStatement(returnPath: any) {
            returns.push(returnPath.node as t.ReturnStatement);
          },
        });

        if (returns.length > 0 && returns.every(ret => isConstantReturn(ret.argument)) && isPublicFunction(nodePath)) {
          issues.push({
            type: 'constant-output',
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
