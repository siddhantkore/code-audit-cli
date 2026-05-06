# Release Checklist

Use this checklist before publishing a new package version.

## Pre-Release

- Update version in `package.json`.
- Ensure `package-lock.json` is consistent.
- Run `npm run build`.
- Run `npm test` if tests are available.
- Review README, `CONTRIBUTING.md`, and `docs/` for user-facing changes.
- Confirm `LICENSE` says ISC.
- Confirm `package.json` includes `README.md`, `LICENSE`, `CONTRIBUTING.md`, and `docs` if docs should ship.

## Package Contents

Check what npm will publish:

```bash
npm pack --dry-run
```

Expected package content should include:

- `dist/`
- `README.md`
- `LICENSE`
- `CONTRIBUTING.md`
- `docs/` when documentation is intended to ship

## Publish

```bash
npm publish
```

## After Publish

- Verify the npm page renders README correctly.
- Verify install command works in a clean temporary directory.
- Tag the release in git.
- Update release notes with notable analyzer, scoring, or report changes.
