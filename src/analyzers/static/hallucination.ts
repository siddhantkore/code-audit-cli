import traverse from '@babel/traverse';
import * as t from '@babel/types';
import { Issue } from '../../types';
import { ParsedAST, getSnippet } from '../../engine/parser';

// ─── Pattern Definitions ────────────────────────────────────────────────────

/** Placeholder strings that are clearly fake */
const PLACEHOLDER_STRINGS =
  /^(foo|bar|baz|qux|quux|dummy|fake|mock|stub|lorem ipsum|test data|sample|placeholder|temp|todo|fixme|xxx|asdf|abc123)$/i;

/** Sequential fake-name patterns like user1, item2, product_3 */
const SEQUENTIAL_NAME =
  /^(user|item|product|record|entry|row|data|node|element|obj|thing|sample|test|dummy|mock|fake)\s*[-_]?\s*\d+$/i;

/** Clearly fake/placeholder email patterns */
const FAKE_EMAIL =
  /^(test|user\d*|admin|foo|bar|example|dummy|mock|sample|noreply|no-reply)@(test|example|dummy|fake|mock|placeholder|temp|localhost)\.(com|org|net|io)$/i;

/** Placeholder URLs */
const FAKE_URL =
  /^https?:\/\/(localhost|example\.com|test\.com|foo\.bar|dummy\.com|placeholder\.com)/i;
const TEST_FILE_PATTERN = /\.(test|spec)\.[cm]?[jt]sx?$|__tests__[\\/]/;
const COMMON_TEST_EMAIL = /^(test|user\d*)@example\.com$/i;

function isTestFile(filePath: string): boolean {
  return TEST_FILE_PATTERN.test(filePath);
}

/** Repeated sequential patterns like [1,2,3,4,5] */
function isSequentialArray(node: t.ArrayExpression): boolean {
  const els = node.elements.filter(Boolean) as t.Expression[];
  if (els.length < 4) return false;
  if (!els.every((el) => t.isNumericLiteral(el))) return false;
  const nums = (els as t.NumericLiteral[]).map((el) => el.value);
  // Check if consecutive integers
  for (let i = 1; i < nums.length; i++) {
    if (nums[i] !== nums[i - 1] + 1) return false;
  }
  return true;
}

/** Checks if an array contains multiple objects with sequential fake-named fields */
function containsFakeRecords(node: t.ArrayExpression): { found: boolean; count: number } {
  const objs = node.elements.filter((el) => el && t.isObjectExpression(el)) as t.ObjectExpression[];

  if (objs.length < 2) return { found: false, count: 0 };

  let fakeCount = 0;
  for (const obj of objs) {
    for (const prop of obj.properties) {
      if (!t.isObjectProperty(prop) || !t.isStringLiteral(prop.value)) continue;
      const val = (prop.value as t.StringLiteral).value;
      if (SEQUENTIAL_NAME.test(val) || PLACEHOLDER_STRINGS.test(val) || FAKE_EMAIL.test(val)) {
        fakeCount++;
      }
    }
  }

  return { found: fakeCount >= 2, count: fakeCount };
}

