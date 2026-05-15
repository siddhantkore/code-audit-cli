# Getting Started

## Requirements

- Node.js `>=18`
- npm `>=8`

## Run Without Installing

```bash
npx code-audit-cli scan ./my-project
```

## Install Globally

```bash
npm install -g code-audit-cli
code-audit-cli scan ./my-project
```

## Local Development Run

From the repository root:

```bash
npm install
npm run build
npm run dev -- scan ./path-to-project
```

## First Useful Scan

```bash
code-audit-cli scan ./my-project --all --output-dir ./audit-reports
```

This produces:

- A concise CLI summary in the terminal
- A JSON report for automation
- An HTML report for review and sharing
- A SARIF report for code scanning
- A Markdown report for text review
- A fix-prompt report for coding assistants

## Exit Codes

| Code | Meaning |
|------|---------|
| `0` | Low risk |
| `1` | Medium risk |
| `2` | High risk |

Exit codes are based on the final trust score unless an explicit CI gate is supplied.

```bash
code-audit-cli scan ./my-project --fail-on high
code-audit-cli scan ./my-project --max-issues 20
code-audit-cli scan ./my-project --min-score 75
```

When any gate is supplied, the gate controls pass/fail behavior.
