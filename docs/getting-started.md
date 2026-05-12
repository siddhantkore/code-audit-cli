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

- A CLI report in the terminal
- A JSON report for automation
- An HTML report for review and sharing

## Exit Codes

| Code | Meaning |
|------|---------|
| `0` | Low risk |
| `1` | Medium risk |
| `2` | High risk |

Exit codes are based on the final trust score. This makes `code-audit-cli` usable in CI, but teams should decide their own fail thresholds before blocking merges.
