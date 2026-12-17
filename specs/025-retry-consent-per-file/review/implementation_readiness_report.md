# Goldfish Review Report · Stage 9 (Implementation Readiness)

**Target:** `specs/025-retry-consent-per-file/spec.md` (lines 216-433 at review time, "Detailed Implementation Plan"; base commit `caf4d05`)

## Reviewer Status

| Reviewer                   | Status    | Raw report                           | Counts (B / M / N) | Verdict                    |
| -------------------------- | --------- | ------------------------------------ | ------------------ | -------------------------- |
| `implementation_readiness` | completed | `raw/s9-implementation_readiness.md` | 1 / 4 / 6          | Not ready                  |
| `codebase_details`         | completed | `raw/s9-codebase_details.md`         | 2 / 5 / 6          | Not ready                  |
| `style`                    | completed | `raw/s9-style.md`                    | 0 / 5 / 15         | Ready after minor revision |

Checked and found ready by the reviewers: every core-matrix row and the existing `confirmed()` and continued-Full tests hand-traced to the asserted results; no golden trace holds history data; `Bundle`, `plural`, `Plan`, `digests` exist where the plan uses them; the `UploadIn`/`WriterIn`/`JournalIn` swap is complete; the texts quoted as current are verbatim; every doc anchor exists; `unchangedSince` and `confirmed(` have no other callers.

IDs (F..) refer to [consolidated_review_report.md](consolidated_review_report.md).

## Prioritized Findings (Blockers -> Major -> Nits)

### F01 · The new loopback tests write a `manifest.json` the build rejects - Severity: Blocker

- **Reviewer Lens:** `implementation_readiness` (B1), `codebase_details` (B1)
- **Affected Scope:** Test Plan, `test/live.test.cjs` rows "a colleague's reversion …" and "a local change of a confirmed file …"
- **Discrepancy Description**: `snapshot()` requires `manifest.json["sap.app"].id` (`src/build.ts:125-131`; dist mode `:168-170`). `{"mine":1}` and `{"mine":2}` have none, so `fdm.full` fails in the build and neither test reaches the cancel. The "2 files" count also depends on the preload bundling `manifest.json`.
- **Rationale & Recommendation**: Write the fixture manifest with one extra field (keeping the id); say B is the fixture bytes; state or assert the preload fact.

### F02 · The live transport test assumes a BSP the fake SAP does not have - Severity: Blocker

- **Reviewer Lens:** `codebase_details` (B2, N4); `implementation_readiness` (M4)
- **Affected Scope:** Test Plan row "live transport: a blocked Continue Deployment creates and asks no transport request"
- **Discrepancy Description**: `sap.external()` only sets `files`; the BSP exists only after the app POST (`test/fake-sap.cjs:15,80-82,90,96,119-121`). The run becomes a create (package and description asked, empty inventory, no approvals). The command whose mode pick answers "Full" is not named, and `test/fake-sap.cjs` is outside the file boundary.
- **Rationale & Recommendation**: A verified Full into ZDEMO first, then delete the baseline, then the changes and the cancelled Full; or add a fake-SAP switch and list the file. Name the command and the full answer list.

### F17 · Phase 3 leaves the tree unbuildable - Severity: Major

- **Reviewer Lens:** `implementation_readiness` (M1), `codebase_details` (M1)
- **Affected Scope:** Phase 3 step 2
- **Discrepancy Description**: Deleting `unchangedSince` and changing `confirmed()` to two parameters breaks `src/deployment.ts:82` (TS2305) and the three-argument call (TS2554) until Phase 4.
- **Rationale & Recommendation**: Move the deletion and the signature change into Phase 4, or switch `computePlan` in the same phase.

### F03 (part) · An approved file deleted locally is dropped from the next entry - Severity: Major

- **Reviewer Lens:** `implementation_readiness` (M2)
- **Affected Scope:** Proposed Architecture §2; Phase 4 step 6; Edge Cases
- **Discrepancy Description**: `{ before: X, intended: L }` with the file now absent locally is neither `changed` nor `held`; after a second cancel the approval is lost and the next retry blocks with the generic text although SAP did not change (`src/core.ts:81-85`).
- **Rationale & Recommendation**: Carry it as held, with a matrix row and an assertion on `newJournal`'s `approved`; or document the drop.

### F19 · The legacy commands test is underspecified, with a wrong base reason - Severity: Major

- **Reviewer Lens:** `implementation_readiness` (M3), `codebase_details` (M3), `style` (M4)
- **Affected Scope:** Test Plan row "an entry from 0.3.4 with only overwrites returns to review"
- **Discrepancy Description**: The entry literal, the baseline, what "it" refers to, the command and the assertions are open. Without a baseline the base commit runs a direct comparison and ignores `overwrites` (`src/deployment.ts:1243-1246`), so it asks "Run the simulated deployment?", not "Overwrite 1 file".
- **Rationale & Recommendation**: Copy a cancelled entry and rewrite it; give the values, the answers, the baseline state and the exact assertions; correct the base reason.

