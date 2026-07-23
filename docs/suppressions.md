# Suppressions

Suppressions let teams accept known findings without hiding that suppressions exist. Suppressed findings are removed from active scoring and counted separately.

## Inline Suppressions

Suppress the next finding on the following line:

```js
// code-audit-ignore-next-line
const formats = ['jpg', 'png', 'webp'];
```

Suppress only a specific issue type:

```js
// code-audit-ignore-next-line: hardcoded-data
const formats = ['jpg', 'png', 'webp'];
```

Suppress a single rule rather than the whole category:

```js
// code-audit-ignore-next-line: side-effect/console-call
console.log(summary);
```

Suppress a finding on the same line:

```js
const formats = ['jpg', 'png']; // code-audit-ignore-line: hardcoded-data
```

Suppress an entire file. The marker must appear in the first 20 lines, in a comment — mentioning it further down (in documentation or in code) does not disable the file:

```js
// code-audit-ignore-file
```

## Config Suppressions

Use config suppressions for project-level policy:

```json
{
  "ignoreRules": ["duplicate-logic"],
  "ignoreFiles": ["src/generated/*"]
}
```

## Fingerprint Suppressions

Every calibrated issue includes a `fingerprint` in JSON output. Fingerprints are derived from the rule id, the file path, and the offending code — not the line number — so they keep working when unrelated code above the finding moves. Use one when only a single exact finding should be suppressed:

```json
{
  "ignoreFingerprints": ["a1b2c3d4e5f6"]
}
```

## Automatic Context Suppression

Some findings are removed before they reach the report because they are expected for the file's role — `console.*` in CLI entrypoints, loggers, and reporters; sample data in fixtures and tests; structural findings in generated code. They are listed in `suppressedIssues` with `suppressedBy: "context"` and a `calibrationReason`, and the terminal reports how many were removed. Run `--strict` to disable this.

## Suppression Guidelines

- Prefer narrow suppressions over broad ones.
- Include the issue type in inline suppressions when practical.
- Do not suppress security-sensitive findings without a clear reason.
- Review suppressions periodically, especially before releases.
