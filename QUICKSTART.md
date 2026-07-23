# code-audit-cli Quickstart

`code-audit-cli` scans JavaScript and TypeScript projects for AI-generated-code risk patterns and produces a trust score plus review-ready reports.

## Install

Run without installing:

```bash
npx code-audit-cli scan ./src
```

Or install globally:

```bash
npm install -g code-audit-cli
code-audit-cli scan ./src
```

## Common Commands

```bash
# Concise terminal summary with top findings
code-audit-cli scan ./src

# Limit terminal issue details to 5 total findings
code-audit-cli scan ./src --top 5

# Full terminal details
code-audit-cli scan ./src --verbose

# JSON report
code-audit-cli scan ./src --json

# HTML dashboard
code-audit-cli scan ./src --html

# Markdown report
code-audit-cli scan ./src --markdown

# AI-ready fix prompt as Markdown
code-audit-cli scan ./src --fix-prompt

# All report files, concise console summary
code-audit-cli scan ./src --all

# Custom report directory
code-audit-cli scan ./src --all --output-dir ./reports
```

Reports are written to `./audit-reports/` by default.

## Output Formats

| Format | Command | Purpose |
|--------|---------|---------|
| CLI | default or `--output cli` | Concise terminal summary and top findings |
| JSON | `--json` or `--output json` | Automation and dashboards |
| HTML | `--html` or `--output html` | Browser review dashboard |
| SARIF | `--output sarif` | Code scanning and CI integrations |
| Markdown | `--markdown` or `--output markdown` | Reviewable text report |
| Fix prompt | `--fix-prompt` or `--output fix-prompt` | AI-ready grouped remediation prompt |
| All | `--all` or `--output all` | All file reports with summary console output |

Formats combine (`--json --html`, or `--output json,html,markdown`), and an unknown format name is reported as an error instead of being ignored.

You can combine formats:

```bash
code-audit-cli scan ./src --output json,html,markdown
```

## CI Gates

By default, exit codes follow risk level:

| Exit Code | Meaning |
|-----------|---------|
| `0` | Low risk |
| `1` | Medium risk |
| `2` | High risk |

Use explicit gates when CI needs project-specific thresholds:

```bash
code-audit-cli scan ./src --fail-on high
code-audit-cli scan ./src --max-issues 20
code-audit-cli scan ./src --min-score 75
```

When any CI gate is supplied, the gate controls pass/fail instead of the default risk-only behavior.

## Suppressions

Ignore rule types for one run:

```bash
code-audit-cli scan . --ignore-rules hardcoded-data,duplicate-logic
```

Inline suppression:

```ts
// code-audit-ignore-next-line: hardcoded-data
const formats = ['jpg', 'png', 'webp'];
```

Config file suppression in `code-audit.config.json` or `.code-audit.json`:

```json
{
  "ignoreRules": ["duplicate-logic"],
  "ignoreFiles": ["fixtures/*", "src/generated/*"],
  "ignoreFingerprints": ["abc123def456"]
}
```

## What It Detects

Static analysis:

- `hardcoded-data`
- `hallucination-pattern`
- `dead-logic`
- `constant-condition`
- `side-effect`
- `high-complexity`
- `missing-error-handling`
- `unguarded-input`
- `secret-risk`
- `dependency-risk`
- `duplicate-logic`
- `unused-parameter`
- `constant-output`

Test analysis:

- `fake-test`
- `weak-assertion`
- `no-assertion`
- `empty-test`
- `missing-test-coverage`

## Trust Score

The score ranges from `0` to `100`.

| Sub-score | Weight | Meaning |
|-----------|--------|---------|
| Data Integrity | 30% | How real or dynamic the data appears |
| Test Reliability | 30% | How trustworthy the tests are |
| Logic Robustness | 25% | How robust branches and control flow are |
| Side-Effect Safety | 15% | How free of hidden mutation and risky effects the code is |

Risk levels:

- Low: `>= 75`
- Medium: `45-74`
- High: `< 45`

## Development Checks

```bash
npm run lint
npm test
npm run build
```

More detailed documentation is in [docs/](docs/README.md).
OR

[documentation](https://siddhantkore.github.io/code-audit-cli/).
