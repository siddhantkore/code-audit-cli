# CLI Reference

## Command

```bash
code-audit scan [path]
```

If no path is provided, `code-audit` scans the current working directory.

## Common Examples

```bash
code-audit scan .
code-audit scan ./src
code-audit scan ./src/userService.ts
code-audit scan ./my-project --json
code-audit scan ./my-project --html
code-audit scan ./my-project --all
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

```bash
code-audit scan . --ignore "fixtures,mocks,generated"
```

## Report Selection

`--json` and `--html` write files to `--output-dir`. `--all` writes both and also prints the full CLI report.

```bash
code-audit scan . --all --output-dir ./reports
```
