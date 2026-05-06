# Issue Intelligence

The issue intelligence layer turns raw analyzer findings into review-ready output.

It handles:

- Confidence calibration
- Severity adjustment
- Rank assignment
- Impact text
- Recommendations
- Fingerprints
- Suppressions
- Issue grouping
- Hotspot detection

## Why It Exists

Raw static-analysis findings can be noisy. A useful audit tool should help answer:

- What should I fix first?
- Why does this matter?
- Is this likely a false positive?
- Which files deserve review attention?
- Why did the score change?

## Ranking

Each issue receives a `rank` from `0` to `100`. Higher-ranked findings are more important for review.

Rank considers:

- Issue type
- Severity
- Confidence
- Project context
- Repetition across files

## False-Positive Calibration

The intelligence layer can downgrade findings when context suggests lower risk.

Examples:

- Small config-like arrays such as image formats can be downgraded from hardcoded data risk.
- Repeated JSX chart scaffolding can be treated as lower-risk duplicate UI structure.
- Shared request wrappers lower confidence for some missing error handling findings.

## Grouping

Groups collapse repeated findings into actionable summaries:

```text
Missing Error Handling (4 occurrences)
Files: frontend/src/services/api.js
Impact: Malformed input, network failures, or database errors can become crashes...
Action: Add try/catch, .catch(), error boundaries...
```

## Hotspots

Hotspots are ranked files with concentrated risk. They combine:

- Issue count
- High severity count
- Issue ranks
- Top issue categories

Use hotspots to decide where a manual review should begin.
