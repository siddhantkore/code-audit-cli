# Troubleshooting

## The Scan Finds No Files

Check that the target contains supported file extensions:

- `.js`
- `.jsx`
- `.ts`
- `.tsx`
- `.mjs`
- `.cjs`

Also check whether the files live inside ignored directories such as `dist`, `build`, `public`, or `node_modules`.

## JSON or HTML Report Was Not Written

Use `--json`, `--html`, or `--all`:

```bash
code-audit-cli scan . --all --output-dir ./audit-reports
```

Make sure the output directory is writable.

## Exit Code Is Non-Zero

`code-audit-cli` exits with:

- `0` for low risk
- `1` for medium risk
- `2` for high risk

This is expected behavior for CI usage.

## Too Many Findings

Start with grouped sections:

- `Critical Fix First`
- `Stability Risks`
- `Hotspots`
- `Score Breakdown`

Use suppressions only after confirming the finding is accepted or irrelevant.

## A Finding Is a False Positive

Options:

- Add a narrow inline suppression.
- Add a config suppression.
- Suppress a stable fingerprint.
- Improve the analyzer or intelligence calibration.

Example:

```js
// code-audit-ignore-next-line: hardcoded-data
const formats = ['jpg', 'png', 'webp'];
```

## Build Fails

Run:

```bash
npm install
npm run build
```

If dependencies are missing, reinstall from `package-lock.json`:

```bash
npm ci
```