### F18 · Phase 1's "verbatim" move does not compile as written - Severity: Major

- **Reviewer Lens:** `codebase_details` (M2); `implementation_readiness` (N1); `style` (N1)
- **Affected Scope:** Phase 1 steps 1-3
- **Discrepancy Description**: The moved statements use `canon`, `root`, `source`, `fresh`, which `planStage` destructures (`src/deployment.ts:1146-1160`); after the move `root` is unused in `planStage` and `noUnusedLocals` fails (TS6133).
- **Rationale & Recommendation**: Give the leading destructuring lines and remove `root` from `planStage`'s destructuring.

### F20 · The `intended: null` matrix rows contradict the shared fixture - Severity: Major

- **Reviewer Lens:** `codebase_details` (M4); `implementation_readiness` (N2)
- **Affected Scope:** Test Plan rows "a confirmed deleted-locally file …"
- **Discrepancy Description**: Whether `A.js` stays approved and what SAP holds for it are unstated; with `A.js` approved and absent on SAP, `A.js` is itself a conflict and `conflicts []` fails.
- **Rationale & Recommendation**: Approved is `{ D.js }` only; state SAP's `A.js` and the base's `D.js`.

### F21 · `AGENTS.md` is outside the file boundary - Severity: Major

- **Reviewer Lens:** `codebase_details` (M5)
- **Affected Scope:** Target Scope; Phase 5
- **Discrepancy Description**: `AGENTS.md:48-60` repeats `CLAUDE.md`'s Decisions list.
- **Rationale & Recommendation**: Add it to Modified with the same line.

### F22 · CHANGELOG claims every changed preload is protected - Severity: Major

- **Reviewer Lens:** `style` (M1)
- **Affected Scope:** Phase 5, CHANGELOG
- **Discrepancy Description**: Only approved preloads are (Non-Goals; FR-005).
- **Rationale & Recommendation**: "A generated `Component-preload.js` you confirmed to overwrite …".

### F23 · CHANGELOG says all 0.3.4 cancelled deployments return to review - Severity: Major

- **Reviewer Lens:** `style` (M2)
- **Affected Scope:** Phase 5, CHANGELOG
- **Discrepancy Description**: Only entries with approvals, and not files SAP already holds as the project has them.
- **Rationale & Recommendation**: Narrow the sentence.

### F24 · The phase length gates contradict SC-004 - Severity: Major

- **Reviewer Lens:** `style` (M3)
- **Affected Scope:** Phase 1 step 4; Phase 4 step 9; SC-004
- **Discrepancy Description**: The phases accept up to 115 lines, SC-004 rejects more than 110.
- **Rationale & Recommendation**: One number in both places.

### F25 · Flow-table cells mix set-up, steps and assertions - Severity: Major

- **Reviewer Lens:** `style` (M5)
- **Affected Scope:** Test Plan, flow and end-to-end table
- **Discrepancy Description**: "Asserts" cells of 600-1,000 characters start with set-up; hard to execute and easy to misread.
- **Rationale & Recommendation**: One subsection per test with Set-up, Steps, Asserts; keep the table as an index.

### F53 · Garbled sentence in Phase 4 step 8 - Severity: Nit

- **Reviewer Lens:** `implementation_readiness` (N3), `codebase_details` (N3), `style` (N3)
- **Affected Scope:** Phase 4 step 8
- **Discrepancy Description**: "and destructure `consent` is not needed (read `y.consent`)".
- **Rationale & Recommendation**: Rewrite; optionally say `previewEnd` keeps its texts on purpose.

### F55 · "Re-verify after spec 024" gives no fallback - Severity: Nit

- **Reviewer Lens:** `implementation_readiness` (N4)
- **Affected Scope:** Phase 4 heading
- **Discrepancy Description**: What to do if `last` is not the pinned entry when the job starts.
- **Rationale & Recommendation**: State the precondition as a gate or say today's `last` is acceptable.

### F54, F56 · Job folder and probe placeholders; `specs/README.md` row placement - Severity: Nit

- **Reviewer Lens:** `implementation_readiness` (N5); `codebase_details` (N6); `style` (N15)
- **Affected Scope:** Phase 5; Phase 6
- **Discrepancy Description**: `factory/jobs/<job>/` and `<probes>` are placeholders; the README ends at row 023.
- **Rationale & Recommendation**: Name `factory/jobs/025-retry-consent-per-file/`; say where the row goes in either state.

### F57 · Phase 2 tests reference `digests` and `h` without saying where they come from - Severity: Nit

