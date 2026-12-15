STATUS: READY

# Build: Safe Cancel During Deployment

## Summary
- The deployment progress has a Cancel button. The engine stops only between two files; a write in progress finishes and is read back first. Build and reads before the first write stop at once; the final verification has no Cancel.
- A cancelled run is saved as "Cancelled" before the user is told, shown with an information message (count, application, "does not undo uploads", preload warning) with Continue Deployment and Show Changes, and shown as Cancelled in history and on the application row.
- Retry Interrupted Deployment continues a cancelled run and uploads only the rest, for an existing and a new BSP. One behaviour change was needed for that: a retry without a baseline now compares directly with SAP (see Changes).
- Simulation only: each simulated upload is paced (at most 0.8 s per file, about 10 s per run) so Cancel can be pressed. Live SAP is never paced.
- Evidence is `node:test` against mocks (18 new tests, 104 total, gate passes) and the orchestrator's round 1 UI smoke test in Simulation (`round-1/ui-smoke.md`, PASS). Nothing was run against live SAP.
- Round 2: docs and an ADR now say that a retry without a baseline overwrites every file that differs from SAP; one test pins that behaviour. No change to `src/`.

## Changes
- `src/build.ts`: `Cancelled` error class and `IsCancelled` type (shared by the engine files). `prepare()` takes an optional `AbortSignal`; aborting kills the UI5 build and rejects with `Cancelled`.
- `src/core.ts`: `deploy()` takes optional `isCancelled`. It is passed to the inventory before the first write and checked at the top of the upload loop before `j.uncertain` is set; on cancel the journal result becomes "Cancelled", is saved, and `Cancelled` is thrown. The final inventory gets no cancel check. `RepositoryAdapter.inventory(isCancelled?)`. New pure helpers `cancelText()` (message) and `simPace()`. `Simulator` has an optional trailing `pace` (ms awaited in `put()`, default 0).
- `src/filestore.ts`: `list()` and `inventory()` take `isCancelled`, checked before every read; a cancel rejects with `Cancelled`, never a partial snapshot.
- `src/sap.ts`: `FilestoreRepository.inventory()` passes `isCancelled` on.
- `src/extension.ts`:
  - Build and "Reading … from SAP" notifications are cancellable; a cancel there ends the command quietly (one log line, no error, no history entry).
  - The upload runs in a cancellable notification wired to `isCancelled`. When the last file is saved, that notification ends and a second, non-cancellable "Verifying …" notification waits for the same `deploy()` promise (FR-012; `cancellable` cannot be switched off on a running notification).
  - On `Cancelled`: information message from `cancelText()` with **Continue Deployment** (runs `fdm.retry` with the row argument after the lock is released) and **Show Changes**; Changes to Deploy lists Uploaded / Not uploaded with a Continue Deployment row; baseline untouched. The `finally` block only rewrites "In progress", so "Cancelled" survives.
  - History row: "Cancelled · 4 of 12 files · …" with icon `circle-slash` (was `error`). Application row: "Cancelled · 4 of 12 files uploaded · Retry to continue", icon `circle-slash` (interrupted keeps `warning`).
  - Retry: the line that seeded an empty baseline for a retry of a Full run was removed. With that seed, every file not yet uploaded that exists on SAP (including the old Component-preload.js) came back as a conflict and "Continue" ended in "N files changed on SAP … Nothing was uploaded". Without a baseline the retry now uses the existing direct comparison with SAP. This also changes retries of interrupted runs in the same situation. The preview-first rule for a switched source is kept for retries.
  - Simulation sets `sim.pace = simPace(uploads)` just before the upload.
- `test/core.test.cjs`, `test/sap.test.cjs`, `test/filestore.test.cjs`: new tests, listed below. No existing test was changed.
- `README.md`, `USER-GUIDE.md` (new section "Cancel a running deployment"), `TROUBLESHOOTING.md` (two rows), `CHANGELOG.md` (0.3.0 unreleased).
- Round 2: `docs/adr/2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md` (new), listed in `AGENTS.md` (`CLAUDE.md` is a link to it); `USER-GUIDE.md`, `CHANGELOG.md` and `README.md` wording; `test/core.test.cjs` one new test and a steadier pacing test.

## Acceptance criteria
Evidence is the named `node:test` case unless stated. "UI, not run" means the code is in `src/extension.ts`, compiles, and could not be exercised here.

