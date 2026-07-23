# code-audit-cli Documentation

`code-audit-cli` is a fully offline CLI tool that scans JavaScript, TypeScript, JSX, and TSX projects for AI-generated-code risk patterns. It does not modify source files. It produces a trust score, grouped issue priorities, hotspots, and CLI/JSON/HTML/SARIF/Markdown/fix-prompt reports.

This documentation is organized as a Docsify site. You can read the Markdown files directly in the `docs/` directory or serve them with any static server.

## Documentation Map

| Area | Start Here |
|------|------------|
| Install and run scans | [Getting Started](getting-started.md) |
| CLI options | [CLI Reference](cli.md) |
| Ignore rules and config files | [Configuration](configuration.md) |
| Inline suppressions | [Suppressions](suppressions.md) |
| Understanding reports | [Report Model](reports.md) |
| Trust score details | [Scoring](scoring.md) |
| Analyzer behavior | [Analyzers](analyzers.md) |
| Internal architecture | [Architecture](architecture.md) |
| Contributor workflow | [Development](development.md) |
| Test strategy | [Testing](testing.md) |

## Core Principles

- Offline by default: no AI calls and no dependency on external services during scans.
- Static first: parse source code and project structure without executing untrusted project code.
- Reviewer-focused: group repeated issues and prioritize by impact instead of printing only a flat warning list.
- Confidence-aware: every finding carries confidence and can be suppressed when intentionally accepted.
- Small package surface: keep the CLI practical for students, reviewers, QA engineers, and vibe coders.

## Current Scope

Supported inputs:

- Directories
- Single files
- JavaScript: `.js`, `.mjs`, `.cjs`
- TypeScript: `.ts`
- React JSX/TSX: `.jsx`, `.tsx`

Supported outputs:

- CLI report
- JSON report
- HTML report
- SARIF report
- Markdown report
- Fix prompt report

Not in scope:

- Automatic fixes
- Rewriting source code
- Replacing ESLint, TypeScript, or test coverage tools
- Full runtime tracing of untrusted projects
