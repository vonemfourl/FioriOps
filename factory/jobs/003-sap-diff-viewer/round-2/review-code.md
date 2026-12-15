VERDICT: PASS

## Summary
- Both round-1 findings are fixed in commit 13566b6; read by diff (`5715b56..HEAD`), no suite rerun.
- `fdm.open` and `fdm.diff` now act only on a file of the current preview, through `rowFile()` in `src/diff.ts`, with a new `node:test` case.
- The `preview !== pv` check now runs after the last `await`, so no SAP content is cached or shown for a forgotten connection or a replaced preview.
- Nothing else changed in behaviour except the Simulation confirmation title and rows with nothing to compare; no test was weakened.

## Findings
None.

## Notes
Round-1 findings:
1. Fixed. `rowFile()` requires a preview, `root` equal to its root and `file` as a string that is a staged file or an own key of the remote index. `fdm.open` also requires the on-disk condition and builds the path from `preview.root`, not from the argument. Anything else shows "Run Preview again to compare files with SAP." before any SAP read. The test covers traversal, inherited keys, other roots, no preview, build-files mode and the preload.
2. Fixed. `src/extension.ts`: the check sits after the local file read, with no `await` between it and `compare`/`cache.set`. As the builder says, this ordering has no `node:test` case because it is `vscode` code.

Also checked:
- Rows that are in neither the staged files nor the remote index now get no context value and no compare click, which matches what `rowFile()` would refuse.
- The Simulation conflict title now reads "… that changed on simulated SAP?"; live text is unchanged.
- `test/host.cjs`, `src/core.ts`, `package.json` and the docs are untouched in this round.

Non-blocking, carried over from round 1 and left as they are by the builder:
- `save()` rewrites the whole simulated `bodies` value once per uploaded file.
- Simulated content is capped per BSP, not across simulated BSPs.
- `src/extension.ts:195` `preloadName` and `preload` from `src/build.ts` are the same constant under two names; `rowFile()` uses the second.
- Still unverified anywhere: tab closing in `forget()`, and one-sided files, binary files and Review Conflicts in a real editor.
