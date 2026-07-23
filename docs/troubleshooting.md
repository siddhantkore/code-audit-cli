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

This is expected behavior for CI usage. `--fail-on`, `--max-issues`, and `--min-score` replace the risk-based default with an explicit gate.

## A Finding I Expected Is Missing

Findings that are expected for a file's role are calibrated away: `console.*` in CLI entrypoints, loggers, reporters, and scripts; sample data in `fixtures/`, `mocks/`, and tests; structural findings in generated code and `.d.ts` files. The terminal reports how many were removed, and each one is listed in `suppressedIssues` with `suppressedBy: "context"`.

Re-run with `--strict` to see everything:

```bash
code-audit-cli scan . --strict
```

## Test Reliability Looks Wrong For A `src`-Only Scan

Scanning `./src` in a project whose tests live in `tests/` still finds those tests: they are parsed for their imports and used for coverage matching, and the run prints a note about it. Scan the project root if you also want the test files themselves audited for fake or empty tests.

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
