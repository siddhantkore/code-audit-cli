# Report Model

`code-audit-cli` reports are designed to help a reviewer decide what to inspect first. The tool detects issues, calibrates confidence, groups repeated findings, and explains score impact.

## CLI Report Sections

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

Repeated issues are grouped by issue type and project area. This reduces noise while preserving detail in JSON and HTML output.

Examples:

- `Missing Error Handling (4 occurrences)`
- `Hardcoded or Mock Data (8 occurrences)`
- `Untested Source Surface (17 occurrences)`

## Hotspots

Hotspots identify files that combine issue count, severity, and rank. A hotspot is not always the most broken file; it is the file where review attention is likely to pay off quickly.

## HTML Report

The HTML report is self-contained and intended for manual review. It includes the same scoring, grouping, hotspot, and issue detail concepts as the CLI output. <a href="./sample-audit-report.html">See Example</a>.
