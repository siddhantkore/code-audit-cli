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

Scans the project and generates CLI, JSON, and HTML reports all at once.

```bash
code-audit-cli scan ./my-project --all
```

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `-o, --output <formats>` | Output formats: `cli`, `json`, `html`, `all` | `cli` |
| `-d, --output-dir <dir>` | Directory for JSON/HTML reports | `./audit-reports` |
| `--ignore <dirs>` | Extra comma-separated directory names to ignore | none |
| `--ignore-rules <rules>` | Comma-separated issue types to suppress for the run | none |
| `--config <file>` | Explicit config file path | auto-detect |
| `--json` | Shorthand for `--output json` | false |
| `--html` | Shorthand for `--output html` | false |
| `--all` | Shorthand for CLI, JSON, and HTML | false |
| `--no-color` | Disable color output | false |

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

`--json` and `--html` write files to `--output-dir`. `--all` writes both and also prints the full CLI report.

### Custom output directory

Writes JSON and HTML reports to the `./reports` directory instead of the default `./audit-reports/`.

```bash
code-audit-cli scan . --all --output-dir ./reports
```
