STATUS: READY

# Build: Pull Individual Files from SAP into an Existing Project

## Summary
- "Pull File from SAP" on rows under Conflicts and Kept on SAP, and "Pull All Conflicting Files from SAP" on the Conflicts group, for live targets and Simulation. Both read from SAP only.
- New engine file `src/pull.ts` (no `vscode`): path mapping and checks, link checks on every existing parent, whole-file replace, the read-then-write pipeline, the confirmation list and the baseline patch. 17 `node:test` cases in `test/pull.test.cjs`.
- One modal confirmation lists the exact local paths as "will be overwritten" and "will be created". After a pull the baseline is patched for the written files only, Changes to Deploy is cleared and a new preview runs.
- Not verified here: a real editor (`npm run host` cannot run), a live SAP system, and Windows (the junction test is skipped on Linux).
- Extras beyond the spec, listed under "Decisions and extras": stricter `localSafe` (also affects import), case-only name check, unsaved-editor guard, `realpath` second check.

## Changes
- `src/pull.ts` (new):
  - `localPath`: `<root>/webapp/<rel>` after `localSafe` from the importer.
  - `inspect`: `lstat` on the project folder, `webapp/`, every existing folder and the target; rejects links (junctions report as symbolic links in Node), a file where a folder is needed, a folder where the file is, and names differing only in case. Reads only.
  - `replace`: folders one level at a time, temporary file `.fdm-pull-<hex>.tmp` in the target folder with flag `wx`, all checks again, then `rename`. On failure the temporary file and folders created by the call are removed. OS errors become "Could not write webapp/<rel>" with the original as `cause`.
  - `pullRows` / `canPull`: which rows may be pulled (current preview, Conflicts or Kept on SAP, on SAP at preview time, not `Component-preload.js`, not a build-files preview).
  - `collect`: all path checks, then all reads; rejects as a whole. `write`: stops at the first failure and returns what was written. `listing`: confirmation text with the cap. `patched`: baseline copy with the written entries replaced.
- `src/importer.ts`: `localSafe` now also rejects U+007F to U+009F and device names followed by spaces or `CONIN$`/`CONOUT$`.
- `src/extension.ts`:
  - `Preview` keeps the baseline key and the conflict and kept names.
  - Row context gets a ` pull` suffix, the Conflicts group gets context `conflicts` and `root` when at least one conflict can be pulled.
  - `pull()` handler; both commands are in `rowCommands`, refuse while busy, hold the `busy` lock and refresh the views afterwards.
  - New texts in `SHOWN`.
- `package.json`: two commands, `view/item/context` entries scoped by `viewItem`, both hidden from the Command Palette.
- `test/pull.test.cjs` (new), `test/package.test.cjs` (hidden list extended to four, new test for the menu scoping).
- Docs: `USER-GUIDE.md` (new section "Pull a file from SAP"), `README.md` (feature, evidence row, commands note, data note), `TROUBLESHOOTING.md` (seven rows), `CHANGELOG.md`, `AGENTS.md` (Layout). Nothing in `TEST-RESULTS.md`.

## Acceptance criteria
Evidence is from `test/pull.test.cjs` (T) and from a scratchpad harness (H) that runs the compiled extension in Simulation against a stand-in for `vscode`: `/tmp/claude-0/s/528924964082/scratchpad/smoke/smoke.cjs <worktree>`, result "SMOKE OK". H is not a real editor.

Story 1
1. [x] Confirmation lists the exact path to be overwritten: H step 3 showed "1 file will be overwritten:" followed by the absolute path of `webapp/mine.js`; T "the confirmation lists exact paths".
2. [x] After confirming, the local file has the SAP content and is no conflict: H step 4, `mine.js` equals the simulated SAP bytes, Conflicts went from 2 to 1 and `mine.js` is under Unchanged; T "after a pull the file is no conflict".
3. [x] Other local edits keep content and stay listed: H step 4, `view/Main.view.xml` still edited and under Upload; T same test compares the state of every other file before and after.
4. [x] Cancel changes nothing: H step 3, file bytes, the whole workspace state and the rows object identical after dismissing the dialog.

