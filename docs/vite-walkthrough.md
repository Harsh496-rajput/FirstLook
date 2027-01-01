# Walk through Vite before a first change

Suppose you want to understand how Vite exposes its configuration before editing the Node entry point. Use the bundled snapshot of the public [vitejs/vite](https://github.com/vitejs/vite) repository to find the file, check an actual reference, and see what changed recently.

From a FirstLook checkout with Node.js 18 or newer, run:

```sh
npm test
npm run dev
```

Open [localhost:8080](http://localhost:8080) and leave the Vite example selected. On a narrow screen, use the **Explore** menu to switch views. The bundled snapshot supplies the timeline. Tour and Impact request the current public GitHub tree and source files when opened, so those views need an internet connection.

1. **Codebase Tour.** Under **Find a feature**, enter `packages/vite/src/node/index.ts` and select **Find in codebase**. The path result takes you to the Node entry file on GitHub. The banner gives the number of indexed and inspected files and the source request budget. If it reports **Root-only fallback** or a partial tree, a missing path may be outside the sample. Check any API error shown and use **Retry scan** if offered.
2. **Change Impact.** Enter `packages/vite/src/node/index.ts` under **Select a file or folder**, then select **Analyze impact**. Look for `packages/vite/src/node/config.ts` under **Outgoing references**. Open the linked line in `index.ts` to see the relative reference to `./config` that FirstLook resolved to that path. In **Nearby files**, open a same-directory candidate such as `packages/vite/src/node/assetSource.ts`. Its location is a reason to inspect it. To establish a dependency, check the source. Incoming references cover inspected peers, so an empty list can still leave callers to find.
3. **Project Memory.** Under **Engineering timeline**, select **Fix** and choose **Filter**. Open a commit title to see its actual diff. Check **History coverage** and the loaded commit and release counts below the timeline. The filter works on the loaded sample, and its categories come from commit titles rather than analysis of their diffs.

Before editing, read the referenced file and check the repository's own tests for the behavior you plan to change. The sample and candidates help you decide where to look.
