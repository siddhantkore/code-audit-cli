# Analyzers

Analyzers produce raw issues from ASTs or project structure. They are deliberately mechanical and context-free: they report what the code contains, attach a `ruleId` and a per-finding confidence, and leave the question of "is this a problem *here*?" to [issue intelligence](issue-intelligence.md).

## Static Analyzers

| File | Issue Types | Example rule ids |
|------|-------------|------------------|
| `hardcoded.ts` | `hardcoded-data` | `hardcoded-data/array-return`, `hardcoded-data/literal-only-function` |
| `hallucination.ts` | `hallucination-pattern` | `hallucination-pattern/fake-email`, `hallucination-pattern/fake-record-array` |
| `deadLogic.ts` | `dead-logic`, `constant-condition` | `dead-logic/constant-if`, `dead-logic/duplicate-case` |
| `sideEffects.ts` | `side-effect` | `side-effect/global-mutation`, `side-effect/console-call`, `side-effect/unawaited-async` |
| `complexity.ts` | `high-complexity`, `unguarded-input` | `high-complexity/branching`, `high-complexity/long-function` |
| `robustness.ts` | `missing-error-handling` | `missing-error-handling/empty-catch`, `missing-error-handling/io-call` |
| `security.ts` | `secret-risk`, `config-risk` | `secret-risk/credential-literal`, `config-risk/cors-wildcard` |
| `executionAwareness.ts` | `unused-parameter`, `constant-output` | `unused-parameter/unused` |

The full catalogue with impact text and rule weights is available programmatically:

```ts
import { listRules } from 'code-audit-cli';
```

## Precision Notes

Several rules deliberately require more evidence than the pattern alone, because the naive version produced false positives on ordinary code:

- **`hardcoded-data/literal-only-function`** only fires when the function never reads its parameters and does not return bare booleans. Predicates (`isEnabled(flag)`) and lookup helpers return literals as real logic, not as mock data.
- **`side-effect/unawaited-async`** only fires for `fetch`, functions declared `async` in the same file, or names that are awaited elsewhere in that file. Guessing from names such as `save`, `send`, or `query` flagged synchronous helpers.
- **`unused-parameter/unused`** counts reads from nested functions, so parameters captured by a closure are used.
- **`high-complexity/long-function`** measures the lines a function owns, excluding nested handlers, so a container function is not charged for its callbacks.

## Test Analyzer

| File | Issue Types |
|------|-------------|
| `fakeTest.ts` | `fake-test`, `weak-assertion`, `no-assertion`, `empty-test` |

## Project Analyzer

| Check | Issue Type |
|-------|------------|
| Missing nearby/importing tests | `missing-test-coverage` |
| High import fan-in | `dependency-risk` |
| Circular dependencies | `dependency-risk` |
| Repeated source blocks | `duplicate-logic` |

## Adding a New Analyzer

1. Define or reuse an issue type in `src/types/index.ts`.
2. Add a focused analyzer under `src/analyzers/static/`, `src/analyzers/test/`, or `src/analyzers/project/`.
3. Register file-level analyzers in `src/analyzers/index.ts`.
4. Register the rule id, weight, and impact/recommendation text in `src/engine/rules.ts`.
5. Add any file-role calibration in `src/engine/issueIntelligence.ts`.
6. Update scoring in `src/engine/scorer.ts` if the issue should affect trust score.
7. Update docs when user-visible behavior changes.

## Rule Quality Checklist

- The rule has a clear issue type and a stable `ruleId`.
- The rule fires on evidence, not on a name that merely looks suspicious.
- The description points to the observed behavior.
- The rule avoids broad string matching when AST structure is available.
- The confidence can be explained.
- Known harmless patterns are downgraded or suppressible.
- Repeated findings group cleanly in reports.
