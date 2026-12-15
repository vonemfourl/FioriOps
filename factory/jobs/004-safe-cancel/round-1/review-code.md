VERDICT: CHANGES

## Summary
- The engine part is correct: the cancel check sits at the top of the upload loop before `j.uncertain` is set, no write or readback is ever aborted, "Cancelled" is saved before it is thrown, and a failing write after a cancel request still ends as Interrupted.
- The UI wiring is sound: "Cancelled" survives the `finally` block, the baseline is stored only after a verified run, the verification runs in a second notification without Cancel, and the pacing is set on the `Simulator` object only.
- Removing the empty-baseline seed does not weaken conflict protection beyond the existing "direct" mode of a first Incremental deployment, and the confirmation text is accurate. I found no code bug.
- One finding, docs only: the behaviour change for retries without a baseline is a standing decision with no ADR, and the user guide describes it as "uploads only the files that are still missing", which is not what happens in that case.
- No existing test was changed (the test diff has no removed lines); 17 tests were added.

## Findings
1. `USER-GUIDE.md:44` and `docs/adr/` (no file): the retry change is not described accurately and not recorded as a decision.
   - What the code does now (`src/extension.ts:1137-1150`, `1268-1276`): a retry with no baseline on an existing BSP plans in direct mode. Every project file that differs from SAP is uploaded. That includes a file someone else changed on SAP, and a file this run already uploaded that was changed on SAP afterwards. None of them is listed under Conflicts; they are in the Upload group as "changed", and the confirmation says "Compared directly with the files on SAP (continuing the last deployment). Files that differ are overwritten."
   - The user guide says the retry "uploads only the files that are still missing". For this case, say that without a deployment record the retry uploads every file that differs from SAP, that such files are overwritten after the confirmation and are not shown as conflicts, and that the Upload rows can be compared with SAP first. Line 32 ("Rerun Incremental (or Retry) to send only what is still missing") needs the same qualification or a pointer to it.
   - `CHANGELOG.md` says the retry "now compares directly with the files on SAP" but not that differing files are overwritten instead of blocking. Add that half sentence.
   - Add an ADR in `docs/adr/` (the constitution: "Standing decisions go in `docs/adr/`"; CLAUDE.md lists it). It should record: retry without a baseline uses the direct comparison; it replaces the empty-baseline seed for retries of a Full run; it also applies to interrupted runs; and how it relates to `DECISION-LOG.md` line 6 ("Explicit full is the only overwrite choice for a detected conflict"), which keeps holding where a baseline exists.
   - No code change is asked for.

## Notes
Seed removal, how I judged it:
- Scope: the removed line only fired for `!base && last.mode === "Full" && !fresh`. A retry of an Incremental run without a baseline was already direct, and retries with a baseline are unchanged (conflicts against the baseline still block, `src/extension.ts:1543`).
- Before: `plan()` with an empty baseline made every remaining file that exists on SAP and differs a conflict, so the retry always ended in "N files changed on SAP ... Nothing was uploaded". It blocked everything; it could not tell a third-party change from the user's own pending change either.
- Now: the same files are listed under Upload and overwritten after a plain confirmation. This is exactly what a first Incremental deployment from a workspace does, so protection is equal to that existing behaviour, not below it.
- Still protected: a change on SAP after the retry's own read is caught by `sameIndex(before, p.remote)` and by the conditional `put` against `p.remote[n]` (`src/core.ts:126-139`).
- What is lost: the original Full run showed the warning dialog "Overwrite N files that changed on SAP?" only when a baseline existed, so in this no-baseline case nothing is lost there. The "(continuing the last deployment)" wording could suggest that only leftover files are touched; "Files that differ are overwritten" corrects that, so I accept the text.
- `sourceSwitched(source, planned, !!base || op === "retry")` now forces a preview for every retry with a switched source, not only where the seed made `base` truthy. That is the safe direction.

Other observations, none blocking:
- `test/core.test.cjs` "simulated uploads are paced; the default simulator is not": the bounds `>= 50` for a 60 ms pace and `< 50` for an unpaced `put` are thin. A loaded machine can break the second. A wider upper bound (for example 40 ms pace, `< 30` replaced by comparing the two durations) would be steadier. All other tests use the default pace of 0, so the suite is not slowed (30.9 s in `checks.log`).
- `test/host.cjs` was not extended and its simulated deployments now take up to about 10 s each. It has no overall timeout in the file, so this is only slower, not broken. It could not be run here.
- The retry tests call `plan()` with the arguments `extension.ts` uses (`{ index: remote, build: "" }`, `full` false); the retry planning in `extension.ts` itself is covered only by the UI smoke test (cancel and continue on a new BSP in Simulation). The existing-BSP-without-baseline path was not exercised in the UI.
- Simulation, new BSP, cancel before the first file: the catalog entry is written before `deploy()` (`src/extension.ts:1611`), so the BSP is listed although the message says "Nothing was changed there." The retry then plans every file as new, so the result is right. The same already holds for an interrupted run.
- Application row: `h` is the latest history entry for the project whatever its target (`src/extension.ts:286`), as before. A cancelled run to one BSP labels the row "Cancelled" also when the current selection is another BSP. Existing behaviour for Interrupted, now shared.
- `src/extension.ts:1637`: VS Code may close a cancellable notification as soon as Cancel is pressed, in which case the " · stopping after the current file" text is never seen. Harmless; the information message follows within one file.
- `src/build.ts:327`: aborting kills the `node` process that runs the UI5 CLI with the default signal. Child processes of the build, if any, are not waited for; the existing 180 s timeout has the same property.
- `package.json:104`: the command is still titled "Retry Interrupted Deployment" while it also continues a cancelled run. The docs explain it; a rename is a product decision.
- Commits: four short one-line messages, nothing stray. Docs make no live SAP claim and say that cancelling does not undo uploads (README, USER-GUIDE, TROUBLESHOOTING, CHANGELOG).
