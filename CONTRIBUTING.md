# Contributing to code-audit-cli

Thanks for taking the time to improve `code-audit-cli`. This project is a fully offline CLI audit tool, so contributions should keep the package small, deterministic, and useful for reviewers. [See Documentation](https://siddhantkore.github.io/code-audit-cli/) for clear guidance.

## Project Goals

- Detect risky patterns in JavaScript, TypeScript, JSX, and TSX projects.
- Explain impact clearly enough that users can decide what to fix first.
- Keep findings confidence-aware and avoid noisy rules where possible.
- Do not execute untrusted project code during normal static scans.
- Keep the CLI, JSON, and HTML reports consistent.

## Good First Contributions

- Improve false-positive filtering for an existing analyzer.
- Add tests or fixtures for current rules.
- Improve issue wording, impact text, or recommendations.
- Add documentation examples for CLI options and suppressions.
- Add a small, focused analyzer for a clearly defined issue type.

## Development Setup

```bash
npm install
npm run build
```

During development, you can run the CLI directly:

```bash
npm run dev -- scan ./path-to-project
```

Before opening a pull request, run:

```bash
npm run format
npm run lint
npm test
npm run build
```

We use [Prettier](https://prettier.io/) for code formatting. Run `npm run format` before committing, or set up your editor to format on save.

To inspect coverage locally, run:

```bash
npm run test:coverage
```

The test suite is documented in `tests/README.md`. Each test file includes short method notes so new contributors can understand what behavior the test protects and why it exists.

## Adding or Changing Analyzers

Keep analyzers focused. A rule should detect one clear behavior, produce a concise finding, and leave prioritization, grouping, impact text, and confidence calibration to the reporting intelligence layer.

When adding a rule:

- Add or reuse an `IssueType` in `src/types/index.ts`.
- Put static AST checks under `src/analyzers/static/`.
- Put project-wide checks under `src/analyzers/project/`.
- Register the analyzer in `src/analyzers/index.ts`.
- Add confidence, impact, recommendation, and grouping metadata in `src/engine/issueIntelligence.ts`.
- Update scoring in `src/engine/scorer.ts` only if the new issue type affects trust scoring.
- Add focused Jest tests for detection behavior and likely false-positive cases.
- Update README documentation when the user-facing behavior changes.

## False Positives

False-positive handling is part of the product, not an afterthought. Prefer calibrated severity and confidence over broad warnings.

Use these patterns:

- Downgrade harmless configuration lists such as image formats or allowed extensions.
- Group repeated findings instead of printing every occurrence as a top-level priority.
- Include a clear `impact` and `recommendation` for user-facing findings.
- Support suppressions through inline comments, CLI options, or config files when a finding is intentionally accepted.

## Suppressions

Supported inline suppressions:

```js
// code-audit-ignore-next-line
const formats = ['jpg', 'png', 'webp'];

// code-audit-ignore-next-line: hardcoded-data
const imageFormats = ['jpg', 'png', 'webp'];
```

Supported config files:

- `code-audit.config.json`
- `.code-audit.json`

Example:

```json
{
  "ignoreRules": ["duplicate-logic"],
  "ignoreFiles": ["fixtures/*", "src/generated/*"],
  "ignoreFingerprints": ["abc123def456"]
}
```

## Pull Request Checklist

- The change is scoped to one behavior or closely related set of behaviors.
- `npm run build` passes.
- User-facing output is clear and does not create unnecessary noise.
- README or contributing docs are updated when behavior changes.
- Existing suppressions and report formats still work.