export function analyzeHallucinationPatterns(
  ast: ParsedAST,
  filePath: string,
  source: string
): Issue[] {
  const issues: Issue[] = [];
  const testFile = isTestFile(filePath);

  try {
    traverse(ast, {
      // ── String literal checks ──────────────────────────────────
      StringLiteral(nodePath) {
        const node = nodePath.node;
        const val = node.value;
        const line = node.loc?.start.line ?? 0;

        // Skip import paths and require calls
        if (
          t.isImportDeclaration(nodePath.parent) ||
          (t.isCallExpression(nodePath.parent) &&
            t.isIdentifier((nodePath.parent as t.CallExpression).callee) &&
            (nodePath.parent as t.CallExpression).callee.type === 'Identifier' &&
            ((nodePath.parent as t.CallExpression).callee as t.Identifier).name === 'require')
        ) {
          return;
        }

        if (FAKE_EMAIL.test(val)) {
          if (testFile && COMMON_TEST_EMAIL.test(val)) return;
          issues.push({
            type: 'hallucination-pattern',
            ruleId: 'hallucination-pattern/fake-email',
            severity: testFile ? 'low' : 'medium',
            file: filePath,
            line,
            description: `Synthetic email address detected: "${val}". Use realistic fixtures or a faker library when this data represents app behavior.`,
            confidence: testFile ? 0.45 : 0.9,
            snippet: getSnippet(source, line),
          });
          return;
        }

        if (SEQUENTIAL_NAME.test(val)) {
          issues.push({
            type: 'hallucination-pattern',
            ruleId: 'hallucination-pattern/sequential-value',
            severity: testFile ? 'low' : 'medium',
            file: filePath,
            line,
            description: `Sequential placeholder value detected: "${val}". Looks like AI-generated fake data.`,
            confidence: testFile ? 0.5 : 0.8,
            snippet: getSnippet(source, line),
          });
          return;
        }

        if (PLACEHOLDER_STRINGS.test(val) && val.length <= 20) {
          issues.push({
            type: 'hallucination-pattern',
            ruleId: 'hallucination-pattern/placeholder-string',
            severity: 'low',
            file: filePath,
            line,
            description: `Placeholder string value: "${val}". Replace with meaningful data.`,
            confidence: testFile ? 0.4 : 0.7,
            snippet: getSnippet(source, line),
          });
        }

        if (FAKE_URL.test(val)) {
          issues.push({
            type: 'hallucination-pattern',
            ruleId: 'hallucination-pattern/placeholder-url',
            severity: 'low',
            file: filePath,
            line,
            description: `Placeholder URL detected: "${val}".`,
            confidence: 0.75,
            snippet: getSnippet(source, line),
          });
        }
      },

      // ── Array checks ───────────────────────────────────────────
      ArrayExpression(nodePath) {
        const node = nodePath.node;
        const line = node.loc?.start.line ?? 0;

        if (isSequentialArray(node)) {
          const els = node.elements.filter(Boolean) as t.NumericLiteral[];
          issues.push({
            type: 'hallucination-pattern',
            ruleId: 'hallucination-pattern/sequential-array',
            severity: testFile ? 'low' : 'medium',
            file: filePath,
            line,
            description: `Sequential integer array [${els.map((e) => e.value).join(', ')}] detected. Looks like placeholder/mock data.`,
            confidence: testFile ? 0.45 : 0.85,
            snippet: getSnippet(source, line),
          });
          return;
        }

        const { found, count } = containsFakeRecords(node);
        if (found) {
          issues.push({
            type: 'hallucination-pattern',
            ruleId: 'hallucination-pattern/fake-record-array',
            severity: testFile ? 'low' : 'high',
            file: filePath,
            line,
            description: `Array of ${node.elements.length} objects contains ${count} synthetic/placeholder field values — likely AI-generated mock dataset.`,
            confidence: testFile ? 0.52 : 0.88,
            snippet: getSnippet(source, line),
          });
        }
      },

      // ── Variable name checks (user1, item2 as variable names) ──
      Identifier(nodePath) {
        const node = nodePath.node;
        // Only flag identifiers used as variable declarations, not properties
        if (!t.isVariableDeclarator(nodePath.parent) && !t.isAssignmentExpression(nodePath.parent))
          return;

        if (SEQUENTIAL_NAME.test(node.name)) {
          issues.push({
            type: 'hallucination-pattern',
            ruleId: 'hallucination-pattern/placeholder-variable',
            severity: 'low',
            file: filePath,
            line: node.loc?.start.line ?? 0,
            description: `Variable named '${node.name}' follows a sequential fake-data pattern.`,
            confidence: 0.65,
            snippet: getSnippet(source, node.loc?.start.line ?? 0),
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
    const key = `${i.type}:${i.line}:${i.description.slice(0, 30)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
