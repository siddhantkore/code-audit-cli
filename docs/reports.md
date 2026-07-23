# Report Model

`code-audit-cli` reports are designed to help a reviewer decide what to inspect first. The tool detects issues, calibrates confidence, groups repeated findings, and explains score impact.

## CLI Report Modes

The default CLI output is concise: score, sub-scores, summary counts, issue type counts, and the top ranked issue details.

Use `--top <count>` to control the number of issue details shown in the terminal.

Use `--verbose` to show the full terminal report with grouped priorities, stability risks, hotspots, score breakdown, and recommendations.

Use `--all` to generate report files while keeping the terminal summary-only.

## Full CLI Report Sections

| Section | Purpose |
|---------|---------|
| Trust Score | Overall score and risk classification |
| Sub-Scores | Category-level reliability scores |
| Issues Summary | Counts by severity, suppressed count, and metrics |
| Critical Fix First | Highest-priority grouped findings |
| Stability Risks | Important but less urgent grouped findings |
| Hotspots | Files with concentrated risk |
| Score Breakdown | Why the score changed |
| Issue Details | Representative ranked findings |
| Recommendations | Project-level next actions |

## Issue Shape

Each issue can include:

- `type`
- `ruleId`
- `severity`
- `rank`
- `file`
- `line`
- `description`
- `impact`
- `recommendation`
- `confidence`
- `confidenceReason`
- `fingerprint`
- `snippet`

## Grouping

Repeated issues are grouped by rule and directory. This reduces noise while preserving detail in JSON and HTML output.

Examples:

- `Missing Error Handling (4 occurrences)`
- `Hardcoded or Mock Data (8 occurrences)`
- `Untested Source Surface (17 occurrences)`

## Hotspots

Hotspots identify files that combine issue count, severity, and rank. A hotspot is not always the most broken file; it is the file where review attention is likely to pay off quickly.

## HTML Report

The HTML report is self-contained and intended for manual review. It includes scoring, grouping, hotspots, issue details, recommendations, and a fix prompt section. <a href="./sample-audit-report.html">See Example</a>.

## Markdown Report

The Markdown report is a standalone review artifact. It includes:

- score and summary
- sub-scores
- issue type counts
- hotspots
- priority groups
- top issues
- recommendations
- embedded fix prompt

Generate it with:

```bash
code-audit-cli scan . --markdown
```

## Fix Prompt Report

The fix prompt report is a focused Markdown file intended for use with coding assistants. It groups high and medium findings by file, includes snippets, and asks the assistant to preserve behavior while adding or updating tests.

Generate it with:

```bash
code-audit-cli scan . --fix-prompt
```

## SARIF Report

SARIF output is intended for code scanning integrations.

Generate it with:

```bash
code-audit-cli scan . --output sarif
```
