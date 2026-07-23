import { IssueType, Severity } from '../types';

/**
 * Rule catalogue and priority model.
 *
 * Two things live here on purpose:
 *
 * 1. Rule identity. Every finding carries a stable `ruleId` such as
 *    `side-effect/console-call`. Issue *types* are report categories, but a
 *    `TODO` comment and a `window.x = …` assignment are not the same problem,
 *    and users need to suppress, document, and prioritise them separately.
 *
 * 2. Ranking. Rank is derived, never hardcoded per category: it is a function
 *    of severity, the analyzer's own confidence for that specific finding, and
 *    the rule's importance. Severity owns a fixed band, so a low-severity
 *    finding can never outrank a high-severity one no matter how often it
 *    occurs.
 */

export interface RuleText {
  impact: string;
  recommendation: string;
  confidenceReason: string;
}

export interface RuleDefinition extends Partial<RuleText> {
  id: string;
  type: IssueType;
  /** 0–1 importance of this rule inside its severity band. */
  weight: number;
}

export interface ResolvedRule extends RuleText {
  id: string;
  type: IssueType;
  weight: number;
}

// ─── Category defaults ───────────────────────────────────────────────────────
// Used when a rule does not override the text, and as a fallback for issues
// created without a ruleId (e.g. by programmatic API consumers).

interface TypeProfile extends RuleText {
  weight: number;
  title: string;
}

