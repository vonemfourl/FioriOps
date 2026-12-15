VERDICT: PASS

## Summary
- Commit afa507e implements all four points of `feedback-1.md`; points 1 and 3 each have a test with a real build and with a hand-made output folder.
- TypeScript files in the build output are no longer a stop: they are never staged, and the count is in the summary that goes to the output log and the confirmation.
- The five reserved names are skipped only at the top level of the build output; `snapshot()` is not touched, so source-files mode is unchanged.
- README, user guide, changelog and spec now say a real TypeScript project has not been run.
- Nothing from rounds 1 and 2 regressed; the round-3 changes to `run()` and `test/host.cjs` are still not covered by an automated run.

## Findings
None.

Checked against `feedback-1.md`:
1. **TypeScript files left out, counted.** `stage()` drops `.ts`, `.d.ts`, `.tsx`, `.mts` and `.cts`, returns them in `omitted`, and no longer throws.
   - `prepare()` passes `omitted` on (empty in source-files mode), and `run()` adds "N TypeScript files in the build output left out, never uploaded" to the summary.
   - That summary is written to the output log for every run, previews included, and is the detail of the confirmation.
   - Tests: "dist mode leaves TypeScript files in the build output out and reports them" (real build, plan and deploy, nothing with a TypeScript extension is sent) and the `omitted` assertions in "stage(): …".
2. **TypeScript not presented as proven.** All three documents say that TypeScript files are never uploaded and that a real TypeScript project has not been run yet. None claims a live SAP result.
3. **Reserved names at the top level only.** The filter is `n === name && SKIPPED.includes(name)`, so only a top-level entry is skipped.
   - "stage(): …" checks each of the five names at the top level and under `thirdparty/pkg/`.
   - The real-build test shows `test/` and `localService/` skipped and `vendor/dist/inner.js` deployed, and that source-files mode still skips them.
4. **Spec wording.** FR-006, the matching edge case, SC-001 and the verification assumption in `specs/014-dist-build-mode/spec.md` match points 1 and 2.

## Notes
- The test "dist mode stops on TypeScript sources…" was replaced by its opposite. That follows the feedback and is not a weakened test.
- The line with the left-out count is built in `src/extension.ts` and has no automated test. The round-3 smoke test used a project without TypeScript files, so the line has not been seen in an editor.
- The count is not shown in the **Changes to Deploy** view, only in the log and the confirmation. The feedback asks for the summary and the log, so this is enough.
- The count includes `.d.ts` files, and TypeScript files inside a folder the user excluded. Files under a skipped top-level `test/` are not counted.
- `preloadExclude` with a folder pattern does not keep files in subfolders out of the preload, and the run then stops with "Preload exclusion not applied". The builder reported this; it also affects source-files mode and is outside this job. It deserves its own job.
- Still open from earlier rounds, all minor:
  - `SECRET` drops names such as `model.env.js` silently.
  - A `-dbg.js.map` is staged with debug sources off and maps on.
  - The row tooltip shows the saved choice, not the configuration.
  - A forced preview after Full continues as incremental.
- `npm run host` should be run once on a desktop before release.
