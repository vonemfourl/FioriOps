# Stage 6 – Comprehension Test (Comprehension Goldfish, Mode: REVIEW)

Target: `specs/025-retry-consent-per-file/spec.md`. FeatureRange lines 1-215, DetailedRange lines 216-433. No context read; only the persona file and the target.

**Verdict:** Paraphrasable end to end, so no Blocker. However, the Goals' "three rules" are not the rules the mechanism actually applies. The terms the design relies on most ("preload exception", "replaced", "blocked", "direct mode", "inventory") are never defined. Some requirements (FR-004, `Consent.changed`) contradict the pseudocode. Counts: 0 Blocker, 6 Major, 8 Nit.

## What this proposes

A user confirmed overwriting files that had changed on SAP, and that deployment was then cancelled. When the user continues it, the retry should overwrite a confirmed file only while things still match what the user saw. SAP must still hold the version shown at the confirmation (`before`, or absence), and the local project must still produce the version that was to be written (`intended`). Every new history entry therefore records `approved: { path: { before, intended } }`. On a retry, a pure `consent()` function sorts each approved file into one of three groups. A file is "held" (still OK, re-counted in the "Overwrite N files?" question and carried into the next entry) or "changed" (the local file differs from `intended`, or the entry is a 0.3.4 legacy entry). Otherwise it is left to the planner. The plan then compares every approved file with its approved `before` value instead of the old baseline, so any change on SAP since the confirmation becomes a conflict. This includes a colleague restoring the baseline. A "changed" file is a conflict unless SAP already holds the project's version. An approved `Component-preload.js` is never moved from conflicts to "replaced". A retry that hits such a conflict stops before any transport request question, request creation or write. It shows a new message saying that confirmed files changed "on SAP or in your project". It also applies to retries without a baseline (OD-1 a). The work comes in six phases: extract two helpers from `planStage` (no behaviour change), add failing tests, change the core, change the deploy flow, update the docs and ADR, then run the gate.

## How the existing system works, per this document

A deployment compares the project's built files with SAP's current digests ("inventory") and with a baseline, which is the digests from the last deployment. A file that SAP changed since the baseline, and that differs from the project, is a conflict. A conflict blocks the normal run but can be overwritten after confirmation in a "Full" run. If a Full run is cancelled, its history entry records per confirmed file only SAP's digest at the time (`Entry.overwrites`). **Continue Deployment** then filters those approvals with `unchangedSince()`, keeping only the ones SAP still matches, and overlays them on the baseline through `confirmed()`. Any other approved file falls back to the baseline. So a file a colleague put back to the baseline value B looks unchanged and is overwritten with no conflict. A local edit after the confirmation is uploaded under the old consent. A "generated preload exception" in `plan()` moves a conflicting `Component-preload.js` to "replaced" when another source matches the project and differs from the baseline. A run's own earlier uploads can trigger it, so a preload that a colleague changed again can be replaced silently. Planning already sends one read-only ADT transport check before the plan exists.

## Findings

### 1. The Goals' three-rule classification is not the rule set actually built
- **Severity:** Major
- **Affected Scope:** Goals (lines 23-26); FR-002 (line 79); Proposed Architecture §2 (lines 113-121); Story 2 scenario 2 (line 55); Edge Cases "Files not in the project" (line 68).
- **Problem:** Goals rule 3 says "Anything else (… the project's file changed): a conflict that blocks the retry", and FR-002 says every approved path is classified "with the three rules of the Goals before `plan()` runs". The pseudocode classifies only into `held` and `changed`. Rule 1 ("already written") and rule 3 ("conflict") are left to `plan()` through the overlay. At least two cases contradict rule 3 as written: a local change that SAP already holds does not block (Story 2.2), and a file deleted locally with `intended: null` is held (Edge Cases). A reader who learns the Goals list learns the wrong rules. Only by working through the pseudocode and the test matrix can the reader rebuild the real behaviour.
- **Recommendation:** Restate the Goals as the rules that are actually built. One file is overwritten only if SAP holds `before` and the project holds `intended`. Nothing is written if SAP already holds the project's version or the file is absent locally (deleted-file rule). Everything else is a conflict. Then say explicitly that `consent()` only computes `before`/`changed`/`held` and that `plan()` produces the conflicts.

