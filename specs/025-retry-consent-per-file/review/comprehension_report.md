# Goldfish Review Report · Stage 6 (Comprehension)

**Target:** `specs/025-retry-consent-per-file/spec.md` (FeatureRange lines 1-215, DetailedRange lines 216-433 at review time)

## Reviewer Status

| Reviewer        | Status    | Raw report                | Counts (B / M / N) |
| --------------- | --------- | ------------------------- | ------------------ |
| `comprehension` | completed | `raw/s6-comprehension.md` | 0 / 6 / 8          |

Verdict: paraphrasable end to end, so no Blocker; the Goals' rules are not the rules applied, several central terms are undefined, and some requirements contradict the pseudocode. The reviewer read only the persona file and the target.

## Paraphrase (verbatim from the reviewer)

### What this proposes

A user confirmed overwriting files that had changed on SAP, and that deployment was then cancelled. When the user continues it, the retry should overwrite a confirmed file only while things still match what the user saw. SAP must still hold the version shown at the confirmation (`before`, or absence), and the local project must still produce the version that was to be written (`intended`). Every new history entry therefore records `approved: { path: { before, intended } }`. On a retry, a pure `consent()` function sorts each approved file into one of three groups. A file is "held" (still OK, re-counted in the "Overwrite N files?" question and carried into the next entry) or "changed" (the local file differs from `intended`, or the entry is a 0.3.4 legacy entry). Otherwise it is left to the planner. The plan then compares every approved file with its approved `before` value instead of the old baseline, so any change on SAP since the confirmation becomes a conflict. This includes a colleague restoring the baseline. A "changed" file is a conflict unless SAP already holds the project's version. An approved `Component-preload.js` is never moved from conflicts to "replaced". A retry that hits such a conflict stops before any transport request question, request creation or write. It shows a new message saying that confirmed files changed "on SAP or in your project". It also applies to retries without a baseline (OD-1 a). The work comes in six phases: extract two helpers from `planStage` (no behaviour change), add failing tests, change the core, change the deploy flow, update the docs and ADR, then run the gate.

### How the existing system works, per this document

A deployment compares the project's built files with SAP's current digests ("inventory") and with a baseline, which is the digests from the last deployment. A file that SAP changed since the baseline, and that differs from the project, is a conflict. A conflict blocks the normal run but can be overwritten after confirmation in a "Full" run. If a Full run is cancelled, its history entry records per confirmed file only SAP's digest at the time (`Entry.overwrites`). **Continue Deployment** then filters those approvals with `unchangedSince()`, keeping only the ones SAP still matches, and overlays them on the baseline through `confirmed()`. Any other approved file falls back to the baseline. So a file a colleague put back to the baseline value B looks unchanged and is overwritten with no conflict. A local edit after the confirmation is uploaded under the old consent. A "generated preload exception" in `plan()` moves a conflicting `Component-preload.js` to "replaced" when another source matches the project and differs from the baseline. A run's own earlier uploads can trigger it, so a preload that a colleague changed again can be replaced silently. Planning already sends one read-only ADT transport check before the plan exists.

## Prioritized Findings (Blockers -> Major -> Nits)

IDs (F..) refer to [consolidated_review_report.md](consolidated_review_report.md).

### F05 · The Goals' three-rule classification is not the rule set built - Severity: Major

