ESCALATE

## Summary
- What the owner asked for works: the deployment dialog asks for source files or build files, remembers the answer per application, and names it in the confirmation, preview and history. Source-files mode stages what it did before.
- Round 2 gate is PASS (70 of 70; I reran `npm test` on `b8ebcca` with the same result) and the code review is PASS with no findings. No dependency, no SAP write path, no confirmation and no secret handling changed.
- One criterion is not met: a standard TypeScript project cannot be deployed "with one configuration setting and no other project change" (SC-001, User Story 1). `ui5-tooling-transpile` keeps the `.ts` sources in the build output by default, and this build stops on any `.ts` file with no way to allow it.
- No TypeScript project was built in any test, and the README, user guide and changelog say build files are "for TypeScript projects".
- The owner has to choose how `.ts` files in the build output are handled (the open question on FR-006). Everything else is ready to merge.

## Why
The spec's first user story and SC-001 are about TypeScript projects, and the evidence for them is a JavaScript fixture. I checked the published `ui5-tooling-transpile` 3.14.1: its `omitTSFromBuildResult` option is off unless the project sets it (`lib/task.js:196`), so a default TypeScript project leaves its `.ts` files in the output and this build refuses it with "Build output contains TypeScript sources". Intake decided "no opt-out" for FR-006 without that fact, so this is a product decision and not something another review round settles.

## Acceptance criteria
User Story 1
1. Preview of a TypeScript project is made from the build result: not met as written. Met for a JavaScript fixture (test "dist mode stages the UI5 build output, with debug copies, without maps"); no TypeScript project was built, and a default one would stop.
2. No TypeScript source in the upload list: met in the sense that none is ever staged (`.ts` stops the run, `.d.ts` is dropped; tests "dist mode stops on TypeScript sources left in the build output" and "stage(): …").
3. Unchanged second incremental run writes nothing: met, test "dist mode: first deployment, unchanged second run plans zero uploads…".
4. Preload exclusions apply: met, test "dist mode never stages secrets…".

User Story 4 (the owner's request)
1. The dialog asks, with a few words per option: met. Round-1 UI smoke on `e0799e3` saw the question and both options; the pick is at `src/extension.ts:881-901`.
2. Row buttons reuse the choice and the confirmation names it: met by reading, not by a run. The selection with `source` is saved only for deploying commands (`:1012-1021`), the row buttons and **Deploy N files** go through `reuse` (`:853-859`, `:1364`), and the confirmation shows `summary`, which carries the "Source:" line (`:1282`, `:1402-1412`).
3. The configuration sets the source, no question: met by reading (`config?.source ??` at `:883`); the engine part has a test.
4. Switching shows uploads and kept files, nothing uploaded without confirmation: met. Test "switching the source for one target shows the differences and deletes nothing"; the forced preview is `sourceSwitched()` (tested) wired at `:1112-1115` (read only).

User Story 2
1. to 3. Met: all 55 earlier tests pass unmodified, tests "webapp mode is unchanged…" and "an invalid source stops before any build".

User Story 3
1. to 3. Met: test "dist mode: includeDebugSources and includeSourceMaps".

Edge cases and SC-005: met, each stop has a test (listed in build.md). SC-001: not met, see above. FR-013: met, `package.json` is unchanged and only `src/extension.ts` imports `vscode`.

Evidence limits in the final round:
- There is no `ui-smoke.md` in `round-2/`. The only UI run is the round-1 smoke, which predates the round-2 changes to `run()` (pinned source, retry reference) and covered the question and one build-files preview.
- `test/host.cjs` was changed (three applications, one more scripted answer) and has never been run.

## For the human
Decide how TypeScript sources in the build output are handled, then send the job back or merge it:

1. Merge as it is, and document that TypeScript projects must set `omitTSFromBuildResult: true` for `ui5-tooling-transpile` in `ui5.yaml`. SC-001 then needs rewording ("one more project setting").
2. Leave `.ts` files out of the upload without stopping, as `.d.ts` files are today. This changes FR-006 from "stop" to "never staged".
3. Add the explicit opt-out that FR-006 mentions.

Whichever you choose, a TypeScript fixture would prove it. It needs `ui5-tooling-transpile` as a development dependency of the test fixture (not a runtime dependency of the extension); say whether that is acceptable.

Two smaller points to confirm while you are there:
- Build files skip folders named `dist`, `node_modules` and `coverage` at any depth, as well as the `test/` and `localService/` you asked for. A build that bundles npm modules can write a path such as `thirdparty/<package>/dist/x.js`; that file is left out without a message and the app would fail at run time. Source-files mode has the same rule.
- Run `npm run host` once on a desktop before release.

Files: `src/build.ts` (`stage()`, lines 150-195, and `SKIPPED` at line 63), `USER-GUIDE.md` lines 39 and 59, `specs/014-dist-build-mode/spec.md` (FR-006, SC-001), `factory/jobs/014-dist-build-mode/round-2/review-code.md`.
