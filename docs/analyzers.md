# Analyzers

Analyzers produce raw issues from ASTs or project structure. They should be deterministic and avoid guessing more than necessary.

## Static Analyzers

| File | Issue Types |
|------|-------------|
| `hardcoded.ts` | `hardcoded-data` |
| `hallucination.ts` | `hallucination-pattern` |
| `deadLogic.ts` | `dead-logic`, `constant-condition` |
| `sideEffects.ts` | `side-effect` |
| `complexity.ts` | `high-complexity`, `unguarded-input` |
| `robustness.ts` | `missing-error-handling` |
| `security.ts` | `secret-risk`, `config-risk`, `side-effect` |
| `executionAwareness.ts` | `unused-parameter`, `constant-output` |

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
4. Add impact, confidence, rank, and grouping metadata in `src/engine/issueIntelligence.ts`.
5. Update scoring in `src/engine/scorer.ts` if the issue should affect trust score.
6. Update docs when user-visible behavior changes.

## Rule Quality Checklist

- The rule has a clear issue type.
- The description points to the observed behavior.
- The rule avoids broad string matching when AST structure is available.
- The confidence can be explained.
- Known harmless patterns are downgraded or suppressible.
- Repeated findings group cleanly in reports.