- **Reviewer Lens:** `implementation_readiness` (N6); `style` (N14)
- **Affected Scope:** Test Plan fixture line
- **Discrepancy Description**: Compressed notation; `h` used before defined; "preload" shorthand; "the cancel row's args" defined only in spec 024.
- **Rationale & Recommendation**: A fixture code block with imports; name the retry call.

### F58 · Row 14's base failure contradicts the sentence below; the column is redundant - Severity: Nit

- **Reviewer Lens:** `codebase_details` (N1); `style` (N13)
- **Affected Scope:** Test Plan engine matrix
- **Discrepancy Description**: 13 of 14 cells say `consent` is not a function; row 14 says `replaced`, while the text says every row throws.
- **Rationale & Recommendation**: Drop the column; keep one sentence plus a base-behaviour note.

### F59 · "If unused" hedges a checkable fact - Severity: Nit

- **Reviewer Lens:** `codebase_details` (N2); `style` (N2)
- **Affected Scope:** Phase 4 step 2
- **Discrepancy Description**: `Overwrites` stays used by `Entry.overwrites`.
- **Rationale & Recommendation**: "Drop `unchangedSince`; keep `Overwrites`."

### F60 · Two flow tests do not name their command - Severity: Nit

- **Reviewer Lens:** `codebase_details` (N4)
- **Affected Scope:** Test Plan flow rows
- **Discrepancy Description**: The answer "Full" is asked only by `fdm.deploy` with a root argument (`src/flow.ts:81-86`).
- **Rationale & Recommendation**: Name `fdm.deploy` and `fdm.retry` with their arguments.

### F61 · The TROUBLESHOOTING row has no section; its verb differs - Severity: Nit

- **Reviewer Lens:** `codebase_details` (N5); `style` (N12)
- **Affected Scope:** Phase 5
- **Discrepancy Description**: `TROUBLESHOOTING.md` has several sections; the warning says "choose Full", the row "run Full".
- **Rationale & Recommendation**: "## Deployment"; "choose **Full**".

### F62 · Target Scope leaves out a USER-GUIDE edit - Severity: Nit

- **Reviewer Lens:** `style` (N5)
- **Affected Scope:** Target Scope
- **Discrepancy Description**: Phase 5 also edits the bullet at `USER-GUIDE.md:59`.
- **Rationale & Recommendation**: Add it.

### F63 · The traces rationale is wrong as stated - Severity: Nit

- **Reviewer Lens:** `style` (N6)
- **Affected Scope:** Target Scope, "Not touched"
- **Discrepancy Description**: The new warning also appears in an existing test (which writes no trace).
- **Rationale & Recommendation**: "No traced flow continues a run with approvals."

### F64 · Two different `confirmed()` arities - Severity: Nit

- **Reviewer Lens:** `style` (N7)
- **Affected Scope:** Proposed Architecture §3-4; Phase 3 step 2
- **Discrepancy Description**: Three arguments in the architecture, two in the plan.
- **Rationale & Recommendation**: Drop the third argument in the architecture.

### F65 · Phase 4 step 9 does not list `chooseWriter` - Severity: Nit

- **Reviewer Lens:** `style` (N8)
- **Affected Scope:** Phase 4 step 9
- **Discrepancy Description**: Step 5 edits `chooseWriter` (96 lines).
- **Rationale & Recommendation**: Add it and the new functions.

### F66 · The ADR's Rejected list skips alternatives 2 and 5 - Severity: Nit

- **Reviewer Lens:** `style` (N9)
- **Affected Scope:** Phase 5, ADR
- **Discrepancy Description**: No reason for leaving them out.
- **Rationale & Recommendation**: List them all or say why not.

### F67 · "(also back to the earlier version)" is ambiguous - Severity: Nit

- **Reviewer Lens:** `style` (N10)
- **Affected Scope:** Phase 5, CHANGELOG and USER-GUIDE
- **Discrepancy Description**: "also" means "including"; the two texts use different articles.
- **Rationale & Recommendation**: "(even back to the version it had before)" in both.

### F68 · The USER-GUIDE sentence is too broad - Severity: Nit

- **Reviewer Lens:** `style` (N11)
- **Affected Scope:** Phase 5, USER-GUIDE
- **Discrepancy Description**: Nothing blocks when SAP already holds the project's file.
- **Rationale & Recommendation**: Add "and SAP does not already hold your file".

### F69 · The amended ADRs get no "amended by" note - Severity: Nit

- **Reviewer Lens:** `codebase_details` (notes for the Elephant)
- **Affected Scope:** Phase 5; Target Scope
- **Discrepancy Description**: The precedent `docs/adr/2026-12-15-retry-without-a-baseline-…:8` carries such a note.
- **Rationale & Recommendation**: Add the notes and list the two ADRs in the Target Scope.