const TYPE_PROFILES: Record<IssueType, TypeProfile> = {
  'secret-risk': {
    weight: 1,
    title: 'Security-Sensitive Code',
    confidenceReason:
      'High-confidence pattern: credential-like names or injection-prone query construction are visible in source.',
    impact:
      'Secrets and injection-prone calls can expose data, change production state, or make a local utility dangerous once wired to user input.',
    recommendation:
      'Move secrets into managed configuration and use parameterized APIs for data access.',
  },
  'side-effect': {
    weight: 0.8,
    title: 'Hidden Side Effects',
    confidenceReason: 'Direct mutation of a global/browser/runtime object is visible in the AST.',
    impact:
      'Hidden state changes can leak across requests, screens, or tests and produce non-deterministic behavior.',
    recommendation:
      'Isolate state behind dependency injection, framework state, or test mocking utilities.',
  },
  'empty-test': {
    weight: 0.92,
    title: 'Empty or Pending Tests',
    confidenceReason:
      'The test callback is empty or missing, so this result is directly observable.',
    impact: 'The suite can report success while no product behavior is protected from regressions.',
    recommendation:
      'Replace pending/empty tests with assertions that exercise the real branch or remove misleading tests.',
  },
  'fake-test': {
    weight: 0.9,
    title: 'Fake Tests',
    confidenceReason:
      'The assertion compares constants or asserts true, so it cannot fail because of application logic.',
    impact: 'False test confidence lets broken generated code pass review and deployment checks.',
    recommendation:
      'Assert real outputs, thrown errors, side effects, or rendered state from the unit under test.',
  },
  'no-assertion': {
    weight: 0.85,
    title: 'Tests Without Assertions',
    confidenceReason: 'A test body exists but no known assertion API is called.',
    impact:
      'The test may only check that code does not crash, which is weak regression protection.',
    recommendation: 'Add meaningful assertions or mark the test as an intentional smoke test.',
  },
  'missing-test-coverage': {
    weight: 0.8,
    title: 'Untested Source Surface',
    confidenceReason:
      'No nearby or importing test file was found for an exported or multi-function source surface.',
    impact:
      'Changes in this file can regress without a local safety net; this is especially risky for generated code.',
    recommendation:
      'Add focused tests around exported functions, controller paths, and UI branches.',
  },
  'missing-error-handling': {
    weight: 0.75,
    title: 'Missing Error Handling',
    confidenceReason:
      'The call shape is risky, but static analysis cannot always prove the caller handles the rejection.',
    impact:
      'Malformed input, network failures, or database errors can become crashes, blank UI states, or silent data loss.',
    recommendation:
      'Add try/catch, .catch(), error boundaries, or route-level error propagation as appropriate.',
  },
  'high-complexity': {
    weight: 0.7,
    title: 'High Complexity Hot Paths',
    confidenceReason: 'Branch count and nesting depth are structural metrics, not intent guesses.',
    impact:
      'Many paths in one function make edge cases harder to test and future changes easier to break.',
    recommendation:
      'Split independent branches, extract pure helpers, and add tests for the highest-risk paths.',
  },
  'dependency-risk': {
    weight: 0.68,
    title: 'Dependency Structure Risk',
    confidenceReason:
      'Imports and relative dependency edges are directly observed from the project graph.',
    impact:
      'Tightly coupled or cyclic files make legacy-style changes harder because small edits can ripple widely.',
    recommendation: 'Break cycles and move shared code into stable lower-level modules.',
  },
  'dead-logic': {
    weight: 0.66,
    title: 'Dead Logic',
    confidenceReason: 'The condition or unreachable statement is syntactically constant.',
    impact:
      'Dead branches often hide unfinished generated scaffolding or tests that never exercise the intended path.',
    recommendation:
      'Remove unreachable branches or replace constants with real feature/config checks.',
  },
  'constant-condition': {
    weight: 0.64,
    title: 'Constant Conditions',
    confidenceReason:
      'The condition is a literal value, so the branch decision does not vary at runtime.',
    impact: 'Only one behavior path is reachable, which can mask incomplete implementation.',
    recommendation: 'Replace literal conditions with real state checks or delete unreachable code.',
  },
  'unguarded-input': {
    weight: 0.6,
    title: 'Unguarded Input Usage',
    confidenceReason:
      'A parameter is used with a risky method and no obvious guard was found in the same function.',
    impact:
      'Null, undefined, or wrong-shaped inputs can crash the function outside the happy path.',
    recommendation:
      'Validate inputs at public boundaries or provide safe defaults before method calls.',
  },
  'hardcoded-data': {
    weight: 0.58,
    title: 'Hardcoded or Mock Data',
    confidenceReason:
      'Literal data is directly embedded in source; context determines whether it is risky mock data or harmless configuration.',
    impact:
      'Hardcoded domain records and static return values can make generated applications look complete without real data flow.',
    recommendation:
      'Use seed files, fixtures, configuration, dependency injection, or real data sources depending on intent.',
  },
  'hallucination-pattern': {
    weight: 0.56,
    title: 'Placeholder or Synthetic Data',
    confidenceReason:
      'The value matches known placeholder, localhost, sequential, or synthetic data patterns.',
    impact:
      'Placeholder values can leak into demos or production and make the system appear more integrated than it is.',
    recommendation:
      'Move local defaults to config and replace fake datasets with realistic fixtures or live sources.',
  },
  'duplicate-logic': {
    weight: 0.54,
    title: 'Duplicate Logic',
    confidenceReason: 'A repeated normalized source block was found in multiple files.',
    impact:
      'Copied logic drifts over time, causing one branch of behavior to be fixed while another remains broken.',
    recommendation:
      'Extract shared helpers for true duplication or document intentional UI/layout repetition.',
  },
  'weak-assertion': {
    weight: 0.52,
    title: 'Weak Assertions',
    confidenceReason:
      'The assertion is structurally weak, though it may still be useful in a narrow smoke-test context.',
    impact: 'Weak assertions reduce the chance that regressions are caught before review.',
    recommendation:
      'Assert behavior-specific values instead of generic truthiness or literal expectations.',
  },
  'config-risk': {
    weight: 0.5,
    title: 'Risky Configuration Defaults',
    confidenceReason: 'A risky default configuration value is visible in source.',
    impact:
      'Development defaults such as permissive CORS or localhost URLs can become deployment mistakes.',
    recommendation:
      'Require explicit production configuration and fail fast when required values are missing.',
  },
  'fragile-function': {
    weight: 0.48,
    title: 'Fragile Functions',
    confidenceReason:
      'The function shape suggests narrow input handling; deeper runtime proof is not available.',
    impact: 'The function may work only for the generated demo case and fail for real user inputs.',
    recommendation:
      'Add boundary tests and explicit validation for null, empty, malformed, and large inputs.',
  },
  'unused-parameter': {
    weight: 0.46,
    title: 'Unused Parameters',
    confidenceReason: 'A declared parameter has no identifier reads inside the function body.',
    impact:
      'Unused inputs suggest the function contract and implementation have drifted, or generated code accepted data it never uses.',
    recommendation:
      'Remove unused parameters, prefix intentionally unused callback parameters with _, or implement the missing behavior.',
  },
  'constant-output': {
    weight: 0.5,
    title: 'Constant Function Output',
    confidenceReason: 'Every observed return path returns a literal, empty array, or empty object.',
    impact:
      'Callers may believe the function depends on inputs while it actually returns the same value for all cases.',
    recommendation:
      'Confirm this is intentional; otherwise wire the function to real inputs or data sources and add edge-case tests.',
  },
};

