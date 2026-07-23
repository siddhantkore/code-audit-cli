# JSON Output

JSON output is intended for automation, dashboards, CI summaries, and historical comparisons.

Generate JSON:

```bash
code-audit-cli scan . --json
```

Generate all formats:

```bash
code-audit-cli scan . --all --output-dir ./audit-reports
```

`--all` writes JSON, HTML, SARIF, Markdown, and fix-prompt reports. The terminal output remains summary-only.

## Top-Level Fields

| Field | Description |
|-------|-------------|
| `schemaVersion` | Report schema version (`2`) |
| `score` | Final trust score |
| `risk` | `low`, `medium`, or `high` |
| `timestamp` | ISO timestamp |
| `project` | Scanned project path |
| `notes` | Scan warnings, such as tests found outside the scanned path |
| `subScores` | Four trust score dimensions |
| `scoreExplanation` | Weights, deductions, and scoring notes |
| `metrics` | LOC, file, dependency, duplicate metrics |
| `summary` | Count summary |
| `hotspots` | Ranked risky files |
| `issueGroups` | Grouped findings |
| `issues` | Active findings |
| `suppressedIssues` | Suppressed findings, with `suppressedBy` (`inline`, `config`, `cli`, `context`) and `calibrationReason` |
| `recommendations` | Project-level recommendations |

## Example Issue

```json
{
  "type": "missing-error-handling",
  "ruleId": "missing-error-handling/io-call",
  "severity": "medium",
  "rank": 46,
  "file": "src/services/api.js",
  "line": 5,
  "description": "I/O or external call 'fetch()' has no obvious try/catch or .catch() handling.",
  "impact": "Malformed input, network failures, or database errors can become crashes, blank UI states, or silent data loss.",
  "recommendation": "Add try/catch, .catch(), error boundaries, or route-level error propagation as appropriate.",
  "confidenceReason": "The call shape is risky, but static analysis cannot always prove the caller handles the rejection.",
  "fingerprint": "abc123def456",
  "confidence": 0.75
}
```

## Automation Guidance

Prefer gating on:

- Final `risk`
- Specific high-priority `issueGroups`
- Presence of `secret-risk`
- Growth in `hotspots`

Avoid gating only on raw issue count because grouping and suppression are more meaningful than total volume.

`ruleId` is the stable identifier to gate on when you care about one specific check; `type` remains the broader category.

CLI gates are available for simple CI policies:

```bash
code-audit-cli scan . --fail-on high
code-audit-cli scan . --max-issues 20
code-audit-cli scan . --min-score 75
```