### 2. "Generated preload exception" and the "replaced" category are never explained
- **Severity:** Major
- **Affected Scope:** Problem Statement line 16 ("another source equals the project's and differs from the baseline"); Goals line 23; FR-005; Story 3; Phase 3 step 3; Test Plan last core row.
- **Problem:** The spec's third defect, FR-005, Story 3 and a test row all depend on this exception. The only description is a quoted condition fragment. It never says what the exception is for, what "another source" means, what `replaced` means as a plan outcome (overwritten without asking? counted in the question?) or how it relates to `full`. From line 16 alone the reader cannot tell why a run's own uploads "make … true".
- **Recommendation:** Add two or three sentences, or link the ADR `2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md` at line 16, defining the exception and the `replaced` list.

### 3. FR-004 contradicts the pseudocode for legacy and locally absent files
- **Severity:** Major
- **Affected Scope:** FR-004 (line 81: "every path of a legacy `overwrites` record, MUST be a conflict whenever SAP's digest differs from the project's"); Architecture §2 (line 121: "if local has n → changed"); FR-002 ("a path absent from the project is never forced into review").
- **Problem:** FR-004 says every legacy path is a conflict when SAP differs from the project. The pseudocode marks a legacy path `changed` only when the local project has it. A legacy path that is absent locally is only overlaid. The two texts give different answers, and the reader cannot tell which is normative.
- **Recommendation:** Limit FR-004 to "every legacy path present in the project", in line with FR-002 and the pseudocode.

### 4. "Blocked" is never defined, and the flowchart implies that any conflict blocks
- **Severity:** Major
- **Affected Scope:** Proposed Architecture §5 ("`run()` already returns before `upload()` when `blocked`"); mermaid edges `P -->|conflicts with approved paths| B` and `P -->|no conflicts| W`; FR-006; FR-007 ("plus conflicts and replaced files as today").
- **Problem:** The spec never says when a plan is `blocked`. From the diagram it is any conflict, but FR-007 counts conflicts in the overwrite question, which implies that Full proceeds with conflicts. `blockedText` also has a third branch, `needsFull` / "no deployment record", that the reader cannot place. The reader cannot tell whether a retry runs as Full (conflicts confirmed again) or as a normal run (conflicts block). This is central to "the retry is blocked" in every Story.
- **Recommendation:** State the blocking condition (for example "a non-Full run with any conflict, or `needsFull`") and which mode a Continue Deployment plans under. Add the "conflicts, none approved → current warning" edge to the diagram.

### 5. A test hard-codes "2 files" on the unstated assumption that editing `manifest.json` changes the preload
- **Severity:** Major
- **Affected Scope:** Test Plan, `test/live.test.cjs` "live: a local change of a confirmed file blocks Continue Deployment" (line 420: "2 files … (`manifest.json` and the rebuilt preload)").
- **Problem:** The exact warning depends on the generated `Component-preload.js` containing `manifest.json`, so that the preload's digest differs from `intended`. Nothing in the document states or justifies this. Story 2.3 talks only about "a project file that was not approved" altering the preload. If the fixture's preload does not embed `manifest.json`, the expected count is 1.
- **Recommendation:** State in the set-up that the fixture's build bundles `manifest.json` into `Component-preload.js`, or reference where that is shown.

### 6. Undefined project vocabulary used as if already known
- **Severity:** Major (taken together; each term alone would be a Nit)
- **Affected Scope:** throughout.
- **Problem:** The following project terms are used without a definition or link:
  - "Full", "Incremental", "Preview", "Use SAP Version as Baseline", "Changes to Deploy", "Simulation" (modes and views; FR-008, Story 1).
  - "baseline" and "direct mode" (line 69 links an ADR only by file name, with no one-line summary).
  - "inventory" (FR-002, Edge Cases).
  - "history entry", "journal" (`newJournal`, "Older journals").
  - `digest()` vs `hash()` (Edge Cases: CRLF-insensitive vs raw is explained only in passing).
  - "the factory gate" / `factory/lengths.cjs 115` (what the argument means).
  - finding and job IDs (R3, R5, R6, 035-B, 035-C, 050-A).
  - "pinned entry" (spec 024).
  
  None of these blocks a paraphrase on its own. Together they make the FeatureRange readable only by someone who already knows FioriOps.
