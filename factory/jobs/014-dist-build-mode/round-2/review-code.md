VERDICT: PASS

## Summary
- Both round-1 findings are fixed in commit b8ebcca, each with a unit test.
- Build files now skip `test/`, `localService/`, `node_modules`, `dist` and `coverage` through the same list as source files; this is tested with a real build and with a hand-made output folder.
- Source-files mode is still unchanged: `snapshot()` uses the same five names, now from the shared constant.
- Nothing the fix touched is broken; `test/host.cjs` is unchanged this round and still has not been run.

## Findings
None.

Round-1 findings:
1. Fixed. `prepare(root, source, true)` stops with "Deployment source changed in fdm.config.json. Preview again." when the configuration no longer gives the source the dialog showed.
   - The check runs before the build and before any SAP read, and the message is on the `SHOWN` allowlist.
   - A configuration whose `source` was removed during the dialogs still stages the source that was shown, so the labels stay right.
   - Test: "a deployment source the user was shown is pinned against a changed configuration".
2. Fixed. For a retry, `switched` compares with the interrupted entry's `source`, not with `"src" + key`, so a retry of an interrupted first build-files deployment stays a retry.
   - The rule is in `sourceSwitched()` (`src/config.ts`) and has a test.
   - The wiring in `run()` (`src/extension.ts:1045-1054`) is correct by reading; it has no automated test, as build.md says.

## Notes
- **Skip list in build files**: the skip matches a name at any depth, and also covers `dist`, `node_modules` and `coverage`.
  - A build that bundles npm modules can write such a path, for example `thirdparty/<package>/dist/<file>.js`. That file would be left out without a message and the app would fail at run time.
  - Source-files mode has the same rule and the user guide states it, so this is not a defect of this round. There is no setting to include such a folder; the owner may want one, or a message, before TypeScript projects with bundled modules use this mode.
- A `.ts` file under a skipped folder no longer stops the run (tested with `test/Raw.ts`). That is right, since it is not staged.
- A retry started with a different source than the interrupted run is shown as a preview every time; the user continues with **Deploy N files**. This is safe and reasonable.
- Still open from round 1, all minor:
  - `SECRET` drops names such as `model.env.js` silently.
  - `.tsx`, `.mts` and `.cts` are not caught by the TypeScript check.
  - A `-dbg.js.map` is staged with debug sources off and maps on.
  - The row tooltip shows the saved choice, not the configuration.
  - A forced preview after Full continues as incremental.
- `npm run host` should be run once on a desktop before release: `test/host.cjs` was changed in round 1 by reading only.
