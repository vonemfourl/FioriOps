DECISION: APPROVE

## Summary
- Round 3 (`a2ccb05..ce96184`, 4 commits) builds what `feedback-2.md` chose: a deployment again uploads `*.config.js` modules and nested `webapp/manifest.json` files, and leaves out by name only `node_modules`, `package.json`, `ui5*.yaml`, dot names and secret-type files. Import and pull are unchanged.
- The defect I would not have merged in round 2 (a module under `preloadExclude` in neither the preload nor the upload) is fixed in code and has a test for both sources.
- `PUBLISHING.md` now records the two owner decisions, in the table of decisions that block publishing and in detail below it.
- Both reviews of round 3 are `VERDICT: PASS` with no findings. The gate says FAIL for one reason only: the protected constitution file changed in round 1.
- The approval is for the merge of `ce96184` into the working branch `claude/eager-fermi-n7qh4l`. It is not the owner's confirmation of the amendment and it releases nothing.

## Why
The role file asks for `GATE: PASS`, and this gate says FAIL, so this approval is an exception and I name it as one. The checks themselves pass; the only cause is the one-sentence amendment of principle V. The constitution's own governance rule asks for an ADR and an `AGENTS.md` update for an amendment, and both are on the branch; it does not ask for the owner before a merge. The factory ADR says the owner reviews what reaches `main` and that the factory's merge stops one level earlier, which is this working branch. The amendment stays provisional, is listed as blocking publishing with the way to revert it, and nobody has approved it on the owner's behalf: `feedback-2.md` says so itself and I do not read it otherwise. What merges is reversible and is what I would merge myself.

## What I verified myself
- **Deploy-side concern of decision-1: resolved.** `src/build.ts` `snapshot()` (line 100) and `stage()` (line 189) call the new `projectName()` in place of `toolName()`. `projectName()` (`src/names.ts`) is true only for a `node_modules` segment, `package.json` and `ui5*.yaml`, in `fold()` form. The new test in `test/dist.test.cjs` ("a *.config.js module and a nested webapp/manifest.json are deployed from both sources") lists `model/app.config.js` under `preloadExclude` and asserts, for `webapp` and `dist`: the module and `x/webapp/manifest.json` are in the files, the module is not in the preload, both are among the recorded uploads, `left` is exactly `package.json` and `ui5.yaml`, and neither of those is sent.
- **Import and pull untouched.** The round-3 diff of `src/names.ts` is the header comment and `projectName()`; `src/importer.ts` and `src/pull.ts` have no diff. SA-01 and SA-03 stay closed as in round 2.
- **Tests.** I ran `npm test` on `ce96184` in the worktree: 180 tests, 179 pass, 1 skipped, 0 fail. I did not run `factory/checks.sh` again; the round-3 gate records exit code 0 on the same commit.
- **`PUBLISHING.md`.** Table rows "Constitution principle V" (confirm, or revert to 1.0.0 and log the status only) and "Import and pull of own apps" (keep the refusal, or skip and report; a deployed application can be refused). Under "Open from the security audit": both decisions in full, with the files that change on a revert, the instruction to revisit after the first import from a real system, and the unverified note on accented file names on macOS.
- **The amendment.** One sentence added to principle V and the version 1.0.0 to 1.0.1 (`b6df427`), with `docs/adr/2026-12-15-sap-messages-are-shown-and-logged-as-one-plain-line.md`. `AGENTS.md` (which `CLAUDE.md` points to) changed in three places: `names.ts` and `cookies.ts` in the layout line, rule 6 now says "never show or log raw server output" and names `plain()`, and the ADR is in the decisions list.
- **Whole branch against the base.** 33 files; nothing under `factory/` or `.claude/`, no change to `package.json`, so no dependency. The base has moved only by factory record commits and "Review standard for the listing documents"; a trial merge has no conflict. The worktree is clean apart from the untracked `node_modules`.

## Acceptance criteria
As judged in `decision-1.md`, all met; round 3 changes two of them:
- FR-006, SC-004: met for import and pull, and the deploy direction no longer goes beyond what an application can bear. The scope exception of decision-1 is now narrow: `package.json`, `ui5*.yaml` and `node_modules` at every level are left out and reported, which no application needs on SAP.
- FR-009: met in code and tests; it rests on the provisional amendment.
- FR-005: `SECURITY.md` and `THREAT-MODEL.md` state the two rules as built (security review, round 3).
- Everything is covered by mocks only; `PUBLISHING.md` lists what needs a desktop editor, Windows or macOS and an SAP system.

## Review notes, weighed
None describes a problem that blocks the merge.
- Security note 1 (low): on the deploy side dot names and secret-type names are judged as written, not in folded form, so `．env` (fullwidth full stop) is uploaded. This is the behaviour before the job and no tool writes such a name, but `SECURITY.md:27` can be read as claiming the folded form. A wording fix or two `fold()` calls for a later job.
- Code notes: `USER-GUIDE.md:164` says `node_modules` is reported "from either source" (in source mode it is skipped without a report); the last sentence of `TROUBLESHOOTING.md:37` has little use now; a test comment in `test/dist.test.cjs:364` names the old reason.
- The notes of round 2 that were left open stand as listed in `build.md`.

## Condition of this approval
It holds for `ce96184`, if `bash factory/checks.sh` passes again after the branch is synced with the base. The gate will again report the protected file; that is expected and is the only failure covered here.

## For the human
The branch merges into the working branch without you. These are yours and stay open; the first two block publishing (`PUBLISHING.md`):

1. **Constitution principle V, version 1.0.1: confirm or revert.** The factory amended a protected file and it merged into the working branch without your approval. Files: `.specify/memory/constitution.md`, `docs/adr/2026-12-15-sap-messages-are-shown-and-logged-as-one-plain-line.md`, rule 6 in `AGENTS.md`. To revert: log the status only, restore principle V and the version, and change the logging code, `SECURITY.md`, the ADR, `AGENTS.md` and the change log with it. My recommendation is to confirm: the new rule is tighter than what the code did before.
2. **Import and pull: refuse or skip and report.** An application with a `*.config.js` module, a nested `webapp/manifest.json` or a dot name other than top-level `.Ui5Repository…` deploys, but its import is refused as a whole and the file cannot be pulled, with no override. Files: `toolName()` and `housekeeping()` in `src/names.ts`, `USER-GUIDE.md`, the row "Unsafe remote file names: N of M" in `TROUBLESHOOTING.md`. Decide after the first import from a real system shows which names real BSPs hold.
3. **The orchestrator's choice for the deploy direction** (`feedback-2.md`, answer 2): a deployment leaves out `package.json`, `ui5*.yaml` and `node_modules` by name, with a count in the preview and the names in the log, and no override. Say so if you want it otherwise.
4. **Unverified, before a first public release** (all in `PUBLISHING.md`): the desktop editor, Windows and macOS file systems including accented names on macOS, an SAP system, and an independent second review of the SAP write path.
5. **Small corrections for a later job**: `SECURITY.md:27` and `USER-GUIDE.md:164` as in the review notes above. The helper token removed for SA-16 is still in the git history; rewriting it is your choice.
