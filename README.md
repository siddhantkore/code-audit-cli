<div align="center">
  <h1>
    code-audit-cli &nbsp;
    <img src="./docs/logo.svg" width="32" height="32" style="vertical-align: middle;">
  </h1>

  [![npm version](https://img.shields.io/npm/v/code-audit-cli.svg)](https://www.npmjs.com/package/code-audit-cli)
  [![npm downloads](https://img.shields.io/npm/dm/code-audit-cli.svg)](https://www.npmjs.com/package/code-audit-cli)
  [![license: ISC](https://img.shields.io/badge/license-ISC-blue.svg)](LICENSE)
  [![node](https://img.shields.io/node/v/code-audit-cli.svg)](package.json)
  [![TypeScript](https://img.shields.io/badge/TypeScript-ready-3178c6.svg)](tsconfig.json)
  [![coverage](https://img.shields.io/badge/coverage-70+%25-brightgreen.svg)](https://codecov.io/gh/code-audit-cli/code-audit-cli)
</div>


> Static audit tool for AI-generated code — detects hardcoded data, hallucinations, weak tests, and fragile logic.


---

## Why?

AI coding tools (Copilot, ChatGPT, Claude) frequently produce code that *looks* valid but contains subtle quality issues:

- Functions that always return the same hardcoded array or object
- Placeholder data like `user1`, `user2`, `test@example.com`
- Dead branches: `if (true)`, `if (false)`
- Tests that trivially pass: `expect(true).toBe(true)`, empty test bodies
- Hidden side effects: `window.x = ...`, `eval()` calls
- Branch-heavy code, missing error handling, duplicated logic, and untested source surfaces

`code-audit-cli` scans your project statically (no AI, fully offline) and gives you a **Trust Score** plus a detailed report.

It is built to stay usable on real projects, not just to match patterns:

- **Findings are calibrated by file role.** `console.log` in a CLI entrypoint, sample data in `fixtures/`, and complexity in generated code are not defects — they are reported as calibrated-away, not as work. Use `--strict` to see everything.
- **Priority respects severity.** A repeated low-severity finding can never outrank a leaked credential or a missing test, however often it appears.
- **The score responds to your work.** Sub-scores are based on issue density, so fixing findings always moves the number and large projects are not penalised for their size.

---

## Install

```bash
# Run once (no install needed)
npx code-audit-cli scan ./src

# Or install globally
npm install -g code-audit-cli
code-audit-cli scan ./src
```

---

## Usage

### Basic scan (CLI output)
```bash
code-audit-cli scan ./my-project
```

### Scan with JSON report
```bash
code-audit-cli scan ./my-project --json
```

### Scan with HTML dashboard
```bash
code-audit-cli scan ./my-project --html
```

### All output formats at once
```bash
code-audit-cli scan ./my-project --all
```

### AI-ready fix prompt
```bash
code-audit-cli scan ./my-project --fix-prompt
```

### Custom output directory
```bash
code-audit-cli scan ./src --all --output-dir ./reports
```

### Ignore extra directories
```bash
code-audit-cli scan . --ignore "fixtures,mocks"
```

### Suppress known/accepted findings
```bash
# One-off CLI suppression (issue type or a single rule id)
code-audit-cli scan . --ignore-rules hardcoded-data,side-effect/console-call

# Inline suppression
// code-audit-ignore-next-line: hardcoded-data
const formats = ['jpg', 'png', 'webp'];
```

`code-audit-cli` also reads `code-audit.config.json` or `.code-audit.json`:

```json
{
  "ignoreRules": ["duplicate-logic"],
  "ignoreFiles": ["fixtures/*", "src/generated/*"],
  "ignoreFingerprints": ["abc123def456"]
}
```

### Scan a single file
```bash
code-audit-cli scan ./src/userService.ts
```

---

## Output Formats

| Flag | Description |
|------|-------------|
| *(default)* | Concise CLI summary with top findings |
| `--json` | Machine-readable JSON file |
| `--html` | Self-contained HTML dashboard |
| `--output sarif` | SARIF code scanning report |
| `--markdown` | Standalone Markdown report |
| `--fix-prompt` | AI-ready Markdown fix prompt |
| `--all`  | JSON, HTML, SARIF, Markdown, and fix-prompt reports with summary console output |

Formats combine: `--json --html` or `--output json,html,markdown`.

Reports are written to `./audit-reports/` by default (`--output-dir` to change).

---

## Documentation

Detailed documentation lives in [docs/](docs/README.md). It includes the CLI reference, configuration, suppressions, report model, scoring, analyzer behavior, architecture, development workflow, release checklist, and troubleshooting guide.

The docs are organized as a Docsify site and can also be read directly as Markdown files.

```bash
npx docsify-cli serve docs
```
OR

```bash
npm run docs
``` 

---

## What It Detects

- Hardcoded or placeholder data
- Dead logic and constant conditions
- Weak or fake tests
- Missing test coverage for source surfaces
- High complexity and missing error handling
- Secrets, risky config, duplicate logic, and dependency risks

Supported inputs: JavaScript, TypeScript, JSX, TSX, single files, and directories.

## Trust Score

Scores range from `0` to `100` across Data Integrity, Test Reliability, Logic Robustness, and Side-Effect Safety.

Risk levels: Low >= 75, Medium >= 45, High < 45.

Default exit codes still follow risk level. CI can override with `--fail-on`, `--max-issues`, and `--min-score`.

## More Usage

For practical examples, CI gates, suppression examples, and report details, read [QUICKSTART.md](QUICKSTART.md).

Detailed docs live in [docs/](docs/README.md).

## Limitations

- Cannot guarantee 100% accuracy — each issue has a **confidence score**
- Full runtime/intent analysis is not performed; light execution awareness is static only
- Very large projects (>10k LOC) may be slow
- Cannot detect all forms of AI hallucination

---

## Development Checks

```bash
npm run lint
npm test
npm run build
```

Tests are documented in [docs/testing.md](docs/testing.md) and [tests/README.md](tests/README.md). They cover the scanner, config loader, analyzers, scoring, suppressions, and the public `audit()` pipeline.

---

## Contributing

Contributions are welcome for new analyzers, better false-positive filtering, report improvements, and documentation fixes. Start with [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or pull request.

## License

ISC License (c) 2026 Siddhant Kore. See [LICENSE](LICENSE) for details.
