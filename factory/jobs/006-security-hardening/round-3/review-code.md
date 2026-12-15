VERDICT: PASS

## Summary
- Round 3 (`a2ccb05..ce96184`, 4 commits) does what feedback-2.md asks: `snapshot()` and `stage()` in `src/build.ts` now leave out by name only `projectName()` (a `node_modules` segment, `package.json`, `ui5*.yaml`, in folded form) and secret-type files, and still report them in `left`. `*.config.js` modules (with `-dbg` copies in build-output mode) and a nested `webapp/manifest.json` are deployed again from both sources.
- `toolName()` is unchanged: the diff of `src/names.ts` is the file header comment and the new `projectName()` only. Import (`refuseToolNames()`, `src/names.ts:144`) and pull (`src/pull.ts:39`, `:181`) still call `toolName()`.
- The tests prove the behaviour and were not weakened: a new test in `test/dist.test.cjs` covers both sources with a `preloadExclude` module, and the test in `test/names.test.cjs` still compares the full file and `left` lists.
- The docs match the code: `USER-GUIDE.md`, `CHANGELOG.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `THREAT-MODEL.md`, the comments and the preview summary text. `PUBLISHING.md` holds the three owner decisions and the unverified macOS note.
- Nothing out of scope. I read the diff and the changed files; I did not re-run the tests (gate: 179 pass, 1 skipped, 0 fail on `ce96184`).

## Findings
None.

## Notes
What I checked:
- `src/build.ts:100` and `:189`: `projectName(n) || SECRET.test(name)` goes to `left`. Dot names and (in source mode) the `SKIPPED` names and `-dbg.js` copies are dropped before that, unreported, as before this job. No other deploy-side use of `toolName()` is left in `src/`.
- `src/names.ts:112-127`: `projectName()` uses `fold()`, so `sub/PACKAGE.JSON`, `sub/Ui5-Local.YML` and `node_moduleſ` are left out; `test/names.test.cjs:730-736` asserts these, and that `model/app.config.js`, `x/webapp/manifest.json` and `.npmrc` are `toolName()` but not `projectName()`.
- `test/dist.test.cjs:249-277`: for `webapp` and `dist`, `model/app.config.js` (listed in `preloadExclude`) and `x/webapp/manifest.json` are in `built.files`, the module is not in the preload, both are in the recorded uploads, `left` is exactly `["package.json", "ui5.yaml"]`, and neither is sent. This is the case decision-1.md raised.
- `test/names.test.cjs:651`: the removed assertion (no deployed name is a `toolName()`) had to go with the rule. Its replacement asserts that every left-out name is a project name or a secret-type file, and the `kept` and `left` lists are still compared whole for both sources.
- `TROUBLESHOOTING.md`: the 92 changed lines are one table re-padded by prettier. With whitespace normalised, only rows 32 and 37 changed.
- `SECURITY.md`, `THREAT-MODEL.md` and the summary string in `src/extension.ts:1553` are not named in the round-3 list, but each stated the old rule, so changing them is part of "describe the rule as it now is".
- Outside the changed files I searched `README.md`, `AGENTS.md`, `MARKETPLACE-CHECKLIST.md`, `TEST-RESULTS.md`, `DECISION-LOG.md`, `docs/` and `specs/` for the old rule (deploy follows the import rule, `*.config.js` or a nested manifest not uploaded): no hit.
- The new test's helpers hold: `fixture()` copies `test/dist-app`, `prepare()` runs the real build and `stage()`, and `recorder()` records every `put` of the Simulator.

Non-blocking:
- `TROUBLESHOOTING.md:37` still ends with "Rename a file that the application needs on SAP." What is left out now is `package.json`, `ui5*.yaml`, `node_modules` and key files, so the advice has little use and reads oddly for a key file. Drop it or leave it; it is not wrong.
- `USER-GUIDE.md:164` says `node_modules` is left out and reported "from either source". In source mode a `node_modules` folder is skipped without a report (`src/build.ts:93-97`, asserted in `test/names.test.cjs:708-713`), as before this job. The bullet sits under "Rules in build-files mode", where it is right.
- `test/dist.test.cjs:364` comment "node_modules is left out at every level, as in webapp/: an import would refuse it" is still true, but the reason is now `projectName()`.
- `PUBLISHING.md`: owner decisions 2 and 3 of feedback-2.md share one table row and one bullet ("import and pull of own apps"; "revisit after the first import from a real system"). Both are there.
- While I reviewed, another process ran `node --test` in the worktree and untracked `test/tmp-*` folders came and went. They are not mine; check that the worktree is clean before the merge (`node_modules` is untracked there as well).