Story 2
1. [x] Confirmation lists the path to be created: T "the confirmation lists exact paths" ("1 file will be created:"); H step 5 pulled `extra.js` from Kept on SAP.
2. [x] File exists with SAP content, folders created: T "a file is overwritten or created" (`img/deep/logo.png`), H step 5.

Story 3
1. [x] One confirmation for all conflicts: one `collect` and one `confirm` per command; T `pullRows(..., true)` returns every pullable conflict. H step 6 ran it with one conflict left; three at once was not run in H.
2. [x] All pulled, group empty: H step 6, no Conflicts group afterwards; a following Incremental deployment and preview ended "Up to date".

Requirements
- [x] FR-004: T "unsafe remote paths are rejected and nothing is written", 37 names, directory tree identical before and after, zero reads.
- [x] FR-005: T "links at the target or at any folder above it are refused" and "a linked webapp/ or project folder is refused" with real symbolic links. The junction test is skipped off Windows with a stated reason, so the junction case itself was not executed.
- [x] FR-006: T "a failed write leaves the old content, no temporary file and no new folder" (failure injected through the `io` parameter; the tests run as root, so permissions cannot make a write fail).
- [x] FR-007 / FR-008 / SC-004: T "after a pull…" and "a pulled file that is never deployed gets no baseline entry".
- [x] FR-009: the old rows are replaced by a "Pulled N files … run Preview" row before the new preview runs; H steps 4 to 6 show the new plan.
- [x] FR-010 / SC-005: T "a pull reads with GET only and changes nothing on SAP (loopback mock)": real `SapSession`, the mock answers 500 to any non-GET, and every recorded request is a GET.
- [x] Intake, several files: T "several files: a write that fails stops the pull". Intake, SAP changed since preview: `changed` flag in `collect`, shown in the confirmation (flag tested, text not).

## Validation
- `cd <worktree> && bash factory/checks.sh`: passed (137 pass, 0 fail, 1 skipped: the junction test).
- `node /tmp/claude-0/s/528924964082/scratchpad/smoke/smoke.cjs <worktree>`: "SMOKE OK".
- `npx vsce ls --no-dependencies`: `out/pull.js` is in the package.
- `npm run host`: not run (no desktop editor). `test/host.cjs` was not changed.

## Decisions and extras
- **Refresh.** After a pull the preview and its comparison cache are dropped and the view shows a "Pulled N files" row; then Preview runs again with the last choices. If that preview fails or a prompt is dismissed, the placeholder stays. In Simulation with a transportable package the preview asks for the simulated request, as every row preview does.
- **Baseline for files that are never deployed.** A pulled file that is excluded or skipped by the planner (dot name, `-dbg.js`, `exclude`) gets no baseline entry; an entry would make every later plan upload the preload. It stays under Kept on SAP.
- **A row under Upload whose file is also a conflict** is accepted by the handler when invoked directly, because the check is by file name. The menu is not shown there.
- **Extras not asked for:** the case-only name check; refusing a file with unsaved editor changes; the `realpath` comparison in `inspect` on top of `lstat` (never run on Windows); the stricter `localSafe`, which also applies to the whole-application import.
- **Not covered by a test in the repo:** the handler in `extension.ts` (confirm, cancel, baseline update, refresh, unsaved-changes guard). Only the scratchpad harness exercised it.
- Names starting with a dot can be pulled into `webapp/` (for example `.vscode/…` below `webapp/`); the confirmation shows the path. The importer allows the same.

## Log
### Round 1
Built the engine, the two commands, tests and docs. A review step before finishing found that the baseline patch added entries for files that are never deployed; fixed with a test (commit "Pull: no baseline entry for a file that is never deployed"). Four commits on `factory/009-pull-file-from-sap`; nothing pushed.