// ─── Rule catalogue ──────────────────────────────────────────────────────────

const RULE_LIST: RuleDefinition[] = [
  // hardcoded data
  { id: 'hardcoded-data/array-return', type: 'hardcoded-data', weight: 0.72 },
  { id: 'hardcoded-data/object-return', type: 'hardcoded-data', weight: 0.6 },
  { id: 'hardcoded-data/literal-only-function', type: 'hardcoded-data', weight: 0.66 },
  { id: 'hardcoded-data/array-variable', type: 'hardcoded-data', weight: 0.5 },

  // placeholder / hallucination
  { id: 'hallucination-pattern/fake-email', type: 'hallucination-pattern', weight: 0.6 },
  { id: 'hallucination-pattern/sequential-value', type: 'hallucination-pattern', weight: 0.55 },
  { id: 'hallucination-pattern/placeholder-string', type: 'hallucination-pattern', weight: 0.4 },
  { id: 'hallucination-pattern/placeholder-url', type: 'hallucination-pattern', weight: 0.45 },
  { id: 'hallucination-pattern/sequential-array', type: 'hallucination-pattern', weight: 0.5 },
  { id: 'hallucination-pattern/fake-record-array', type: 'hallucination-pattern', weight: 0.75 },
  { id: 'hallucination-pattern/placeholder-variable', type: 'hallucination-pattern', weight: 0.35 },
  {
    id: 'hallucination-pattern/unresolved-import',
    type: 'hallucination-pattern',
    weight: 0.95,
    impact:
      'An import that does not resolve to any scanned file means this module cannot run as written — a classic generated-code failure.',
    recommendation:
      'Create the missing module, fix the path, or add the directory to the scan so the dependency can be verified.',
    confidenceReason:
      'The import specifier was resolved against the real file tree and no matching file was found.',
  },

  // dead logic
  { id: 'dead-logic/constant-if', type: 'dead-logic', weight: 0.8 },
  { id: 'dead-logic/constant-ternary', type: 'dead-logic', weight: 0.65 },
  {
    id: 'dead-logic/infinite-loop',
    type: 'dead-logic',
    weight: 0.9,
    impact: 'A loop with no exit path can hang the process or the request that reaches it.',
    recommendation: 'Add a break/return condition or bound the loop explicitly.',
  },
  { id: 'dead-logic/unreachable-code', type: 'dead-logic', weight: 0.7 },
  { id: 'dead-logic/short-circuit', type: 'dead-logic', weight: 0.5 },
  {
    id: 'dead-logic/missing-default',
    type: 'dead-logic',
    weight: 0.2,
    impact:
      'Unhandled switch values fall through silently, which hides new enum members and unexpected input.',
    recommendation:
      'Add a default branch, or rely on exhaustive union checks if the language already guarantees them.',
    confidenceReason:
      'Structural observation only: exhaustive switches over union types are legitimately written without a default.',
  },
  { id: 'dead-logic/duplicate-case', type: 'dead-logic', weight: 0.85 },
  {
    id: 'dead-logic/log-only-catch',
    type: 'dead-logic',
    weight: 0.55,
    impact:
      'Logging without rethrowing or recovering turns a failure into a silent no-op for the caller.',
    recommendation: 'Recover, rethrow, or surface the error to the caller after logging it.',
  },
  { id: 'dead-logic/do-while-false', type: 'dead-logic', weight: 0.35 },
  { id: 'constant-condition/literal-if', type: 'constant-condition', weight: 0.64 },

  // side effects
  { id: 'side-effect/global-mutation', type: 'side-effect', weight: 0.85 },
  {
    id: 'side-effect/env-mutation',
    type: 'side-effect',
    weight: 0.8,
    impact:
      'Mutating process.env at runtime changes behavior for every later module and is invisible to configuration reviews.',
    recommendation: 'Read configuration once at startup and pass it explicitly.',
  },
  { id: 'side-effect/dom-mutation', type: 'side-effect', weight: 0.6 },
  {
    id: 'side-effect/eval',
    type: 'side-effect',
    weight: 1,
    impact:
      'eval() executes arbitrary code and turns any tainted string into remote code execution.',
    recommendation: 'Replace eval with explicit parsing, a lookup table, or a real function call.',
    confidenceReason: 'A direct call to eval() is unambiguous in the AST.',
  },
  {
    id: 'side-effect/dynamic-function',
    type: 'side-effect',
    weight: 0.95,
    impact: 'new Function() compiles strings at runtime with the same risk profile as eval().',
    recommendation:
      'Use a normal function or a validated interpreter instead of runtime compilation.',
  },
  { id: 'side-effect/timer-string', type: 'side-effect', weight: 0.9 },
  {
    id: 'side-effect/console-call',
    type: 'side-effect',
    weight: 0.15,
    impact:
      'Console output in application code bypasses log levels and structured logging, and can leak data into shared output streams.',
    recommendation:
      'Route diagnostics through the project logger, or delete the statement if it was debugging scaffolding.',
    confidenceReason:
      'The call is directly observed; whether it is a defect depends on whether this file is meant to write to the terminal.',
  },
  {
    id: 'side-effect/debugger',
    type: 'side-effect',
    weight: 0.9,
    impact: 'A debugger statement halts execution whenever developer tools are attached.',
    recommendation: 'Remove the debugger statement before shipping.',
  },
  {
    id: 'side-effect/todo-comment',
    type: 'side-effect',
    weight: 0.1,
    impact:
      'An open TODO/FIXME marks work the author knew was unfinished — useful context, not a defect on its own.',
    recommendation:
      'Track the marker in your issue tracker, or resolve it if it guards incomplete generated logic.',
    confidenceReason: 'The marker text is present; its importance depends entirely on the project.',
  },
  {
    id: 'side-effect/unawaited-async',
    type: 'side-effect',
    weight: 0.55,
    impact:
      'An unawaited promise loses ordering and error handling: rejections surface as unhandled and results arrive after the caller has moved on.',
    recommendation: 'Await the call, return it, or attach an explicit .catch() handler.',
    confidenceReason:
      'The callee is known to be async in this file (declared async, or awaited elsewhere) and this call site does not consume the promise.',
  },
  { id: 'side-effect/inner-html', type: 'side-effect', weight: 0.7 },
  { id: 'side-effect/dangerous-html', type: 'side-effect', weight: 0.8 },

  // complexity & robustness
  { id: 'high-complexity/branching', type: 'high-complexity', weight: 0.75 },
  { id: 'high-complexity/long-function', type: 'high-complexity', weight: 0.5 },
  { id: 'high-complexity/parameter-count', type: 'high-complexity', weight: 0.3 },
  { id: 'unguarded-input/unchecked-parameter', type: 'unguarded-input', weight: 0.6 },
  { id: 'missing-error-handling/json-parse', type: 'missing-error-handling', weight: 0.8 },
  { id: 'missing-error-handling/io-call', type: 'missing-error-handling', weight: 0.7 },
  { id: 'missing-error-handling/promise-chain', type: 'missing-error-handling', weight: 0.5 },
  {
    id: 'missing-error-handling/empty-catch',
    type: 'missing-error-handling',
    weight: 0.95,
    impact:
      'An empty catch converts every failure in the block into silence, which is the hardest class of production bug to diagnose.',
    recommendation: 'Handle, log with context, or rethrow the error instead of swallowing it.',
  },

  // security & config
  { id: 'secret-risk/credential-literal', type: 'secret-risk', weight: 1 },
  { id: 'secret-risk/named-secret', type: 'secret-risk', weight: 0.95 },
  { id: 'secret-risk/query-template', type: 'secret-risk', weight: 0.85 },
  { id: 'config-risk/cors-wildcard', type: 'config-risk', weight: 0.6 },
  { id: 'config-risk/localhost-url', type: 'config-risk', weight: 0.35 },

  // tests
  { id: 'empty-test/pending', type: 'empty-test', weight: 0.8 },
  { id: 'empty-test/empty-body', type: 'empty-test', weight: 0.95 },
  { id: 'no-assertion/missing-assertion', type: 'no-assertion', weight: 0.85 },
  { id: 'weak-assertion/empty-suite', type: 'weak-assertion', weight: 0.4 },
  { id: 'weak-assertion/no-matcher', type: 'weak-assertion', weight: 0.7 },
  { id: 'weak-assertion/literal-expect', type: 'weak-assertion', weight: 0.6 },
  { id: 'weak-assertion/typeof-only', type: 'weak-assertion', weight: 0.35 },
  { id: 'weak-assertion/duplicate-assertion', type: 'weak-assertion', weight: 0.3 },
  { id: 'fake-test/assert-true', type: 'fake-test', weight: 0.95 },
  { id: 'fake-test/literal-comparison', type: 'fake-test', weight: 0.9 },
  { id: 'fake-test/expect-true', type: 'fake-test', weight: 0.95 },
  { id: 'fake-test/same-literal', type: 'fake-test', weight: 0.9 },

  // project level
  { id: 'missing-test-coverage/no-test-file', type: 'missing-test-coverage', weight: 0.8 },
  {
    id: 'dependency-risk/circular',
    type: 'dependency-risk',
    weight: 0.85,
    impact:
      'Circular imports create load-order bugs and make modules impossible to test or extract independently.',
    recommendation: 'Break the cycle by moving shared code into a lower-level module.',
  },
  { id: 'dependency-risk/fan-in', type: 'dependency-risk', weight: 0.45 },
  { id: 'duplicate-logic/repeated-block', type: 'duplicate-logic', weight: 0.54 },

  // execution awareness
  { id: 'unused-parameter/unused', type: 'unused-parameter', weight: 0.46 },
  { id: 'constant-output/constant-return', type: 'constant-output', weight: 0.5 },
];

