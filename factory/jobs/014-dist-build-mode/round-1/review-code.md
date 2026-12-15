VERDICT: CHANGES

## Summary
- The staging engine is sound: source-files mode stages and fingerprints exactly what it did before, and build-files mode applies every safety rule the brief lists.
- A shared baseline cannot hide a difference or report a wrong "up to date", because uploads are decided against the files on SAP. Every write still goes through the confirmation and nothing is deleted.
- Two bugs in `src/extension.ts` need fixing. Both are small and neither deletes or silently overwrites anything.
- The first lets the confirmation and history name the wrong source if `fdm.config.json` changes during the dialogs. The second turns a retry of an interrupted first build-files deployment into a preview with a false notice.
- No existing test was weakened. `test/host.cjs` only gained the extra answer and one assertion, but it has not been run (no desktop editor here).

## Findings
1. `src/extension.ts:1137` (with `:843` and `src/build.ts:219`): the source used for staging can differ from the one the dialog shows.
   - `run()` reads `fdm.config.json` once at the start; `prepare()` reads it again after all the dialogs and applies `config.source ?? source`.
   - If `source` is added or changed in between, the files staged come from one source while the forced-preview check, the summary, the confirmation, `"src" + k` and the history entry use the other.
   - This is the one path where a switched source skips the forced preview and the confirmation names the wrong source.
   - `prepare()` already returns `source`, and nothing reads it. Fix: after `prepare()`, stop with "Sources or tooling changed. Preview again." when `bundle.source !== source`.
2. `src/extension.ts:1109-1112` (with `:1052-1053`): retrying an interrupted first build-files deployment is wrongly treated as a source switch.
   - `"src" + k` is written only after a preview or a finished deployment, so it still defaults to `"webapp"` after an interrupted first deployment.
   - Retry then builds the synthetic `base = { index: {}, build: "" }`, so `switched` is true.
   - The retry becomes a preview with the false notice "The deployment source changed to build files", and its **Deploy N files** button runs a plain deployment, not the retry.
   - It fails safe, but the retry path is lost on the first attempt.
   - Fix: for `op === "retry"`, compare with the interrupted entry's `source` (`last.source ?? "webapp"`), or keep the synthetic base out of `switched`.

## Notes
Checked and found correct:
- **Source-files mode**: `snapshot()` is untouched, and the fingerprint keys and values are the same (`tsconfig.json` and the source are added in build-files mode only). The only existing test file changed is `test/host.cjs`.
- **Build-files safety rules** (`stage()` and `walk()` in `src/build.ts`):
  - `safe()` and the link check run on every entry before any filter, so file links, directory links and a linked output folder all stop the run.
  - Dot names and `.pem`, `.key`, `.p12`, `.pfx`, `.env`, `.env.*` are never staged; `exclude` matches the same way as in `snapshot()`.
  - `.ts` is checked before `exclude`; the three required files are checked after the filters; the application id of the output must equal the source id.
  - `verify()` re-reads all of `webapp/` and the fingerprint; the temporary directory is removed in `finally` on every path.
- **Baseline on a switch**: `plan()` uploads on `actual !== digest`, so the baseline only affects conflict detection. The switching test shows 0 conflicts in both directions and nothing removed.
- **`extension.ts`**: the question is asked only when the configuration has no `source` and the target is not reused. The choice is saved in the selection and reused by the row buttons. Rows have no open command in build-files mode. The `busy` lock and argument handling are unchanged.
- **Docs**: README, user guide and changelog all say build files have not been run against a live SAP system.

Not executed:
- `test/host.cjs` was edited by reading only, and `npm run host` needs `CODE_BIN`. My trace of the scripted answers against the prompt order is consistent, but it should be run once on a desktop.
- The forced preview, the reuse by row buttons and the "configuration set, no question" path have no automated test. The smoke test covered the question and a build-files preview only.

For the owner:
- Build-files mode uploads `test/` and `localService/` if the build copies them. This is documented and the spec does not require the skip, but it differs from source-files mode.
- After switching back to source files, or setting `includeDebugSources` to `false`, the old `-dbg.js` copies stay on SAP and go stale. `sap-ui-debug=true` would then load outdated code. The user guide should say so.
- There is no TypeScript sample (SC-001); build.md and the changelog disclose this.

Minor:
- `SECRET` also drops names such as `model.env.js` or `config.env.json` silently; `snapshot()` would deploy them.
- `.tsx`, `.mts` and `.cts` files are not caught by the TypeScript check.
- With `includeDebugSources: false` and `includeSourceMaps: true`, a `-dbg.js.map` is still staged.
- The row tooltip "Deploys:" reads the saved choice, so it can contradict `source` in the configuration until the next run.
- A forced preview after choosing Full offers **Deploy N files**, which runs incremental.
- The pick list in `extension.ts` repeats `["webapp", "dist"]` instead of using `SOURCES` from `config.ts`.
- The host test now drives `dist-app` at index 0 instead of `elements`; `elements` is still covered by `core.test.cjs`.
