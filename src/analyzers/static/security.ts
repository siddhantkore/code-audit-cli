import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { Issue } from '../../types';
import { ParsedAST, getSnippet } from '../../engine/parser';

const SECRET_NAME =
  /(api[_-]?key|secret|token|password|passwd|private[_-]?key|client[_-]?secret|access[_-]?key)/i;
const SECRET_VALUE =
  /^(sk-[A-Za-z0-9]{16,}|pk_[A-Za-z0-9]{16,}|[A-Za-z0-9_=-]{32,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----)/;
const AWS_ACCESS_KEY = /\bAKIA[0-9A-Z]{16}\b/;
const PRIVATE_KEY_BLOCK = /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/;
const DB_URL_WITH_CREDENTIALS =
  /^(postgres|postgresql|mysql|mongodb|redis):\/\/[^:\s/]+:[^@\s/]+@/i;
const LOCALHOST_URL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\b/i;

function propertyName(node: t.ObjectProperty['key']): string | null {
  if (t.isIdentifier(node)) return node.name;
  if (t.isStringLiteral(node)) return node.value;
  return null;
}

function memberName(node: t.MemberExpression): string {
  const prop = t.isIdentifier(node.property)
    ? node.property.name
    : t.isStringLiteral(node.property)
      ? node.property.value
      : '?';
  if (t.isIdentifier(node.object)) return `${node.object.name}.${prop}`;
  return prop;
}

export function analyzeSecurity(ast: ParsedAST, filePath: string, source: string): Issue[] {
  const issues: Issue[] = [];
  const isTestOrConfig =
    /\.(test|spec|config)\.[cm]?[jt]sx?$|__tests__[\\/]/.test(filePath) ||
    /(^|[\\/])config[\\/]/i.test(filePath);

  const checkSecretLiteral = (value: string, line: number, context: string) => {
    if (
      !AWS_ACCESS_KEY.test(value) &&
      !PRIVATE_KEY_BLOCK.test(value) &&
      !DB_URL_WITH_CREDENTIALS.test(value)
    )
      return;
    issues.push({
      type: 'secret-risk',
      ruleId: 'secret-risk/credential-literal',
      severity: 'high',
      file: filePath,
      line,
      description: `Credential-like literal detected in ${context}; move secrets to environment or secret storage.`,
      confidence: 0.94,
      snippet: getSnippet(source, line),
    });
  };

  try {
    traverse(ast, {
      VariableDeclarator(nodePath: any) {
        const node = nodePath.node as t.VariableDeclarator;
        if (!t.isIdentifier(node.id) || !t.isStringLiteral(node.init)) return;
        const line = node.loc?.start.line ?? 0;
        if (SECRET_NAME.test(node.id.name) && SECRET_VALUE.test(node.init.value)) {
          issues.push({
            type: 'secret-risk',
            ruleId: 'secret-risk/named-secret',
            severity: 'high',
            file: filePath,
            line,
            description: `Possible hardcoded secret in variable '${node.id.name}'. Move credentials to environment or secret storage.`,
            confidence: 0.9,
            snippet: getSnippet(source, line),
          });
        }
        checkSecretLiteral(node.init.value, line, `variable '${node.id.name}'`);
      },

      ObjectProperty(nodePath: any) {
        const node = nodePath.node as t.ObjectProperty;
        if (!t.isStringLiteral(node.value)) return;
        const key = propertyName(node.key);
        const line = node.loc?.start.line ?? 0;

        if (key && SECRET_NAME.test(key) && SECRET_VALUE.test(node.value.value)) {
          issues.push({
            type: 'secret-risk',
            ruleId: 'secret-risk/named-secret',
            severity: 'high',
            file: filePath,
            line,
            description: `Possible hardcoded secret in object property '${key}'.`,
            confidence: 0.88,
            snippet: getSnippet(source, line),
          });
        }
        checkSecretLiteral(
          node.value.value,
          line,
          key ? `object property '${key}'` : 'object property'
        );

        if (key === 'origin' && node.value.value === '*') {
          issues.push({
            type: 'config-risk',
            ruleId: 'config-risk/cors-wildcard',
            severity: 'medium',
            file: filePath,
            line,
            description: 'CORS origin is set to "*"; review this before production deployment.',
            confidence: 0.82,
            snippet: getSnippet(source, line),
          });
        }

        if (!isTestOrConfig && LOCALHOST_URL.test(node.value.value)) {
          issues.push({
            type: 'config-risk',
            ruleId: 'config-risk/localhost-url',
            severity: 'low',
            file: filePath,
            line,
            description: `Localhost URL '${node.value.value}' appears in production source; move environment-specific endpoints to config.`,
            confidence: 0.64,
            snippet: getSnippet(source, line),
          });
        }
      },

      StringLiteral(nodePath: any) {
        if (t.isVariableDeclarator(nodePath.parent) || t.isObjectProperty(nodePath.parent)) return;
        const node = nodePath.node as t.StringLiteral;
        const line = node.loc?.start.line ?? 0;
        checkSecretLiteral(node.value, line, 'string literal');
      },

      AssignmentExpression(nodePath: any) {
        const node = nodePath.node as t.AssignmentExpression;
        if (!t.isMemberExpression(node.left)) return;
        const line = node.loc?.start.line ?? 0;
        const left = memberName(node.left);

        if (left.endsWith('innerHTML')) {
          issues.push({
            type: 'side-effect',
            ruleId: 'side-effect/inner-html',
            severity: 'medium',
            file: filePath,
            line,
            description: `Direct '${left}' assignment can introduce XSS if data is user-controlled.`,
            confidence: 0.78,
            snippet: getSnippet(source, line),
          });
        }
      },

      JSXAttribute(nodePath: any) {
        const node = nodePath.node as t.JSXAttribute;
        const line = node.loc?.start.line ?? 0;
        if (t.isJSXIdentifier(node.name) && node.name.name === 'dangerouslySetInnerHTML') {
          issues.push({
            type: 'side-effect',
            ruleId: 'side-effect/dangerous-html',
            severity: 'high',
            file: filePath,
            line,
            description:
              'dangerouslySetInnerHTML requires explicit sanitization; verify this data path manually.',
            confidence: 0.9,
            snippet: getSnippet(source, line),
          });
        }
      },

      TemplateLiteral(nodePath: any) {
        const parent = nodePath.parent;
        const line = nodePath.node.loc?.start.line ?? 0;
        if (!t.isCallExpression(parent)) return;
        const calleeText = String(nodePath.parentPath.get('callee').toString());
        if (/(query|execute|raw|sql)/i.test(calleeText)) {
          issues.push({
            type: 'secret-risk',
            ruleId: 'secret-risk/query-template',
            severity: 'high',
            file: filePath,
            line,
            description:
              'Template literal is passed to a query-like call; use parameterized queries to avoid injection risk.',
            confidence: 0.74,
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