const RULES = new Map<string, ResolvedRule>(
  RULE_LIST.map((rule) => {
    const profile = TYPE_PROFILES[rule.type];
    return [
      rule.id,
      {
        id: rule.id,
        type: rule.type,
        weight: rule.weight,
        impact: rule.impact ?? profile.impact,
        recommendation: rule.recommendation ?? profile.recommendation,
        confidenceReason: rule.confidenceReason ?? profile.confidenceReason,
      },
    ];
  })
);

/** Look up rule metadata, falling back to category defaults. */
export function resolveRule(type: IssueType, ruleId?: string): ResolvedRule {
  const known = ruleId ? RULES.get(ruleId) : undefined;
  if (known) return known;

  const profile = TYPE_PROFILES[type];
  return {
    id: ruleId ?? type,
    type,
    weight: profile.weight,
    impact: profile.impact,
    recommendation: profile.recommendation,
    confidenceReason: profile.confidenceReason,
  };
}

export function groupTitle(type: IssueType): string {
  return TYPE_PROFILES[type].title;
}

export function listRules(): ResolvedRule[] {
  return Array.from(RULES.values());
}

// ─── Priority model ──────────────────────────────────────────────────────────

/**
 * Severity owns a rank band. Within a band, rank is driven by how sure the
 * analyzer is about this specific finding and how much the rule matters.
 * A low-severity finding therefore tops out below every high-severity one,
 * which is what keeps "fix first" lists honest.
 */
const SEVERITY_BAND: Record<Severity, [number, number]> = {
  high: [62, 100],
  medium: [34, 61],
  low: [5, 33],
};

function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function computeRank(severity: Severity, confidence: number, weight: number): number {
  const [low, high] = SEVERITY_BAND[severity] ?? SEVERITY_BAND.low;
  const quality = 0.55 * clamp01(confidence) + 0.45 * clamp01(weight);
  return Math.round(low + (high - low) * quality);
}

/** Upper bound for a severity band — groups may not rank past their severity. */
export function severityCeiling(severity: Severity): number {
  return (SEVERITY_BAND[severity] ?? SEVERITY_BAND.low)[1];
}