### Acceptance scenarios of the spec
- [x] US1.1 cancel before the first file, zero writes: item 2 below.
- [x] US1.2 cancel after N files, exactly N writes, nothing unknown: item 2.
- [x] US1.3 file being written completes and is read back: item 3.
- [ ] US1.4 history entry and application row read Cancelled: journal result is tested (item 4); the rows are UI, not run (smoke test step 4).
- [ ] US1.5 information message, not an error: UI, not run (smoke test step 3).
- [x] US2.1 message with count, application and preload warning: item 6 (text tested; wording extended, see there).
- [ ] US2.2 Continue Deployment and Show Changes offered: UI, not run (smoke test steps 3 and 5).
- [x] US2.3 retry on an existing application uploads only the rest, Verified: item 8.
- [x] US2.4 retry on a newly created application uploads only the rest, Verified: item 8.
- [x] US2.5 uploaded files are not conflicts in a Preview: item 10 (a Preview calls `plan()` with the same arguments as the tests).
- [x] US3.1 cancel during the build, nothing written: item 11.
- [x] US3.2 cancel while reading from SAP stops before the next file: item 11.
- [ ] US3.3 no Cancel during the final verification: engine part tested (item 12); the notification is UI, not run (smoke test step 5).
- Edge cases: last file being written (item 12); Cancel pressed twice (the engine only polls a boolean, no test of its own); network failure while finishing (item 16); preload not uploaded yet (always the case, the preload is last; item 6); window closed after a cancel (record saved by the engine before the error, item 4; not run in an editor); transport request (item 14).

### Requirements and success criteria

1. [x] FR-001 Cancel offered on the deployment progress: `cancellable: true` on the upload notification. UI, not run.
2. [x] FR-002 / SC-002 stop only between files: "cancel after file N: exactly N writes, nothing uncertain, baseline not returned" (every N from 0), "cancel before the first file: zero writes, Cancelled saved before the error".
3. [x] FR-003 write never aborted, file finished and read back: "cancel during a write: that file is finished and read back, the next is not started" (simulator) and "cancel while a file is being written: the write is not aborted and the file is read back" (filestore mock).
4. [x] FR-004 result "Cancelled", saved before the user is informed: the saved record is asserted in the two tests of item 2; the UI message is shown only after `deploy()` rejects.
5. [x] FR-005 information message, not an error: `showInformationMessage`; `Cancelled` never reaches `fail()`. UI, not run.
6. [x] FR-006 / FR-013 message text: "cancel message: counts, target, not undone, preload wording". Wording differs from the example in the plan: it adds "and stay there: cancelling does not undo uploads", says "has no Component-preload.js yet" for a new BSP, and "0 of N … Nothing was changed there." when no file was uploaded.
7. [x] FR-007 Continue Deployment and Show Changes: buttons on the message. UI, not run.
8. [x] FR-008 / SC-003 retry uploads only the rest and ends Verified: "new BSP: cancel before the first file creates nothing; cancel after two, retry uploads only the rest", "existing BSP with a baseline: cancel after one file, retry uploads the other three", "existing BSP without a baseline, Full: cancelled, then continued without conflicts", "retry after a cancel in Simulation: only the rest is uploaded, then Verified". The retry planning itself is in `src/extension.ts`; the tests call `plan()` with the same arguments.
9. [x] FR-009 baseline not updated: `deploy()` returns no baseline on cancel (item 2 test); the UI stores it only after a verified run.
10. [x] FR-010 uploaded files are not conflicts: `retry.conflicts` is empty in all four tests of item 8.
11. [x] FR-011 / SC-004 build and reads cancellable: "cancelling the UI5 build stops it and reports Cancelled", "loopback inventory: a cancel stops between two reads, nothing is returned", "cancel during the inventory before the first write: no write, Cancelled", "cancel while the remote is read before the first write: zero writes, Cancelled". A manual run aborted a real build after 0.7 s: rejected with Cancelled at 702 ms.
12. [x] FR-012 no cancel during final verification: "cancel during the last write or the final verification still ends Verified" (the final inventory receives no cancel check); the second notification is not cancellable. UI, not run.
13. [x] FR-014 / SC-006 label Cancelled in history and on the application row: UI, not run.
14. [x] FR-015 transport request untouched: "cancelled deployment in a transport request: uploads stay recorded, the request is only ever a corrNr".
15. [x] FR-016 verifiable without VS Code, no runtime dependency: all of the above run under `node --test`; `package.json` unchanged.
16. [x] SC-001 nothing left uncertain after a cancel: `uncertain` is empty in every cancel test. Edge case "write fails while finishing after a cancel": "a write that fails after a cancel request is Interrupted, not Cancelled".
17. [ ] SC-005 a user can stop a deployment without closing the window: needs the UI smoke test below.

### UI smoke test in Simulation (for the tester)
A simulated upload now takes at most 0.8 s per file and a whole run about 10 s (12 uploads: 0.8 s each; 13 uploads: about 0.77 s each), so Cancel is reachable. The upload count is the project files plus Component-preload.js.
1. Deploy the sample to Simulation, `$TMP`, New BSP (for example ZCANCEL1), Full, confirm.
2. The notification "Simulating deployment" counts 0/N, 1/N, … and has a **Cancel** button. Press it after a few files.
3. Expect within one file (under 1 s): information message "Cancelled. K of N files were uploaded to ZCANCEL1 and stay there: cancelling does not undo uploads. The app has no Component-preload.js yet and is incomplete until you finish the deployment." with **Continue Deployment** and **Show Changes**. No error message.
4. Deployment History: top row "Cancelled · K of N files · simulation · …". Applications row: "Cancelled · K of N files uploaded · Retry to continue". Changes to Deploy: "Continue Deployment", Uploaded (K), Not uploaded (N − K).
5. Press **Continue Deployment**: a confirmation "Run the simulated deployment?" for the N − K remaining files, then the upload, then a short "Verifying simulated ZCANCEL1" notification without Cancel, then "Deployed and verified …". History shows Verified.
6. For the "previous Component-preload.js" wording: change one source file, deploy Incremental to the same BSP and cancel after the first file (only 2 uploads, about 1.6 s in total, so press quickly), or cancel a Full deployment to the existing BSP.
7. Cancel during "Building …" or "Reading simulated …": the command ends with no message and no history entry. Both are fast in Simulation and may be hard to hit.

