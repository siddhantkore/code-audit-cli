# CLI Reference

## Command

```bash
code-audit-cli scan [path]
```

If no path is provided, `code-audit-cli` scans the current working directory.

## Common Examples

### Basic scan (current directory)

Scans the current working directory and displays results in the terminal.

```bash
code-audit-cli scan .
```

### Scan specific directory

Scans a specific folder (e.g., `./src`) and displays results in the terminal.

```bash
code-audit-cli scan ./src
```

### Scan single file

Scans a single JavaScript or TypeScript file.

```bash
code-audit-cli scan ./src/userService.ts
```

### Scan with JSON report

Scans the project and saves a machine-readable JSON report to `./audit-reports/`.

```bash
code-audit-cli scan ./my-project --json
```

### Scan with HTML dashboard

Scans the project and saves an interactive HTML dashboard to `./audit-reports/`.

```bash
code-audit-cli scan ./my-project --html
```

### Scan with all output formats

Scans the project and generates JSON, HTML, SARIF, Markdown, and fix-prompt reports. The terminal shows only a concise summary so the full detail stays in report files.

```bash
code-audit-cli scan ./my-project --all
```

### Generate a Markdown report

```bash
code-audit-cli scan ./my-project --markdown
```

### Generate an AI-ready fix prompt

```bash
code-audit-cli scan ./my-project --fix-prompt
```

### Show full terminal detail

The default CLI output is concise. Use `--verbose` for grouped priorities, hotspots, score breakdown, and recommendations in the terminal.

```bash
code-audit-cli scan ./my-project --verbose
```

### Limit terminal issue details

```bash
code-audit-cli scan ./my-project --top 5
```

### CI gates

```bash
code-audit-cli scan ./my-project --fail-on high
code-audit-cli scan ./my-project --max-issues 20
code-audit-cli scan ./my-project --min-score 75
```

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `-o, --output <formats>` | Output formats: `cli`, `json`, `html`, `sarif`, `markdown`, `fix-prompt`, `all` | `cli` |
| `-d, --output-dir <dir>` | Directory for file reports | `./audit-reports` |
| `--ignore <dirs>` | Extra comma-separated directory names to ignore | none |
| `--ignore-rules <rules>` | Comma-separated issue types to suppress for the run | none |
| `--config <file>` | Explicit config file path | auto-detect |
| `--top <count>` | Limit terminal issue details to N total ranked issues | default 7 in concise mode |
| `--verbose` | Show full terminal details | false |
| `--fail-on <risk>` | CI gate for `low`, `medium`, or `high` risk and above | risk-based default |
| `--max-issues <count>` | CI gate for maximum active issues | none |
| `--min-score <score>` | CI gate for minimum trust score | none |
| `--json` | Shorthand for `--output json` | false |
| `--html` | Shorthand for `--output html` | false |
| `--markdown` | Shorthand for `--output markdown` | false |
| `--fix-prompt` | Shorthand for `--output fix-prompt` | false |
| `--all` | Shorthand for all file reports plus summary CLI output | false |
| `--no-color` | Disable color output | false |
| `-v, --version` | Show version number | - |

## Ignored Directories

The scanner ignores common generated or dependency folders by default:

- `node_modules`
- `.git`
- `dist`
- `build`
- `coverage`
- `.next`
- `.nuxt`
- `out`
- `.cache`
- `vendor`
- `public`
- `.turbo`
- `.vercel`

Use `--ignore` to add project-specific folders.

### Ignore extra directories

Adds `fixtures`, `mocks`, and `generated` directories to the ignore list.

```bash
code-audit-cli scan . --ignore "fixtures,mocks,generated"
```

## Report Selection

`--json`, `--html`, `--markdown`, `--fix-prompt`, and `--output sarif` write files to `--output-dir`. `--all` writes every file report and prints a summary-only CLI report.

### Custom output directory

Writes JSON and HTML reports to the `./reports` directory instead of the default `./audit-reports/`.

```bash
code-audit-cli scan . --all --output-dir ./reports
```
