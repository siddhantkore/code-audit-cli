# Testing

`code-audit-cli` uses Jest with `ts-jest` for TypeScript tests. Tests are intentionally focused on stable behavior instead of large snapshots of CLI output.

## Commands

```bash
npm test
npm run test:watch
npm run test:coverage
npm run lint
```

## Test Structure

| Path | Purpose |
|------|---------|
| `tests/engine/` | Scanner, config, scoring, and engine behavior |
| `tests/analyzers/` | Static analyzer behavior from small source snippets |
| `tests/integration/` | Public `audit()` pipeline behavior |
| `tests/helpers/` | Shared test helpers for temporary project trees |
| `tests/README.md` | Contributor-facing test methodology notes |

## Method Documentation

Each test file includes short method comments above the behavior being tested. These comments explain:

- What part of the system the test protects.
- Why the test exists.
- What regression a future contributor should avoid.

Example:

```ts
/**
 * Method: run the public audit API against a temporary project.
 * This verifies scanner, parser, analyzers, issue intelligence, suppression, grouping, and scoring work together.
 */
```

## What To Test

For analyzer changes:

- One positive detection case.
- One common false-positive case when practical.
- Any ranking, suppression, or score behavior affected by the rule.

For engine changes:

- Public behavior through exported functions.
- Edge cases such as missing files, ignored paths, invalid config, and no-test projects.

For report-intelligence changes:

- Grouping and rank behavior.
- Suppression behavior.
- Score explanation behavior.

## Coverage

Coverage is available through:

```bash
npm run test:coverage
```

Coverage is a guide, not the only quality signal. Prefer meaningful behavior tests over line-count chasing.
