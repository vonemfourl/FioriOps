# Goldfish Review Report · Stage 5 (Zoom Out)

**Target:** `specs/025-retry-consent-per-file/spec.md` (lines 1-433 at review time, base commit `caf4d05`)

## Reviewer Status

| Reviewer             | Status    | Raw report                     | Counts (B / M / N) |
| -------------------- | --------- | ------------------------------ | ------------------ |
| `zoom_out`           | completed | `raw/s5-zoom_out.md`           | 0 / 1 / 7          |
| `inventive_catalyst` | completed | `raw/s5-inventive_catalyst.md` | 0 / 1 / 2          |

Verdicts: zoom_out "Pass with changes": the spec fixes the root cause (it deletes the `unchangedSince` filter and overlays every approved `before`) and keeps the layers right; one simplification removes the second conflict rule. inventive_catalyst: the core design is balanced (Alternatives 1 and 2 turn down a compromise), with three smaller false compromises, all advisory.

Reuse searches (zoom_out): `consent()` has no equivalent besides `unchangedSince`; `blockedText()` comes from the inline text of `run()`, with a near-duplicate in `previewEnd()`; `resolveBundle()` and `computePlan()` are required by the 150-line rule.

IDs (F..) refer to [consolidated_review_report.md](consolidated_review_report.md).

## Prioritized Findings (Blockers -> Major -> Nits)

### F04 · A second conflict rule in `plan()` can be replaced by the overlay - Severity: Major

- **Reviewer Lens:** `zoom_out` (M1, N2)
- **Affected Scope:** Proposed Architecture §3; Phase 3 step 3; Key Entities `Consent`; Phase 3 step 1 (`NO_CONSENT`)
- **Discrepancy Description**: The spec argues twice for `plan()`'s single rule (Alternatives 1 and 2) and then adds a fork for `changed` paths (`actual !== digest`). `NO_CONSENT` is a frozen constant with a cast that exists only as a default.
- **Rationale & Recommendation**: Put the project's current digest into the overlay for changed and legacy paths; the existing rule becomes `actual !== l`. `Consent` shrinks, `NO_CONSENT` goes, and `plan()`'s new parameter carries only the preload guard of FR-005.

### F11 · Consent for a generated preload depends on a byte-deterministic build - Severity: Major

- **Reviewer Lens:** `inventive_catalyst` (F1)
- **Affected Scope:** Risks & Mitigations row 2; Assumptions; Proposed Architecture §2
- **Discrepancy Description**: `intended` is the output digest of the build, which a retry rebuilds. The mitigation (the repository's fixtures build deterministically) says nothing about user projects with timestamps, other tooling versions or unstable minifiers; such users can never continue a run that approved the preload.
- **Rationale & Recommendation**: Fingerprint the preload's inputs, or keep the cancelled run's built bytes; at the least state the risk honestly and add a TROUBLESHOOTING row.

### F26 · `plan()` is accumulating positional parameters - Severity: Nit

- **Reviewer Lens:** `zoom_out` (N1)
- **Affected Scope:** Proposed Architecture §3; Phase 3 step 3
- **Discrepancy Description**: Spec 029 appends a seventh positional parameter and passes `undefined` for this spec's slot.
- **Rationale & Recommendation**: Use one options argument, or record that 029 relies on the order.

### F27 · `blockedText()` extracts half of a pair; `consent` names a function and a value - Severity: Nit

- **Reviewer Lens:** `zoom_out` (N3)
- **Affected Scope:** Phase 4 steps 3-8
- **Discrepancy Description**: The sibling text in `previewEnd()` stays inline; the destructured `consent` shadows the imported function.
- **Rationale & Recommendation**: Move both texts or say why the preview's stays; name the value differently.

### F28 · The existing `confirmed()` test keeps a dead argument and an outdated title - Severity: Nit

- **Reviewer Lens:** `zoom_out` (N4)
- **Affected Scope:** Phase 3 step 2; SC-003
- **Discrepancy Description**: The hand check is right, but the ignored third argument and the title describing the deleted filter mislead the next reader.
- **Rationale & Recommendation**: Drop the argument and retitle; assertions unchanged.

### F29 · The held branch of OD-1 (a) has no scenario - Severity: Nit

- **Reviewer Lens:** `zoom_out` (N5)
- **Affected Scope:** OD-1; FR-007; Test Plan
- **Discrepancy Description**: Under OD-1 (a) a direct-mode retry whose approvals hold asks "Overwrite N files …" instead of "Deploy N files …"/"Run the simulated deployment?"; only the blocked branch is tested.
- **Rationale & Recommendation**: Add one scenario and one Simulation test.

### F30 · The **Continue Deployment** row text becomes inaccurate - Severity: Nit

- **Reviewer Lens:** `zoom_out` (N6)
- **Affected Scope:** Phase 5 (`src/local.ts` row left to spec 026)
- **Discrepancy Description**: "continues with your current files" is wrong once a local edit of an approved file blocks, if 025 ships without 026.
- **Rationale & Recommendation**: State that 025 and 026 ship together, or adjust the text.

### F31 · Altitude: verbatim bodies in the plan - Severity: Nit

- **Reviewer Lens:** `zoom_out` (N7, first part)
- **Affected Scope:** Phases 3-4
- **Discrepancy Description**: Verbatim bodies of `computePlan`, `newJournal`'s property and `blockedText`; house convention (sibling specs do the same), not a defect.
- **Rationale & Recommendation**: None required.

### F14 · The probe discussion is repeated three times - Severity: Nit (raised as Major by stage 7 style)

- **Reviewer Lens:** `zoom_out` (N7, second part)
- **Affected Scope:** SC-002; OD-3; Source Traceability rows 035-C.1-035-C.7
- **Discrepancy Description**: The probe's filter and `TypeError` story is told in three places.
- **Rationale & Recommendation**: State it once in OD-3 and point to it.

### F32 · A local-only change could reuse the existing count question - Severity: Nit

- **Reviewer Lens:** `inventive_catalyst` (F2)
- **Affected Scope:** Alternative 4; Risks row 1; OD-2
- **Discrepancy Description**: When only the project changed and SAP still holds `before`, the content destroyed is what the user already agreed to overwrite; a count-only question carries as much as the first one did.
- **Rationale & Recommendation**: Add as OD-2 (c); the default (block) stays unless the owner changes it.

### F33 · `cs.changed` is computed and discarded, so rows name the wrong side - Severity: Nit

- **Reviewer Lens:** `inventive_catalyst` (F3)
- **Affected Scope:** Risks row 3; `planRows`
- **Discrepancy Description**: The cause of each blocked path is known one call before `plan()` but lost; the rows say "changed on SAP" for a project-side change.
- **Rationale & Recommendation**: Pass the cause to the rows, or record that 050-A must take the approvals as input.
