import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { Issue } from '../../types';
import { ParsedAST, getSnippet, sourceLines } from '../../engine/parser';

/** Threshold for "this function does too much", measured in own (non-nested) lines. */
const LONG_FUNCTION_LINES = 60;

interface FunctionFrame {
  name: string;
  line: number;
  endLine: number;
  paramCount: number;
  complexity: number;
  maxDepth: number;
  currentDepth: number;
  /** Non-blank lines belonging to functions declared inside this one. */
  nestedLines: number;
}

function getFunctionName(nodePath: any): string {
  const node = nodePath.node;
  if (t.isFunctionDeclaration(node) && node.id) return node.id.name;
  if ((t.isObjectMethod(node) || t.isClassMethod(node)) && t.isIdentifier(node.key))
    return node.key.name;
  if (t.isVariableDeclarator(nodePath.parent) && t.isIdentifier(nodePath.parent.id))
    return nodePath.parent.id.name;
  if (t.isObjectProperty(nodePath.parent) && t.isIdentifier(nodePath.parent.key))
    return nodePath.parent.key.name;
  return 'anonymous';
}

function hasValidationGuard(nodePath: any, paramNames: Set<string>): boolean {
  let guarded = false;

  nodePath.traverse({
    IfStatement(innerPath: any) {
      const text = String(innerPath.get('test').toString());
      for (const param of paramNames) {
        if (
          text.includes(`!${param}`) ||
          text.includes(`${param} == null`) ||
          text.includes(`${param} === null`) ||
          text.includes(`typeof ${param}`) ||
          text.includes(`Array.isArray(${param}`)
        ) {
          guarded = true;
        }
      }
    },
  });

  return guarded;
}

function usesParamUnsafely(nodePath: any, paramNames: Set<string>): string | null {
  let unsafe: string | null = null;

  nodePath.traverse({
    MemberExpression(innerPath: any) {
      if (unsafe) return;
      const node = innerPath.node as t.MemberExpression;
      if (!t.isIdentifier(node.object) || !paramNames.has(node.object.name)) return;
      if (!t.isIdentifier(node.property)) return;

      const riskyProps = new Set([
        'trim',
        'toLowerCase',
        'toUpperCase',
        'map',
        'filter',
        'reduce',
        'forEach',
        'split',
        'length',
        'replace',
        'includes',
      ]);

      if (riskyProps.has(node.property.name)) {
        unsafe = `${node.object.name}.${node.property.name}`;
      }
    },
  });

  return unsafe;
}

export function analyzeComplexity(ast: ParsedAST, filePath: string, source: string): Issue[] {
  const issues: Issue[] = [];
  const stack: FunctionFrame[] = [];

  const bump = (amount = 1) => {
    const current = stack[stack.length - 1];
    if (current) current.complexity += amount;
  };

  const enterBranch = () => {
    bump();
    const current = stack[stack.length - 1];
    if (!current) return;
    current.currentDepth += 1;
    current.maxDepth = Math.max(current.maxDepth, current.currentDepth);
  };

  const exitBranch = () => {
    const current = stack[stack.length - 1];
    if (current) current.currentDepth = Math.max(0, current.currentDepth - 1);
  };

  try {
    traverse(ast, {
      'FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod': {
        enter(nodePath: any) {
          const node = nodePath.node as t.Function;
          stack.push({
            name: getFunctionName(nodePath),
            line: node.loc?.start.line ?? 0,
            endLine: node.loc?.end.line ?? node.loc?.start.line ?? 0,
            paramCount: node.params.length,
            complexity: 1,
            maxDepth: 0,
            currentDepth: 0,
            nestedLines: 0,
          });
        },
        exit(nodePath: any) {
          const frame = stack.pop();
          if (!frame) return;

          const severity = frame.complexity >= 18 || frame.maxDepth >= 5 ? 'high' : 'medium';
          if (frame.complexity >= 10 || frame.maxDepth >= 4) {
            issues.push({
              type: 'high-complexity',
              ruleId: 'high-complexity/branching',
              severity,
              file: filePath,
              line: frame.line,
              description: `Function '${frame.name}' has high branch complexity (${frame.complexity}) and nesting depth ${frame.maxDepth}; split paths or add focused tests.`,
              confidence: severity === 'high' ? 0.9 : 0.78,
              snippet: getSnippet(source, frame.line),
            });
          }

          if (frame.endLine > frame.line) {
            const nonBlankLines = sourceLines(source)
              .slice(frame.line - 1, frame.endLine)
              .filter((line) => line.trim().length > 0).length;

            // Charge a function only for the code it owns. A function whose
            // body is mostly nested handlers (visitors, callbacks, route
            // definitions) is a container, and reporting it alongside every
            // handler inside it counted the same lines many times over.
            const ownLines = nonBlankLines - frame.nestedLines;
            const parent = stack[stack.length - 1];
            if (parent) parent.nestedLines += nonBlankLines;

            if (ownLines > LONG_FUNCTION_LINES) {
              issues.push({
                type: 'high-complexity',
                ruleId: 'high-complexity/long-function',
                severity: 'medium',
                file: filePath,
                line: frame.line,
                description: `Function '${frame.name}' contains ${ownLines} non-blank lines of its own logic; split multi-responsibility logic into smaller units.`,
                confidence: 0.76,
                snippet: getSnippet(source, frame.line),
              });
            }
          }

          if (frame.paramCount > 5 && frame.name !== 'anonymous') {
            issues.push({
              type: 'high-complexity',
              ruleId: 'high-complexity/parameter-count',
              severity: 'low',
              file: filePath,
              line: frame.line,
              description: `Function '${frame.name}' accepts ${frame.paramCount} parameters; prefer an options object or smaller API surface.`,
              confidence: 0.68,
              snippet: getSnippet(source, frame.line),
            });
          }

          const params = (nodePath.node.params as t.Node[])
            .filter(t.isIdentifier)
            .filter((p: t.Identifier) => !p.typeAnnotation)
            .map((p) => (p as t.Identifier).name);
          if (params.length > 0 && frame.name !== 'anonymous') {
            const paramNames = new Set(params);
            const unsafe = usesParamUnsafely(nodePath, paramNames);
            if (unsafe && !hasValidationGuard(nodePath, paramNames)) {
              issues.push({
                type: 'unguarded-input',
                ruleId: 'unguarded-input/unchecked-parameter',
                severity: 'medium',
                file: filePath,
                line: frame.line,
                description: `Function '${frame.name}' uses '${unsafe}' without an obvious null/type guard; edge inputs may crash.`,
                confidence: 0.72,
                snippet: getSnippet(source, frame.line),
              });
            }
          }
        },
      },

      IfStatement: { enter: enterBranch, exit: exitBranch },
      ForStatement: { enter: enterBranch, exit: exitBranch },
      ForInStatement: { enter: enterBranch, exit: exitBranch },
      ForOfStatement: { enter: enterBranch, exit: exitBranch },
      WhileStatement: { enter: enterBranch, exit: exitBranch },
      DoWhileStatement: { enter: enterBranch, exit: exitBranch },
      SwitchCase(nodePath: any) {
        if (nodePath.node.test) bump();
      },
      ConditionalExpression: { enter: enterBranch, exit: exitBranch },
      LogicalExpression(nodePath: any) {
        if (nodePath.node.operator === '&&' || nodePath.node.operator === '||') bump();
      },
      CatchClause() {
        bump();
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
