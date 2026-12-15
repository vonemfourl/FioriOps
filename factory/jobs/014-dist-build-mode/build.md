STATUS: READY

# Build: Build Output (dist) Deployment Mode

## Summary
- A deployment can upload the output of the project's own `ui5 build` ("build files") instead of the files in `webapp/` ("source files"). Source files stay the default and stage exactly what they did before.
- The dialog asks for the source after the system, saves the answer per application, and names it in the confirmation, the log and the history. `source` in `fdm.config.json` replaces the question.
- Switching the source for a BSP that has a deployment record always shows a preview first; nothing is deleted on SAP.
- Round 2: the source shown to the user is pinned (a configuration changed during the dialogs stops the run), a retry is compared with the interrupted run's source, and build files skip `test/` and `localService/` like source files.
- Proven by 15 new `node:test` cases with a real offline UI5 build (gate: 70 of 70 pass, round 3 commit). Not run against SAP, and not run in an editor: `test/host.cjs` was updated by reading only.
- Round 3 (feedback-1): TypeScript files left in the build output are left out and counted instead of stopping the run; the reserved folder names are skipped at the top level of the build output only; documents and spec reworded. No TypeScript project was built: the handling is tested with `.ts` files that the standard build copies into the output.

## Changes
- `src/config.ts`: three optional keys, `source` (`"webapp"` or `"dist"`), `includeDebugSources` and `includeSourceMaps` (booleans). They are absent from the result unless the file sets them, so the existing `loadConfig` test passes unmodified. Unknown keys are still rejected.
- `src/build.ts`:
  - `prepare(root, source = "webapp")`. The configuration's `source` wins over the argument. The result also carries `source`.
  - New exported `stage(dest, config)`: walks a build output folder with `safe()`, link rejection, the dot-name and secret filter (`.pem`, `.key`, `.p12`, `.pfx`, `.env`, `.env.*`), the map and debug-copy settings and the `exclude` patterns. TypeScript files (`.ts`, `.d.ts`, `.tsx`, `.mts`, `.cts`) are never staged and are returned in `omitted` (round 3; rounds 1 and 2 stopped the run). `test`, `localService`, `node_modules`, `dist` and `coverage` are skipped at the top level only (round 3). It stops on a missing manifest.json, Component.js or Component-preload.js (checked after the filters). `prepare()` returns `omitted` too, and the extension adds "N TypeScript files in the build output left out, never uploaded" to the summary, which goes to the output log and the confirmation.
  - In dist mode the input fingerprint adds the source and `tsconfig.json`, and `verify()` hashes every file under `webapp/` without filters. In webapp mode the fingerprint and `snapshot()` are untouched.
  - Messages starting with "Build output" pass through the generic build error.
- `src/extension.ts`:
  - Reads the configuration before any SAP request. Asks "What should be deployed from <app>?" after the system pick when the configuration does not set `source` and the target is not reused.
  - `Selection.source` and `Entry.source` (absent means source files). Summary line "Source: …", the source at the end of the first row of Changes to Deploy and in the preview notice, history description and tooltip, application row tooltip, progress title.
  - A deployment (not Preview or baseline adoption) for a target with a deployment record whose last planned source differs runs as a Preview. The last planned source is kept in workspace state under `"src" + key`.
  - File rows have no open command in build-files mode. New messages added to `SHOWN`.
- `test/dist-app/`: fixture with a component, a controller, a view and a properties file. `test/dist.test.cjs`: the new tests.
- `test/host.cjs`: three applications instead of two, one more scripted answer (the source) for each deploying command, and one build-files preview. Not run here.
- `USER-GUIDE.md`, `README.md`, `CHANGELOG.md`.

Decisions a reviewer should know:
- The baseline key is unchanged (`key(target, root)`), so both sources share one deployment record per target. The planner decides uploads by comparing with SAP, so a shared record cannot hide a difference, and conflict detection keeps working after a switch. A separate record per source would drop to "compare directly with SAP" on the first switch and report every file as a conflict when switching back.
- Build-files mode skips `node_modules`, `dist`, `coverage`, `test` and `localService` at the top level of the build output only (round 3, feedback point 3; round 2 skipped them at any depth). Source-files mode still skips them at every level.
- `prepare(root, source, pinned)`: with `pinned`, a configuration whose `source` disagrees with the argument stops the run before the build with "Deployment source changed in fdm.config.json. Preview again." The extension always pins. Without `pinned` the configuration still wins, as in round 1.
- `sourceSwitched()` in `src/config.ts` holds the forced-preview rule, so it is unit-tested.
- The build output walker reads `<tmp>/output`, never the project's `dist/` folder.
- `tsconfig.json` is part of the fingerprint in build-files mode only. Adding it in source-files mode would change the fingerprint of existing projects that have the file and re-upload their preload once.

