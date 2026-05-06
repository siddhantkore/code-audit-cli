# Scoring

The trust score is a weighted average of four sub-scores. Sub-scores start at `100` and lose points based on calibrated issue severity and confidence.

## Sub-Scores

| Sub-Score | Weight | Measures |
|-----------|--------|----------|
| Data Integrity | 30% | Hardcoded data, placeholder data, secrets, risky config |
| Test Reliability | 30% | Fake tests, missing assertions, missing test coverage |
| Logic Robustness | 25% | Complexity, dead logic, missing error handling, duplicate logic |
| Side-Effect Safety | 15% | Global mutation, dynamic execution, state pollution |

## Risk Levels

| Score | Risk |
|-------|------|
| `75-100` | Low |
| `45-74` | Medium |
| `0-44` | High |

## Confidence

Confidence is calibrated by issue type and adjusted by context.

Examples:

- `fake-test`: high confidence because trivial assertions are directly observable.
- `high-complexity`: medium-high confidence because complexity is a structural metric.
- `missing-error-handling`: medium confidence because a caller may handle failures elsewhere.
- `duplicate-logic`: medium confidence because some UI duplication can be intentional.

## Score Breakdown

The CLI report explains deductions:

```text
-36 dataIntegrity  12 hardcoded, placeholder, secret, or config findings reduce confidence in real data flow.
-100 testReliability  No test files were found, so source behavior has no local regression safety net.
-50 logicRobustness  39 complexity, error-handling, dependency, duplicate, or dead-logic findings make behavior harder to trust.
```

This is intended to answer: "Why did I get this score?"
