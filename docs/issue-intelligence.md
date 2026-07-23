# Issue Intelligence

The issue intelligence layer turns raw analyzer findings into review-ready output.

It handles:

- Rule resolution (`ruleId` → impact, recommendation, weight)
- Context calibration by file role
- Severity adjustment and confidence calibration
- Rank assignment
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

## Rule Identity

Every finding carries a stable `ruleId` such as `side-effect/console-call` or `secret-risk/credential-literal`, in addition to its broader issue `type`. The rule id is what makes precise suppression, per-rule priority, and honest reporting possible: a `TODO` comment and a `window.x = …` assignment are both `side-effect` findings, but they are not the same problem.

Rule ids appear in CLI output, JSON, HTML, and SARIF (`properties.ruleId`), and work anywhere an issue type works. `listRules()` is exported from the package for tooling.

## Ranking

Each issue receives a `rank` from `0` to `100`:

```text
rank = severity band floor + band width × (0.55 × confidence + 0.45 × rule weight)
```

Severity owns the band — `high` = 62–100, `medium` = 34–61, `low` = 5–33 — so **a low-severity finding can never outrank a high-severity one**, no matter how confident the analyzer is or how often the pattern repeats. Group rank adds a volume bonus for repeated findings but is clamped to the group's severity ceiling.

This is deliberate. When rank was fixed per issue category, a file full of `console.log` calls could fill the "Critical Fix First" list ahead of missing tests and leaked credentials.

## Context Calibration

Analyzers are mechanical: they report what the AST contains. This layer decides whether that pattern is a problem *in this file*, using the file's role (`test`, `fixture`, `cli`, `script`, `config`, `ui`, `app`) plus flags for generated code, declaration files, and logging modules.

Examples:

- `console.*` in a CLI entrypoint, script, logger, or reporter is the feature, not a defect — dropped.
- Literal sample data inside `fixtures/`, `mocks/`, or test files is the point of the file — dropped.
- Complexity, duplication, and unused parameters inside generated or vendored code — dropped.
- Everything except secrets inside `.d.ts` declaration files — dropped.
- Missing test coverage on config, script, and CLI entrypoints — downgraded to low.
- Small config-like arrays such as image formats — downgraded from hardcoded data risk.
- Repeated JSX chart scaffolding — treated as lower-risk duplicate UI structure.
- Shared request wrappers — lower confidence for some missing error handling findings.

Dropped findings are **not** deleted: they appear in `suppressedIssues` with `suppressedBy: "context"` and a `calibrationReason`, and the CLI prints how many were calibrated away. Run with `--strict` to report everything without calibration.

## Fingerprints

Each finding has a `fingerprint` derived from its rule id, relative path, and the offending code — not its line number. Suppressions and code-scanning alerts therefore survive edits elsewhere in the file. SARIF exports the same value as `partialFingerprints.codeAuditFingerprint`.

## Grouping

Groups collapse repeated findings of the same rule within the same directory into actionable summaries:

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
