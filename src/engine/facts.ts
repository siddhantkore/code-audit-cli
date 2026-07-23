import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { ParsedAST } from './parser';

export interface FileFacts {
  imports: string[];
  exports: string[];
  functions: string[];
}

function functionName(nodePath: any): string | null {
  const node = nodePath.node;

  if (t.isFunctionDeclaration(node) && node.id) return node.id.name;
  if ((t.isObjectMethod(node) || t.isClassMethod(node)) && t.isIdentifier(node.key)) {
    return node.key.name;
  }
  if (t.isVariableDeclarator(nodePath.parent) && t.isIdentifier(nodePath.parent.id)) {
    return nodePath.parent.id.name;
  }
  if (t.isObjectProperty(nodePath.parent) && t.isIdentifier(nodePath.parent.key)) {
    return nodePath.parent.key.name;
  }
  if (t.isAssignmentExpression(nodePath.parent) && t.isMemberExpression(nodePath.parent.left)) {
    const left = nodePath.parent.left;
    if (t.isIdentifier(left.property)) return left.property.name;
    if (t.isStringLiteral(left.property)) return left.property.value;
  }

  return null;
}

function exportName(declaration: t.Declaration | t.Expression | null | undefined): string | null {
  if (!declaration) return null;
  if (
    (t.isFunctionDeclaration(declaration) || t.isClassDeclaration(declaration)) &&
    declaration.id
  ) {
    return declaration.id.name;
  }
  if (t.isVariableDeclaration(declaration)) {
    const first = declaration.declarations[0];
    return t.isIdentifier(first?.id) ? first.id.name : null;
  }
  return null;
}

export function collectFileFacts(ast: ParsedAST): FileFacts {
  const imports = new Set<string>();
  const exports = new Set<string>();
  const functions = new Set<string>();

  try {
    traverse(ast, {
      ImportDeclaration(nodePath) {
        imports.add(nodePath.node.source.value);
      },

      CallExpression(nodePath) {
        const node = nodePath.node;
        if (
          t.isIdentifier(node.callee) &&
          node.callee.name === 'require' &&
          t.isStringLiteral(node.arguments[0])
        ) {
          imports.add(node.arguments[0].value);
        }
      },

      ExportNamedDeclaration(nodePath) {
        const named = exportName(nodePath.node.declaration);
        if (named) exports.add(named);
        for (const specifier of nodePath.node.specifiers) {
          if (t.isExportSpecifier(specifier) && t.isIdentifier(specifier.exported)) {
            exports.add(specifier.exported.name);
          }
        }
      },

      ExportDefaultDeclaration(nodePath) {
        const named = exportName(nodePath.node.declaration);
        exports.add(named ?? 'default');
      },

      AssignmentExpression(nodePath) {
        const left = nodePath.node.left;
        if (!t.isMemberExpression(left)) return;
        if (
          t.isIdentifier(left.object) &&
          left.object.name === 'exports' &&
          t.isIdentifier(left.property)
        ) {
          exports.add(left.property.name);
        }
        if (
          t.isMemberExpression(left.object) &&
          t.isIdentifier(left.object.object) &&
          left.object.object.name === 'module' &&
          t.isIdentifier(left.object.property) &&
          left.object.property.name === 'exports'
        ) {
          exports.add(
            t.isIdentifier(left.property)
              ? left.property.name
              : t.isStringLiteral(left.property)
                ? left.property.value
                : 'module.exports'
          );
        }
        if (
          t.isIdentifier(left.object) &&
          left.object.name === 'module' &&
          t.isIdentifier(left.property) &&
          left.property.name === 'exports'
        ) {
          exports.add('module.exports');
        }
      },

      'FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod'(
        nodePath: any
      ) {
        const name = functionName(nodePath);
        if (name) functions.add(name);
      },
    } as any);
  } catch {
    return { imports: [], exports: [], functions: [] };
  }

  return {
    imports: Array.from(imports).sort(),
    exports: Array.from(exports).sort(),
    functions: Array.from(functions).sort(),
  };
}
