# FirstLook

**Understand a repository before changing it.**

FirstLook is an independent, read-only, open-source GitHub repository intelligence dashboard. Paste a public repository URL or `owner/repository` and explore a codebase, inspect sampled dependencies, and trace its engineering history. It is designed for both experienced developers and new contributors.

## What FirstLook adds beyond a repository page

| Feature | What it does |
| --- | --- |
| **Codebase Tour** | Indexes the Git tree, samples real files, summarizes README/manifest signals, highlights likely entry points, groups architecture paths, and locates feature keywords in indexed paths and sampled source text. |
| **Change Impact** | Select a file or folder to inspect resolved local references, incoming references from sampled peers, test candidates, nearby files, documentation, and review considerations. |
| **Project Memory** | Classifies sampled commit titles by feature, fix, performance, refactor, documentation, tests, CI, release, and other changes; incorporates published release notes in a searchable timeline. |
| **Repository dashboard** | Commit activity and heatmap, contributors, language breakdown, issue/PR sample metrics, file browser, releases, contribution readiness, and JSON report export. |

Each inspected reference links to the actual GitHub path or line; heuristics and partial data are explicitly labelled.

Follow the [Vite walkthrough](docs/vite-walkthrough.md) to trace a reference and check the evidence before changing a file.

## Run locally

Requires Node.js 18+; no dependencies, API keys, AI APIs, account, database, or build step.

Run these commands from the repository root:

```sh
npm test
npm run dev
```

Open http://localhost:8080. The initial Vite example is a dated, minimized snapshot of public GitHub metadata. Click **Analyze repository** to fetch fresh data.

### Check workspace navigation

1. Open the example at desktop width. Only Overview should have a thick leading border and `aria-current="page"`.
2. Tab to Activity and press Enter. Check that focus stays on Activity, the breadcrumb changes, and only Activity is current.
3. At 700 px or narrower, use Explore to select Structure. Widen the page and check that only Structure is current. Press Space on Overview to return.

### Check the activity calendar

1. Open **Activity** in the example. Tab from **90 days** to **Daily sampled commits**, then to the latest day in the calendar. Expand the details to read the daily UTC counts without hovering. Switch periods to check that the table follows the bars. If Tab skips controls on macOS, try Option+Tab.
2. Press Left or Right to select the previous or next day. Check that the focus ring moves and the UTC date and sampled commit count below the calendar match the selected day's accessible name. Include a day with zero sampled commits.
3. Tab once to leave the calendar. Repeat at a 320 px viewport with reduced motion enabled. Check that the calendar fits and tapping a day updates the same summary.

### Optional browser check

The regular app and `npm test` need no extra packages. For the optional smoke test, use Node 22 and install Playwright and its Chromium browser once in your checkout.

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright@1.62.1
npx playwright install chromium
node tests/browser-smoke.mjs
```

Only setup needs downloads. The test serves local files through Playwright request interception. No running server, GitHub access or credentials are needed. It checks navigation, daily commit counts and issue search against the bundled snapshot. It uses a one-file mock tree for Codebase Tour and a 404 to check that a failed lookup preserves the visible repository.

Expect a success line at 1200 px and 390 px. An uncaught page exception, unexpected non-image request or failed check exits nonzero. External images are blocked.

## JSON report

The export identifies the repository and source, records `snapshot` and `fetchedAt`, and includes repository-level `counts`. The `availability` flags describe the five inputs used for summaries.

| Flag | Summary when available |
| --- | --- |
| `languages` | `languageStats` lists language byte shares. |
| `pulls` | `prSample` counts sampled PRs and reports the median close time when calculable. |
| `issues` | `issueSample` counts sampled open issues, excluding PRs. |
| `commits` | `activity` gives daily counts for the 90 UTC days ending on the fetch date. |
| `tree` | `rootDocumentation` checks names in the root listing. |

A false flag means the corresponding summary is `null`. A successful empty response has a true flag and keeps the normal empty summary, such as zero PRs. The `unavailable` map records endpoint errors, including errors for endpoints outside these summaries.

## Data coverage and limitations

- GitHub public REST API: the browser's unauthenticated requests are rate-limited; failures remain visible. Private repos are unsupported.
- Metadata such as stars/forks is repo-level. Activity/issue/PR metrics are bounded samples: 100 commits, 50 recently updated open issue/PR records, 30 recent PRs, 30 contributors, 10 releases. No claim of a complete audit or engineer performance ranking.
- Tree index: up to 12,000 filtered paths; a truncated response or root-only fallback is shown. Initial source reads are limited to 12 selected files, plus up to 7 relevant peers for a selected impact path, and 30 source requests per repository session. Large, binary, generated and conventionally sensitive files are not scanned.
- Tour architecture groups and test candidates are filename-based hypotheses. Textual relative references are resolved against actual indexed paths; aliases, dynamic references, nonrelative imports, generated code, and runtime behavior may be missed. **Not a compiler, security scanner, or exhaustive impact graph.**
- Project Memory classifies actual commit titles through deterministic rules, and quotes short published release notes; it doesn't invent details from commits or pretend to understand full diffs.
- Source text is held in browser memory during the session, never executed, and not sent to an AI provider. JSON export contains summarized metadata, not inspected source code.
- FirstLook does not write to GitHub. The bundled example data originates from the public [vitejs/vite](https://github.com/vitejs/vite) repository; all marks belong to their respective owners.

## Open-source contributions

- [First Contributions PR #131046](https://github.com/firstcontributions/first-contributions/pull/131046) — Added Harsh Raj's GitHub profile to the contributors list. **Merged**.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [SECURITY.md](SECURITY.md), and [ROADMAP.md](ROADMAP.md). Open an issue with clear reproduction steps for significant changes; focused PRs, real tests, documentation, accessibility and provider improvements are welcome.

## License

[MIT](LICENSE) © 2026 Harsh Raj. FirstLook is independent and not affiliated with GitHub. The third-party repository metadata in the example snapshot is included for demonstration and is not a claim of ownership or relicensing of third-party content.