- **Reviewer Lens:** `comprehension` (#1)
- **Affected Scope:** Goals (lines 23-26); FR-002; Proposed Architecture §2; Story 2 scenario 2; Edge Cases "Files not in the project"
- **Discrepancy Description**: Rule 3 says anything else blocks, yet a local change SAP already holds and an `intended: null` file do not block; the pseudocode classifies only into `held`/`changed` and leaves rules 1 and 3 to `plan()`.
- **Rationale & Recommendation**: Restate the Goals as the rules built and say which part `consent()` computes and which `plan()` decides.

### F08 · "Generated preload exception" and `replaced` are never explained - Severity: Major

- **Reviewer Lens:** `comprehension` (#2)
- **Affected Scope:** Problem Statement line 16; Goals; FR-005; Story 3; Phase 3 step 3
- **Discrepancy Description**: A defect, a requirement, a story and a test depend on a rule described only by a quoted condition fragment.
- **Rationale & Recommendation**: Define the rule and the `replaced` list, or link the ADR.

### F06 · FR-004 contradicts the pseudocode for legacy files absent locally - Severity: Major

- **Reviewer Lens:** `comprehension` (#3)
- **Affected Scope:** FR-004; Proposed Architecture §2; FR-002
- **Discrepancy Description**: FR-004 makes every legacy path a conflict when SAP differs from the project; the pseudocode marks a legacy path only when it is in the project.
- **Rationale & Recommendation**: Limit FR-004 to legacy paths present in the project.

### F07 · "Blocked" is never defined; the flowchart implies any conflict blocks - Severity: Major

- **Reviewer Lens:** `comprehension` (#4)
- **Affected Scope:** Proposed Architecture §5; mermaid; FR-006; FR-007
- **Discrepancy Description**: The reader cannot tell when a plan is blocked, which mode a retry plans under, or where `needsFull` fits.
- **Rationale & Recommendation**: State the blocking condition and the retry's mode; add the "conflicts, none approved" edge.

### F01 (part) · A test hard-codes "2 files" on an unstated assumption - Severity: Major (merged into Blocker F01)

- **Reviewer Lens:** `comprehension` (#5)
- **Affected Scope:** Test Plan, live row "a local change of a confirmed file blocks …"
- **Discrepancy Description**: The count assumes the generated preload contains `manifest.json`; nothing states it.
- **Rationale & Recommendation**: State that the fixture's build bundles `manifest.json`.

### F09 · Undefined project vocabulary - Severity: Major

- **Reviewer Lens:** `comprehension` (#6, #14)
- **Affected Scope:** throughout; Test Plan harness shorthand
- **Discrepancy Description**: Modes, baseline, direct mode, inventory, history entry/journal, `digest()` vs `hash()`, factory gate, review IDs, pinned entry and the test helpers are used without definition.
- **Rationale & Recommendation**: Add a short glossary and one line on the test helpers.

### F04 (part) · `Consent.changed` is described as unconditional - Severity: Nit

- **Reviewer Lens:** `comprehension` (#7)
- **Affected Scope:** Key Entities
- **Discrepancy Description**: "Cannot hold whatever SAP holds" contradicts Story 2 scenario 2.
- **Rationale & Recommendation**: Reword.

### F03 (part) · The `l === null` comment hides that `intended: null` files become held - Severity: Nit

- **Reviewer Lens:** `comprehension` (#8)
- **Affected Scope:** Proposed Architecture §2
- **Discrepancy Description**: An approval with non-null `intended` whose file was deleted locally is silently dropped.
- **Rationale & Recommendation**: Spell out both sub-cases and whether the drop is intended.

### F52 · Null in the `before` overlay is explained only in the architecture - Severity: Nit

- **Reviewer Lens:** `comprehension` (#9)
- **Affected Scope:** Phase 3 step 2; `Consent.before: Overwrites`
- **Discrepancy Description**: `Overwrites` is never shown; Phase 3 does not say `null` deletes the entry.
- **Rationale & Recommendation**: Give the type and the `null` handling in Phase 3.

### F53 · Phase 4 step 8 is garbled - Severity: Nit

- **Reviewer Lens:** `comprehension` (#10)
- **Affected Scope:** Phase 4 step 8
- **Discrepancy Description**: "destructure `consent` is not needed (read `y.consent`)"; `y` is not introduced.
- **Rationale & Recommendation**: Rewrite as a plain instruction.

### F24 (part) · Three line-count thresholds without explanation - Severity: Nit

- **Reviewer Lens:** `comprehension` (#11)
- **Affected Scope:** SC-004; Phase 1 step 4; Phase 4 step 9
- **Discrepancy Description**: 110, 115 and "within 15 lines of the cap" appear without saying which is the criterion.
- **Rationale & Recommendation**: Explain the cap, the meaning of `lengths.cjs N`, and the criterion.

### F54 (part) · Probe location is a placeholder - Severity: Nit

- **Reviewer Lens:** `comprehension` (#12)
- **Affected Scope:** Phase 6; SC-002; SC-004
- **Discrepancy Description**: `<probes>` is never explained.
- **Rationale & Recommendation**: Say where the owner's scripts live.

### F28 (part) · An existing guard test's name describes the removed behaviour - Severity: Nit

- **Reviewer Lens:** `comprehension` (#13)
- **Affected Scope:** SC-003; Guards
- **Discrepancy Description**: The title describes the deleted `unchangedSince` filter.
- **Rationale & Recommendation**: Note why it still holds or rename it.
