# Contributing to FirstLook

FirstLook aims to be useful to developers before their first PR and maintainers inspecting activity. Contributions of all experience levels are welcome.

1. Fork and clone the repository.
2. Create a focused feature branch.
3. Run `npm test` and `npm run dev`.
4. Verify desktop/mobile behavior, empty repositories, long names, and partial API errors.
5. Open a PR with a concise motivation, evidence of testing, and any limitations. Avoid unrelated edits or changes to protected code.

## Good areas for contributions

- Improve issue/PR filters, responsive table accessibility, and directory navigation.
- Add a paginated opt-in analysis mode with request budget and accurate coverage.
- Support repository graphs, branch selection, comparative reports, and language visualization.
- Add automated browser tests for rate limits, empty repos, and deep directories.

Keep the project dependency-light; never include API tokens or expose private data. Preserve clear labels describing data coverage and uncertainty. Do not manipulate contributor activity or manufacture metrics.

## Analysis modules

- `dist/model.js`: repository input, metrics, and safe display helpers.
- `dist/intelligence.js`: pure codebase analysis, import resolution, path classification, and timeline rules.
- `dist/advanced.js`: bounded source fetching and advanced views.
- `dist/app.js`: GitHub API, dashboard views, and export.

Add a regression fixture to `tests/intelligence.test.js` when changing a detector. Preserve the distinction between observed references and likely related files, and handle partial/truncated data explicitly.