- **Recommendation:** Add a short glossary after the Problem Statement covering modes, baseline/direct mode, inventory, digest vs hash, plan outcome lists (`conflicts`, `replaced`, `upload`, `deleted`, `needsFull`), and the review IDs.

### 7. `Consent.changed` is defined as "cannot hold whatever SAP holds", but a changed path does not conflict when SAP equals the project
- **Severity:** Nit
- **Affected Scope:** Key Entities line 90; Phase 3 step 3 (`c.changed.includes(name) ? actual !== digest`); Test row "local change that SAP already holds does not block".
- **Recommendation:** Reword to "paths whose approval no longer applies; they conflict unless SAP already holds the project's file".

### 8. The pseudocode comment on `l === null` obscures that `intended: null` files become `held`
- **Severity:** Nit
- **Affected Scope:** Architecture §2 lines 117-119.
- **Problem:** The comment "l === null: nothing is written, plan's deleted-file rule decides" reads as if absent-local files are never held. When `intended` is null, however, the `else if` branch makes them held, and the test at line 408 asserts exactly that. An approval whose `intended` is non-null and whose file was then deleted locally is silently dropped (neither held nor changed). The "Several retries" edge case does not mention this.
- **Recommendation:** Spell out both absent-local sub-cases and say whether the dropped one is intended.

### 9. Null in the `before` overlay is explained only in the Architecture section, not in Phase 3
- **Severity:** Nit
- **Affected Scope:** Architecture §3 ("absence deletes the path from the overlay"); Phase 3 step 2 (new `confirmed()` loop); `Consent.before: Overwrites`.
- **Problem:** The type `Overwrites` is never shown, so the reader cannot tell whether it admits `null`. Phase 3 does not say that a `null` value deletes the entry.
- **Recommendation:** Give the `Overwrites` type and state the `null` handling in Phase 3 step 2.

### 10. Phase 4 step 8 is garbled
- **Severity:** Nit
- **Affected Scope:** line 375: "and destructure `consent` is not needed (read `y.consent`)"; `y` is not introduced.
- **Recommendation:** Rewrite as a plain instruction naming the variable that holds `planStage`'s result.

### 11. Three different line-count thresholds without explanation
- **Severity:** Nit
- **Affected Scope:** SC-004 ("at most 110 lines", "within 15 lines of the cap"); Phase 1 step 4 and Phase 4 step 9 (`lengths.cjs 115`).
- **Recommendation:** Say once that the cap is 150, that `lengths.cjs N` lists functions of N lines or more, and which threshold is the acceptance criterion.

### 12. Probe location is a placeholder
- **Severity:** Nit
- **Affected Scope:** Phase 6 (`node <probes>/review-zero-rework-gate.cjs`); SC-002, SC-004.
- **Problem:** The text says the probes are "kept outside" the repository but never says where to get them. A new implementer cannot run the gate.
- **Recommendation:** Name where the owner's scripts live, or how to obtain them.

### 13. The name of an existing guard test now describes the removed behaviour
- **Severity:** Nit
- **Affected Scope:** SC-003 and Guards: "confirmed(): only what is still on SAP as it was confirmed leaves the conflicts"; Phase 3 step 2 (the test passes an ignored third argument).
- **Problem:** The test's name describes the `unchangedSince` filter that this spec deletes. A reader will assume the filter still exists.
- **Recommendation:** Note that the name describes the old semantics and why the test still holds, or accept renaming it.

### 14. Test-harness shorthand in the Test Plan is unexplained
- **Severity:** Nit
- **Affected Scope:** Flow and end-to-end table: `first()`, `puts(sap)`, `sap.external`, `ed.cancel.after = 2`, "continue with the cancel row's args", `remoteKey`, `seen`, `created`.
- **Recommendation:** Add one line naming the helper file and the meaning of `ed.cancel.after` and "the cancel row".