## Acceptance criteria
User Story 1
1. [x] Preview is made from the build result (compiled JS, manifest, component, preload): test "dist mode stages the UI5 build output, with debug copies, without maps". Proven with a JavaScript fixture whose build output differs from its sources, not with a TypeScript project.
2. [x] No TypeScript source in the upload list: tests "dist mode leaves TypeScript files in the build output out and reports them" (real build, then a full simulated deployment: 0 TypeScript files written) and "stage(): links, unsafe names and missing files…".
3. [x] Unchanged second incremental run writes nothing: test "dist mode: first deployment, unchanged second run plans zero uploads…" (0 calls to `put`).
4. [x] Preload exclusions apply: test "dist mode never stages secrets…" (`preloadExclude: ["libs/"]` deployed but not bundled; `exclude` neither).

User Story 4
1. [ ] Dialog asks with a description per option: implemented, not exercised here (no editor). For the smoke test.
2. [ ] Row buttons reuse the choice and the confirmation names it: implemented, not exercised here.
3. [~] Configuration sets the source, no question: engine part tested ("the configuration wins over the argument"); the dialog part is not exercised here.
4. [x] Switching shows what would be uploaded and what stays on SAP: test "switching the source for one target…" (both directions, 0 conflicts, debug copies listed as kept, nothing removed). The forced preview in the UI is not exercised here.

User Story 2
1. [x] No setting: same staged files as before. All 55 tests from before this job pass unmodified; test "webapp mode is unchanged…" compares names and bytes with `webapp/`.
2. [x] Explicit `"webapp"`: same files and fingerprint, same test.
3. [x] Unknown value stops before any build: test "an invalid source stops before any build". In the UI the configuration is read before the SAP session is opened.

User Story 3
1. [x] 2. [x] 3. [x] Test "dist mode: includeDebugSources and includeSourceMaps" (all four combinations; `Main-dbg.controller.js` counts as a debug copy).

Edge cases (SC-005): each stop is a rejected `prepare()` or `stage()`, which returns no file set, so nothing can be planned or written.
- [x] Missing manifest, component or preload: "dist mode stops when the build output is incomplete", "stage(): …".
- [x] Raw `.ts` left: never staged and counted, as the reworded FR-006 says; see User Story 1.2.
- [x] Input changes during the build: "dist mode: inputs are verified again after the build" changes a view, a file under `webapp/test/`, `tsconfig.json`, `ui5.yaml`, `package.json` and a lockfile after `prepare()` and checks that `verify()` rejects. The change is made after the build returns, not while it runs.
- [x] Link, unsafe path, dot file, secret file in the output: "stage(): …" (hand-made folder) and "dist mode never stages secrets…" (real build).
- [x] Exclude patterns on build output: same tests.
- [x] Source switch: see User Story 4.4.
- [x] Build fails: broken `ui5.yaml` gives the existing message ("dist mode stops when the build output is incomplete").

FR-013: no package added; only `src/extension.ts` imports `vscode`.

## Validation
- `cd <worktree> && bash factory/checks.sh`: passed on the round 3 commit `afa507e` (lint, type check, 70 tests, VSIX packaging, no development files in the VSIX).
- `node --test test/dist.test.cjs`: 15 of 15 pass. The UI5 builds run offline.
- `npm run host`: not run, no desktop editor.
- `git status --porcelain` shows only `?? node_modules`, the link the orchestrator made.

UI smoke test, in an editor opened on the repository's `test` folder (Simulation needs no SAP):
1. Fiori Deploy side bar, **Applications** view: three rows, `dist-app`, `elements`, `freestyle`.
2. Click the cloud-upload button in the **Applications** view title (Deploy…). Pick `dist-app`, then **Simulation**.
3. Expected: a pick titled "What should be deployed from dist-app?" with "Source files (webapp/)" and "Build files (output of ui5 build)", each with a one-line explanation under it. Pick **Source files**.
4. Pick `$TMP`, **New BSP**, name `ZDISTAPP`, any description, mode **Full**. The confirmation detail has the line "Source: Source files (webapp/)". Continue. 6 files are deployed.
5. Click Deploy… in the view title again, same application, Simulation; the first option now shows "used last time" beside its label. Pick **Build files**, `$TMP`, `ZDISTAPP`, mode **Incremental**.
6. Expected: no confirmation; a preview instead, with the notice "The deployment source changed to build files, so this is a preview. Ready to deploy 6 files (build files) to …". The first row of **Changes to Deploy** reads "Deploy 6 files" with "… · build files" at the end of its description. The view lists under Upload: `Component-dbg.js`, `Component.js`, `controller/Main-dbg.controller.js`, `controller/Main.controller.js`, `manifest.json`, `Component-preload.js`. Clicking one of these rows opens nothing. The output log (Fiori Deploy) has "Source: Build files (output of ui5 build)".
7. Click **Deploy 6 files**. No source question. The confirmation names build files. Continue.
8. **History**: the newest row has "· build files" in its description. Hover the `dist-app` row: "Deploys: Build files (output of ui5 build)".
9. Click the Deploy button on the `dist-app` row: "ZDISTAPP is up to date with your build files."
10. Add `fdm.config.json` with `{ "source": "webapp" }` to `test/dist-app`, click Deploy… in the view title: no source question; because the source changed, a preview is shown with 4 uploads and "Kept on SAP (2)" for the two `-dbg` files. Delete the file afterwards.

