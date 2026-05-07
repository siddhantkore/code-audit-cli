# Test Guide

The test suite is intentionally small and focused. It protects the core audit pipeline without making contributors maintain large snapshots of terminal output.

## Test Layers

- Engine tests cover file scanning, config loading, scoring, and issue intelligence.
- Analyzer tests cover deterministic AST rules with small source snippets.
- Integration tests run `audit()` against temporary projects to verify the pipeline from file discovery to grouped report data.

## Test Style

- Tests create temporary projects under the OS temp directory.
- Tests avoid network access and do not execute scanned project code.
- Assertions target behavior and report structure instead of exact timestamps or full report text.
- Each test file includes a short method note explaining what behavior it protects.

## Commands

```bash
npm test
npm run test:coverage
npm run lint
```

## Adding Tests

When adding an analyzer, include at least one test that proves the issue is detected and one test for a common false-positive case when practical.

When changing report intelligence, prefer tests around rank, grouping, suppressions, and score explanation rather than string snapshots.
