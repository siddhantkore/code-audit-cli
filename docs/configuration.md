# Configuration

`code-audit-cli` can run without configuration. A config file is useful when a project has accepted suppressions or generated files that should not affect review output.

## File Names

The scanner auto-detects these files from the scanned project root:

- `code-audit.config.json`
- `.code-audit.json`

You can also pass an explicit file:

```bash
code-audit-cli scan . --config ./config/code-audit.json
```

## Example

```json
{
  "ignoreRules": ["duplicate-logic"],
  "ignoreTypes": ["missing-test-coverage"],
  "ignoreFiles": ["fixtures/*", "src/generated/*"],
  "ignoreFingerprints": ["abc123def456"]
}
```

## Fields

| Field | Type | Purpose |
|-------|------|---------|
| `ignoreRules` | `string[]` | Suppress issue types (`side-effect`) or rule ids (`side-effect/console-call`) |
| `ignoreTypes` | `string[]` | Alias for `ignoreRules` |
| `ignoreFiles` | `string[]` | Suppress issues in matching paths |
| `ignoreFingerprints` | `string[]` | Suppress exact findings across runs |

## CLI Suppression

For one-off runs:

```bash
code-audit-cli scan . --ignore-rules hardcoded-data,duplicate-logic

# Rule ids work too, when only one rule in a category is unwanted
code-audit-cli scan . --ignore-rules dead-logic/missing-default
```

CLI suppressions are counted in the report summary under `Suppressed`.

## Context Calibration vs Suppression

Before you configure anything, note that findings expected for a file's role are already removed automatically — `console.log` in a CLI entrypoint, mock data in `fixtures/`, complexity in generated code. Those appear in `suppressedIssues` with `suppressedBy: "context"`. Configure suppressions for the findings calibration does not cover; use `--strict` to see what calibration removed.

## When To Configure

Use config when:

- A generated folder is intentionally not reviewed.
- A repeated finding is accepted and documented.
- A team wants CI to ignore a class of findings temporarily.
- A known false positive has a stable fingerprint.

Avoid broad suppressions for core risks such as `secret-risk`, `fake-test`, and `missing-error-handling` unless there is a clear team policy.