## Log
### Round 1
Built the engine first (configuration keys, `stage()`, dist branch of `prepare()`), with a fixture and tests, then the dialog, then the documents. Four commits on `factory/014-dist-build-mode`; nothing pushed.

Things that did not go as first written:
- Two test expectations were wrong on the first run and were corrected to what the build really does: the minifier keeps the property name `_pressedTimes`, and the build rewrites `manifest.json`, so the manifest is also uploaded when the source is switched.
- `test/host.cjs` asserts the number of applications in `test/`, so adding the fixture there required changing it from 2 to 3. Its application index 0 is now `dist-app` instead of `elements`.

After the engine and dialog were done, a review pass found that a preview named the source only in the output log, and that the pick's one-line texts were long enough to be cut off. The source is now in the first row of Changes to Deploy and in the preview notice, and the explanation sits on its own line under each option.

Open points:
- The precedence (configuration, saved choice, question) and the forced preview live in `run()` and have no automated test.
- The dialog, the reuse by row buttons and the forced preview are untested until the smoke test or `npm run host` runs.
- When a deployment is turned into a preview by a source switch on a live system, the transport request has already been asked for, because the target is chosen before the deployment record is known.
- The fingerprint in dist mode covers `webapp/`, `tsconfig.json`, `ui5.yaml`, `ui5-local.yaml`, `package.json`, lockfiles and `fdm.config.json`. Other build inputs (for example a Babel configuration, or sources outside `webapp/`) are not covered.

### Round 2
Gate passed in round 1; `review-code.md` asked for changes.

- Finding 1 (staged source can differ from the one shown when `fdm.config.json` changes during the dialogs): fixed in the engine. `prepare()` takes `pinned`; the extension passes the source it showed and the run stops before the build if the configuration now gives another one. The message is on the `SHOWN` allowlist. Test: "a deployment source the user was shown is pinned against a changed configuration". I used a message of its own instead of "Sources or tooling changed. Preview again.", because that text is not on the allowlist and would not reach the user.
- Finding 2 (retry of an interrupted first build-files deployment treated as a switch): fixed. For a retry the reference is the interrupted entry's `source`, not `"src" + key`. The rule moved to `sourceSwitched()` in `src/config.ts`. Test: "sourceSwitched: …". The wiring in `run()` (which value is passed for a retry) is not covered by an automated test.
- Owner note, `test/` and `localService/`: build files now skip the same names as source files, through one shared list in `src/build.ts`. Tests: "dist mode never stages secrets…" (real build with `test/` and `localService/` under `webapp/`) and "stage(): …". User guide and changelog corrected.
- Owner note, stale `-dbg.js` copies: the user guide now says they stay on SAP, are no longer updated, and can be deleted in SE80.
- Minor, pick list repeated `["webapp", "dist"]`: now taken from the label table.
- Minor notes not changed: `SECRET` also drops names like `model.env.js`; `.tsx`, `.mts`, `.cts` are not caught; a `-dbg.js.map` is staged with debug sources off and maps on; the row tooltip shows the saved choice; a forced preview after Full continues as incremental. Smoke step 10 in Validation still holds; `test/host.cjs` is unchanged this round and still not run.

### Round 3
The approver escalated after round 2; `feedback-1.md` decided four points.

1. TypeScript files in the build output: `stage()` no longer stops. `.ts`, `.d.ts`, `.tsx`, `.mts` and `.cts` files are never staged and are returned in `omitted`; the summary line with the count goes to the output log and the confirmation. Test: "dist mode leaves TypeScript files in the build output out and reports them", plus the `omitted` assertions in "stage(): …". The summary line itself is in `src/extension.ts` and has no automated test. The count includes declaration files.
2. No TypeScript fixture. README, user guide and changelog no longer present TypeScript projects as proven: they say build files are what the project's UI5 build produces, that TypeScript files are never uploaded, and that a real TypeScript project has not been run yet.
3. Reserved names at the top level only in build-files mode. Tests: "stage(): …" (each of the five names at the top level and under `thirdparty/pkg/`) and "dist mode never stages secrets…" (real build: `test/` and `localService/` skipped, `vendor/dist/inner.js` deployed). `snapshot()` is unchanged.
4. `specs/014-dist-build-mode/spec.md`: FR-006, the matching edge case, SC-001 and the verification assumption reworded.

Found while testing, not changed (it is outside this job and affects source-files mode in the same way): `preloadExclude` with a folder pattern such as `libs/` keeps the folder's direct files out of the preload, but not files in its subfolders (`libs/deep/x.js`). The run then stops with "Preload exclusion not applied", so nothing wrong is uploaded, but such a configuration cannot be deployed.

Still not run: `npm run host` and any UI check of the round 2 and round 3 changes to `run()`.
