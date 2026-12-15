APPROVE

## Summary
- Round 3 implements all four points of `feedback-1.md`: TypeScript files in the build output are left out and counted instead of stopping the run, the reserved names are skipped at the top level of the build output only, and the documents and spec no longer present TypeScript projects as proven.
- Round 3 gate is PASS (70 of 70; I reran `npm test` on `afa507e` with the same result), the UI smoke is PASS on the round-3 VSIX, and the code review is PASS with no findings.
- `feedback-1.md` was decided by the orchestrating session, not by the owner. The change to FR-006 and SC-001 still needs the owner's confirmation when the working branch is reviewed.
- Nothing a human must always see is in the change: no dependency, no SAP write path or guard, no confirmation, no deletion, no secret handling changed, and the documents claim no live SAP result.
- Still unrun: `npm run host`, and any real TypeScript project.

## Why
My round-2 escalation was about one unmet criterion: a default TypeScript project was refused, and the spec asked for a TypeScript sample. The feedback chose to leave `.ts` files out without stopping and reworded SC-001 and FR-006, and the build now matches that wording with tests. The choice only narrows what is uploaded and can be reversed, so the merge into `claude/eager-fermi-n7qh4l` does not have to wait for the owner, who reviews that branch before main.

## Acceptance criteria
Judged against the spec as reworded in round 3 (`specs/014-dist-build-mode/spec.md`), which follows `feedback-1.md`.

User Story 1
1. Preview is made from the build result: met with a JavaScript fixture whose build output differs from its sources (test "dist mode stages the UI5 build output, with debug copies, without maps"). No TypeScript project was built; the documents say so.
2. No TypeScript source in the upload list: met. `stage()` drops `.ts`, `.d.ts`, `.tsx`, `.mts` and `.cts` and returns them in `omitted` (`src/build.ts:159-198`). I read and reran the test "dist mode leaves TypeScript files in the build output out and reports them": a real build, then a simulated deployment in which no TypeScript file is sent.
3. Unchanged second incremental run writes nothing: met, test "dist mode: first deployment, unchanged second run plans zero uploads…".
4. Preload exclusions apply: met, test "dist mode never stages secrets…".

User Story 4 (the owner's request)
1. The dialog asks, with a few words per option: met. The round-3 smoke shows "What should be deployed from travel-app?" with both options and their explanations.
2. Row buttons reuse the choice and the confirmation names it: met by reading, as in round 2 (`src/extension.ts:853-859`, `:1012-1021`, `:1282`, `:1368`); the round-3 smoke shows the first row ending in "· build files".
3. The configuration sets the source, no question: met by reading (`src/extension.ts:883`); the engine part has a test.
4. Switching shows uploads and kept files, nothing without confirmation: met, test "switching the source for one target shows the differences and deletes nothing"; the forced preview is `sourceSwitched()` (tested), wired in `run()` (read only).

User Story 2
1. to 3. Met: all tests from before this job pass unmodified; tests "webapp mode is unchanged…" and "an invalid source stops before any build". `snapshot()` is not touched in round 3.

User Story 3
1. to 3. Met: test "dist mode: includeDebugSources and includeSourceMaps".

Requirements changed by the feedback:
- FR-006 (TypeScript files never staged, count in the preview summary and the log): met. The count line is added to `summary` at `src/extension.ts:1284-1288`; that summary goes to the output log on every run and is the detail of the confirmation. The line itself has no automated test and was not seen in the smoke, whose project has no TypeScript files.
- Feedback point 3 (reserved names at the top level only): met, `n === name && SKIPPED.includes(name)` in `stage()`; tests "stage(): …" and "dist mode never stages secrets…" (`vendor/dist/inner.js` is deployed, `test/` and `localService/` are not).
- SC-001 as reworded: met by the fixture. FR-013: met, `package.json` is unchanged.

For the owner when reviewing the branch, none of it blocking:
- Confirm or reverse the orchestrator's choice for FR-006. With it, a default `ui5-tooling-transpile` project should deploy, but no such project has been built or deployed, in Simulation or live.
- In build files, a folder named `test`, `node_modules`, `dist` or `coverage` below the top level is now uploaded. That is what lets bundled dependencies through; it also uploads a nested `test/` folder if the build writes one. The user guide says so.
- `test/host.cjs` was changed in round 1 and has never been run. Run `npm run host` once on a desktop before release.
- `preloadExclude` with a folder pattern does not cover files in subfolders, and the run then stops with "Preload exclusion not applied". It affects source files too and is outside this job; it deserves its own job.
- Minor, from the reviews: `SECRET` also drops names such as `model.env.js`; a `-dbg.js.map` is staged with debug sources off and maps on; the row tooltip shows the saved choice, not the configuration; a forced preview after Full continues as incremental.
