# Architecture

`code-audit-cli` is organized as a small TypeScript CLI with a static analysis pipeline.

## Data Flow

```text
CLI options
  -> scan directory
  -> read source files
  -> parse AST
  -> collect file facts
  -> run file analyzers
  -> run project analyzers
  -> apply issue intelligence
  -> compute score
  -> render reports
```

## Key Modules

| Module | Responsibility |
|--------|----------------|
| `src/cli/index.ts` | CLI command wiring and exit codes |
| `src/cli/options.ts` | Output-format and numeric option resolution |
| `src/index.ts` | Programmatic `audit()` API and orchestration |
| `src/engine/scanner.ts` | File discovery and ignore directories |
| `src/engine/parser.ts` | Babel parser setup |
| `src/engine/facts.ts` | Imports, exports, and function inventory |
| `src/engine/paths.ts` | Project-relative POSIX paths for reports and suppressions |
| `src/engine/fileContext.ts` | File-role classification (test, fixture, CLI, script, config, UI, app) |
| `src/engine/rules.ts` | Rule catalogue, rule weights, and the severity-banded rank model |
| `src/analyzers/index.ts` | Per-file analyzer registry |
| `src/analyzers/static/` | AST-based source checks |
| `src/analyzers/test/` | Test-specific checks |
| `src/analyzers/project/` | Cross-file/project checks |
| `src/engine/issueIntelligence.ts` | Ranking, grouping, confidence, impact, suppressions |
| `src/engine/scorer.ts` | Trust score and score explanation |
| `src/reporters/` | CLI, JSON, HTML, SARIF, Markdown, and fix-prompt reports |
| `src/types/index.ts` | Shared public types |

## Design Notes

- Analyzer modules should stay factual and focused: they describe the code, not its acceptability.
- File-role context belongs in `fileContext.ts` so analyzers never grow path heuristics of their own.
- The intelligence layer should handle severity calibration, confidence, grouping, impact, and suppressions.
- Reporters should not invent findings; they only render the computed audit result.
- Scoring should remain explainable and tied to issue categories.

## Why This Separation Matters

Keeping analysis, interpretation, scoring, and rendering separate makes it easier to:

- Add new rules without changing report layouts.
- Improve false-positive handling centrally.
- Keep JSON and HTML output consistent with CLI output.
- Test behavior at the right level.
