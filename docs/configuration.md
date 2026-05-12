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
| `ignoreRules` | `string[]` | Suppress issue types by name |
| `ignoreTypes` | `string[]` | Alias for suppressing issue types |
| `ignoreFiles` | `string[]` | Suppress issues in matching paths |
| `ignoreFingerprints` | `string[]` | Suppress exact findings across runs |

## CLI Suppression

For one-off runs:

```bash
code-audit-cli scan . --ignore-rules hardcoded-data,duplicate-logic
```

CLI suppressions are counted in the report summary under `Suppressed`.

## When To Configure

Use config when:

- A generated folder is intentionally not reviewed.
- A repeated finding is accepted and documented.
- A team wants CI to ignore a class of findings temporarily.
- A known false positive has a stable fingerprint.

Avoid broad suppressions for core risks such as `secret-risk`, `fake-test`, and `missing-error-handling` unless there is a clear team policy.
