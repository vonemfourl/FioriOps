APPROVE

## Summary
- Safe cancel is built as specified: the engine stops only between two files, saves "Cancelled" before it throws, and the final verification gets no cancel check.
- Round 2: `GATE: PASS` (104 tests, 0 failed), code review `VERDICT: PASS`, UI smoke `PASS` in Simulation (cancel at 4/12, message, rows, Continue Deployment uploads the other 8, Verified).
- The retry change beyond the brief is acceptable to merge: a retry without a baseline now plans exactly like an Incremental deployment without a baseline, which the same user could already run on the same target with the same confirmation.
- The engine's write guards are untouched: confirmation, second inventory before the first write, conditional write on the content that was read, readback, `corrNr`. No dependency, no deletion, no transport release, no live SAP claim.
- For the owner's branch review: the new ADR, and one point where the round-1 review note is wrong (see Why).

## Why
Every acceptance scenario has a `node:test` case or the browser smoke test behind it, and the code I read matches both. The retry change does not open a new way to overwrite: `direct = !base && !fresh && mode !== "Full"` already made a plain Incremental run on the same target compare directly with SAP and overwrite what differs after the confirmation "Files that differ are overwritten"; the retry now takes that path instead of an empty baseline that blocked every remaining file and made FR-008 impossible for an existing BSP. A baseline, where one exists, still turns a foreign change into a blocking conflict (pinned by a test), so `DECISION-LOG.md` line 6 keeps holding.

What the owner should know when reviewing the branch:
- The original Full run without a baseline does show "Overwrite N files that changed on SAP?" (in `plan()` every existing file that differs is a conflict when the baseline is absent and `full` is set). The round-1 review note says that dialog appears only with a baseline; by my reading that is wrong. So continuing such a run now asks with the plain "Deploy N files" confirmation plus the "Files that differ are overwritten" line, not with the conflict warning. This is the level of the existing Incremental path, not below it, and the Upload rows can be compared with SAP first.
- The change also applies to interrupted runs, which the spec did not ask for. It is the same code path and is documented in the ADR, CHANGELOG and USER-GUIDE.
- The ADR names the stricter alternative (keep the remote index of the unfinished run as the baseline). It can be added later without undoing this job.

## Acceptance criteria
User story 1
1. Cancel before the first file, zero writes: met. Test "cancel before the first file: zero writes, Cancelled saved before the error"; I ran the suite, it passes.
2. Cancel after N files, exactly N writes, nothing unknown: met. Test "cancel after file N: exactly N writes, nothing uncertain, baseline not returned". Spot-checked in `src/core.ts`: the check sits at the top of the loop before `j.uncertain` is set.
3. File being written completes and is read back: met. Tests "cancel during a write: …" (simulator) and "cancel while a file is being written: …" (filestore mock).
4. History entry and application row read Cancelled: met. Browser smoke: "Cancelled · 4 of 12 files" in History and "Cancelled · 4 of 12 files uploaded · Retry to continue" on the row. The `finally` block rewrites only "In progress".
5. Information message, not an error: met. `showInformationMessage`; seen in the smoke test.

User story 2
1. Message with count, application and preload warning: met. Test "cancel message: counts, target, not undone, preload wording"; smoke shows the text. The wording is extended to say uploads are not undone (FR-013) and to be correct for a new BSP.
2. Continue Deployment and Show Changes offered: met. Smoke test.
3. Retry on an existing application uploads only the rest, Verified: met. Tests "existing BSP with a baseline: …" and "existing BSP without a baseline, Full: cancelled, then continued without conflicts". Planning level only; not run in the UI.
4. Retry on a newly created application: met. Test "new BSP: … retry uploads only the rest" and the smoke test (8 remaining files, Verified).
5. Uploaded files are not conflicts in a Preview: met. `conflicts` is empty in the four retry tests, which call `plan()` as the extension does.

User story 3
1. Cancel during the build: met. Test "cancelling the UI5 build stops it and reports Cancelled". Not exercised in the UI.
2. Cancel while reading from SAP stops before the next file: met. Tests "loopback inventory: a cancel stops between two reads, nothing is returned" and "cancel during the inventory before the first write: no write, Cancelled". Not exercised in the UI.
3. No Cancel during the final verification: met in the engine (test "cancel during the last write or the final verification still ends Verified"; the final inventory gets no cancel check). The second, non-cancellable notification is code read only.

Requirements and edge cases
- FR-004 saved before the user is informed: met. `stop()` saves, then throws; the message is shown after `deploy()` rejects.
- FR-009 baseline not updated: met. `state.update(k, verified)` runs only after a verified run.
- FR-015 transport request untouched: met. Test "cancelled deployment in a transport request: …"; no transport code changed.
- FR-016 no runtime dependency, testable without `vscode`: met. `package.json` is not in the diff.
- Network failure while finishing after a cancel: met. Test "a write that fails after a cancel request is Interrupted, not Cancelled".
- Scope: inside intake's Scope except the retry change discussed above, which FR-008 needs. No existing test line was removed. Docs say mocks and Simulation only; `TEST-RESULTS.md` is unchanged.

Non-blocking, left as they are: the command is still titled "Retry Interrupted Deployment"; Simulation uploads are now paced (at most 0.8 s per file), which makes `test/host.cjs` slower; a cancelled Full run that was overwriting real conflicts with a baseline needs Full again to continue (documented).
