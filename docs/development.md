# Development

## Setup

```bash
npm install
npm run build
```

## Run the CLI From Source

```bash
npm run dev -- scan ./path-to-project
```

## Build

```bash
npm run build
```

The build compiles TypeScript into `dist/`.

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run build` | Compile TypeScript |
| `npm run dev` | Run the CLI through `ts-node` |
| `npm run lint` | Run ESLint over source and tests |
| `npm test` | Run Jest tests once |
| `npm run test:watch` | Run Jest in watch mode |
| `npm run test:coverage` | Run Jest with coverage output |
| `npm run clean` | Remove `dist/` |

## Testing

Tests live in `tests/` and are documented in `tests/README.md` and [Testing](testing.md).

The suite is split into manageable layers:

- Engine tests for scanning, config loading, scoring, and issue intelligence.
- Analyzer tests for deterministic AST rules.
- Integration tests for the public `audit()` API.

Run the main suite:

```bash
npm test
```

Run coverage:

```bash
npm run test:coverage
```

Run lint:

```bash
npm run lint
```

## Local Verification

Useful scan targets:

```bash
npm run dev -- scan . --ignore dist,audit-reports
npm run dev -- scan ./src --json
npm run dev -- scan ./src --all --output-dir ./audit-reports
```

## Documentation

Docs live in `docs/` and are structured for Docsify. Every page is also plain Markdown.

To preview with a local static server:

```bash
npx docsify-cli serve docs
```
OR

```bash
npm run docs
```

You can also open `docs/README.md` directly in an editor.

## Contribution Rules

- Keep changes focused.
- Prefer AST-based logic over text matching.
- Keep raw analyzers separate from report intelligence.
- Update docs for user-facing behavior.
- Run `npm run lint`, `npm test`, and `npm run build` before opening a pull request.