## Validation
- `cd <worktree> && bash factory/checks.sh`: passed in round 2 ("checks passed"; lint, 104 tests, 0 failed, VSIX packaging).
- `npm test`: 104 pass, 0 fail (86 before this job).
- UI smoke test by the orchestrator in round 1 (`round-1/ui-smoke.md`): PASS for cancel at 4/12, message, rows, Continue Deployment uploading the remaining 8, Verified. It covers the open items US1.4, US1.5, US2.2 and SC-005 below. Not exercised in the UI: cancel while building or reading, the verification notification without Cancel (US3.3), an existing BSP without a baseline.
- One-off `node -e` check that the removed retry seed did produce conflicts for remaining files (`['b', 'Component-preload.js']`) and that the direct comparison gives none.
- Not run: `npm run host` (no desktop editor), any UI interaction, anything against live SAP. `test/host.cjs` was not changed; its simulated deployments now take a few seconds longer because of the pacing.

## Log
### Round 1
- Read AGENTS.md, the constitution, intake, spec, FEATURE-PLAN "Feature 13", and the deploy, retry, history and row code.
- Built the engine stop condition, cancellable inventory and build, the two-phase progress, the message, rows, simulator pacing, tests and docs in four commits on `factory/004-safe-cancel`.
- Decisions a reviewer should check:
  - Retry without a baseline now compares directly with SAP (the empty-baseline seed was removed). Needed for FR-008 on an existing BSP after a Full run; it also changes interrupted-run retries. Trade-off: in that situation a remaining file that differs on SAP was a conflict that blocked the retry; now it is overwritten after the confirmation, which says "Compared directly with the files on SAP (continuing the last deployment). Files that differ are overwritten." This is what Incremental without a baseline already did, so Retry now equals it. DECISION-LOG.md line 6 ("Explicit full is the only overwrite choice for a detected conflict") still holds where a baseline exists: conflicts found against a baseline still block. No ADR in `docs/adr/` covers retry.
  - The user docs say "covered by unit tests against mocks and the simulator": no Simulation run in an editor exists yet. If the orchestrator's smoke test passes, that wording can be widened to "and by Simulation".
  - Still limited: a cancelled Full deployment that was overwriting real conflicts (files changed on SAP by someone else, with a baseline present) reports the remaining ones as conflicts on Continue; the user has to choose Full again, which re-uploads everything. Documented in USER-GUIDE.md.
  - Cancel during build or reading before the confirmation is silent (log line only) and writes no history entry, since no run was started.
  - The message text differs from the plan's example so that it states that uploads are not undone (FR-013) and is correct for a new BSP and for zero files.
  - Simulation pacing is always on in Simulation (also in the host test); there is no setting.
- No host-test assertions were added because they could not be run here.

### Round 2
Gate passed in round 1; one review asked for changes (`round-1/review-code.md`, one finding, docs only).
- Finding 1, user guide describes the retry inaccurately: `USER-GUIDE.md` now says that without a deployment record continuing uploads every file that differs from SAP, that such files (including ones changed by someone else) are overwritten after the confirmation and are not shown as conflicts, that the Upload rows can be compared with SAP first, and that with a deployment record conflicts still block. The sentence under "Live SAP deployment" ("Rerun Incremental (or Retry) …") has the same qualification and a link.
- Finding 1, changelog: the entry now says differing files are overwritten after the confirmation instead of blocking as conflicts, and names the ADR.
- Finding 1, ADR: added `docs/adr/2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md` (direct comparison, replaces the empty-baseline seed, applies to interrupted runs too, relation to DECISION-LOG.md line 6, rejected alternatives) and listed it in `AGENTS.md`.
- Test for the fix: "retry without a baseline overwrites what differs; with a baseline a foreign change is a conflict" pins what the docs now say: after a cancel and a change by someone else, the plan without a baseline lists the files as uploads with no conflict, the plan with a baseline reports them as conflicts and `deploy()` refuses, and a change after the retry's own read is refused before any write.
- Reviewer note taken: the pacing test no longer depends on wall-clock time; it checks that `put()` starts one 60 ms timer when paced and none otherwise.
- Docs now say the cancel path was also run in Simulation (README, USER-GUIDE, CHANGELOG), as the round 1 smoke test passed. Still no live SAP claim.
- Other reviewer notes (command title, catalog entry after a cancel before the first file in Simulation, application row per project, child processes of an aborted build): not changed; they are existing behaviour or product decisions.
- No change to `src/`, so the smoke-tested behaviour is the same build logic.
