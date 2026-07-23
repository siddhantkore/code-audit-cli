# Scoring

The trust score is a weighted average of four sub-scores. Each sub-score is derived from **issue density** — penalty points per 1 000 lines of scanned code — so the score reflects how much of the codebase is affected rather than how large the codebase is.

## Sub-Scores

| Sub-Score | Weight | Measures |
|-----------|--------|----------|
| Data Integrity | 30% | Hardcoded data, placeholder data, secrets, risky config |
| Test Reliability | 30% | Fake tests, missing assertions, missing test coverage |
| Logic Robustness | 25% | Complexity, dead logic, missing error handling, duplicate logic |
| Side-Effect Safety | 15% | Global mutation, dynamic execution, state pollution |

## How A Sub-Score Is Computed

1. Every active finding contributes `severity weight × confidence` penalty points
   (`high` = 8, `medium` = 4, `low` = 1.5).
2. Penalty points are divided by the scanned size in thousands of lines to get a density.
3. The sub-score decays smoothly with that density:

```text
subScore = 100 × half / (half + density)
```

`half` is the density at which a category scores 50 (Data Integrity 30, Test Reliability 30, Logic Robustness 45, Side-Effect Safety 22).

Two properties follow from this, and both are intentional:

- **Fixing anything always moves the score.** The earlier model capped each category's penalty, so most real projects bottomed out at the cap: a struggling codebase and a catastrophic one scored the same, and cleanup work produced no visible progress.
- **Bigger projects are not punished for being bigger.** A 50-file project and a 500-file project with the same issue density score the same.

## Test Reliability Is Also Structural

Density alone cannot express "this project has no tests at all", so two caps apply on top:

- No test files anywhere (including outside the scanned path): Test Reliability is capped at `30`.
- Otherwise the cap scales with the share of source files that have no matching test: `100 - 45 × untestedRatio`.

Tests that live outside the scanned path — `tests/` when you scan `src/` — are discovered, used for coverage matching, and reported as a scan note. See [CLI](cli.md).

## Risk Levels

| Score | Risk |
|-------|------|
| `75-100` | Low |
| `45-74` | Medium |
| `0-44` | High |

## Confidence

Confidence belongs to the individual finding, not to its category: the analyzer sets it from how strong that specific match was, and calibration adjusts it using file context.

Examples:

- `side-effect/eval`: very high — a direct `eval()` call is unambiguous.
- `side-effect/todo-comment`: low — the marker is real, but whether it matters is a project decision.
- `missing-error-handling/io-call`: medium — a caller may handle failures elsewhere.
- `dead-logic/missing-default`: reduced in TypeScript, where switches over unions are often exhaustive.

## Score Breakdown

The verbose CLI report and every file report explain the deductions:

```text
-44 dataIntegrity  12 hardcoded, placeholder, secret, or config findings reduce confidence in real data flow.
-70 testReliability  No test files were found, so source behavior has no local regression safety net.
-51 logicRobustness  39 complexity, error-handling, dependency, duplicate, or dead-logic findings make behavior harder to trust.
```

`scoreExplanation.notes` also records the structural caps that were applied. This is intended to answer: "Why did I get this score?"
