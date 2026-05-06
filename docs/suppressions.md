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

Suppress a finding on the same line:

```js
const formats = ['jpg', 'png']; // code-audit-ignore-line: hardcoded-data
```

Suppress an entire file:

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

Every calibrated issue can include a `fingerprint` in JSON output. Use fingerprints when only one exact finding should be suppressed:

```json
{
  "ignoreFingerprints": ["a1b2c3d4e5f6"]
}
```

## Suppression Guidelines

- Prefer narrow suppressions over broad ones.
- Include the issue type in inline suppressions when practical.
- Do not suppress security-sensitive findings without a clear reason.
- Review suppressions periodically, especially before releases.
