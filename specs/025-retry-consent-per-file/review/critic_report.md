# Goldfish Review Report · Stage 7 (Critic)

**Target:** `specs/025-retry-consent-per-file/spec.md` (lines 1-215 at review time, base commit `caf4d05`)

## Reviewer Status

| Reviewer        | Status    | Raw report                | Counts (B / M / N) | Verdict           |
| --------------- | --------- | ------------------------- | ------------------ | ----------------- |
| `design_critic` | completed | `raw/s7-design_critic.md` | 0 / 3 / 4          | Needs revision    |
| `structural`    | completed | `raw/s7-structural.md`    | 0 / 1 / 12         | Pass with changes |
| `style`         | completed | `raw/s7-style.md`         | 0 / 6 / 12         | Revise            |

Checked and confirmed by the reviewers (no finding): the overlay plus `plan()`'s rule gives the stated outcomes for X→B, X→Y, X→absent, absent→B, X and L; the existing `confirmed()` test still passes; a retry always runs as Incremental; FR-006's planning check; all required sections present; IDs and table columns consistent; traceability counts add up; code locations cited hold at `caf4d05`.

IDs (F..) refer to [consolidated_review_report.md](consolidated_review_report.md).

## Prioritized Findings (Blockers -> Major -> Nits)

### F03 · Approvals are lost after one retry, which reopens R3 and contradicts the edge cases - Severity: Major

- **Reviewer Lens:** `design_critic` (1, 2, 6)
- **Affected Scope:** Edge Cases "Several retries" and "Files not in the project"; Proposed Architecture §1-2; Alternatives Considered
- **Discrepancy Description**: A cancelled run never moves the baseline (`src/deployment.ts:record`/`deployed`). A rule-1 path (already written), an approved file deleted locally and legacy paths not in the project are neither `held` nor `changed`, so the next entry drops them. A second retry then plans them against the old baseline: a colleague's restore to B is uploaded over again (R3 one retry later); a deleted-locally file blocks although SAP did not change. No alternative weighs re-anchoring or carrying the approvals.
- **Rationale & Recommendation**: Do not drop approvals while the chain is unverified; add a two-retry scenario; add the re-anchoring alternative with a decision.

### F10 · The blocked warning undercounts when approved and unapproved conflicts mix - Severity: Major

- **Reviewer Lens:** `design_critic` (3)
- **Affected Scope:** FR-006; Story 1 scenario 1
- **Discrepancy Description**: The warning counts only approved conflicts and says nothing about others in the same plan; today's text counts all.
- **Rationale & Recommendation**: State the count rule in FR-006 and add a mixed scenario.

### F12 · Risks & Mitigations names no security implication - Severity: Major

- **Reviewer Lens:** `structural` (1); `design_critic` (5)
- **Affected Scope:** Risks & Mitigations
- **Discrepancy Description**: An approval in history allows an overwrite on SAP without a new question, yet no row covers a malformed record, approvals carried across retries, or the window between planning's read and the write (closed by `deploy()`'s `sameIndex` check and the If-Match writes, which the spec does not say it relies on).
- **Rationale & Recommendation**: Add a row: fail-closed classification, malformed records, If-Match, `sameIndex`, and what bounds a carried approval.

### F09 · Consent vocabulary drifts across near-synonyms - Severity: Major

- **Reviewer Lens:** `style` (M1)
- **Affected Scope:** Title; Problem Statement; Goals; Story 1; Key Entities; Architecture
- **Discrepancy Description**: approval, confirmation, consent, approved, confirmed and held name one thing; `Consent` is also a type; retry/Continue Deployment, entry/journal, project/local and "return to review" drift too.
- **Rationale & Recommendation**: Add a glossary and fix one word per concept.

### F05 · Goals rule 3 says "anything else" blocks; the spec makes exceptions - Severity: Major

- **Reviewer Lens:** `style` (M2)
- **Affected Scope:** Goals rule 3
- **Discrepancy Description**: Story 2 scenario 2, the `intended: null` edge case and the "035-C rule 3" traceability row contradict "anything else".
- **Rationale & Recommendation**: State the rule with its carve-outs.

### F13 · SC-001 is ambiguous - Severity: Major

- **Reviewer Lens:** `style` (M3)
- **Affected Scope:** SC-001
- **Discrepancy Description**: "pass and fail at the base commit".
- **Rationale & Recommendation**: "fails at the base commit for the reason recorded, and passes after Phase 4."

### F14 · The probe story appears three times; SC-002 argues a rejected option - Severity: Major

- **Reviewer Lens:** `style` (M4); `structural` (11)
- **Affected Scope:** SC-002; OD-3; Source Traceability rows 035-C.1-035-C.7
- **Discrepancy Description**: The same facts are written out in full in three places; a success criterion holds decision rationale.
- **Rationale & Recommendation**: Keep the measurable criterion in SC-002, the explanation once in OD-3.

### F15 · "No caller left … checked by grep at the base commit" is false at the base commit - Severity: Major

- **Reviewer Lens:** `style` (M5)
- **Affected Scope:** SC-002, third sub-bullet
- **Discrepancy Description**: At the base commit `unchangedSince` is called at `src/core.ts:152` and `src/deployment.ts:1245` and imported at `src/deployment.ts:82`.
- **Rationale & Recommendation**: Say its only callers are rewritten by this spec and `test/` does not call it.

### F16 · "Live test" can be read as a real-SAP claim - Severity: Major

- **Reviewer Lens:** `style` (M6)
- **Affected Scope:** Assumptions; Risks row 2; Source Traceability rows
- **Discrepancy Description**: `test/live.test.cjs` runs against a loopback fake SAP; constitution rule 7 requires labelling mock-only coverage.
- **Rationale & Recommendation**: Define the term once; say the mitigation is detection under mocks.

### F34 · Legacy entries of no-baseline Full runs change behaviour without a risk entry - Severity: Nit

- **Reviewer Lens:** `design_critic` (4)
- **Affected Scope:** OD-1 (a); Story 4; Alternative 6
- **Discrepancy Description**: At the base commit a direct-mode retry ignores `overwrites`; afterwards a 0.3.4 entry of a cancelled no-baseline Full blocks on almost every unwritten file.
- **Rationale & Recommendation**: Add a Risks row with "run Full once".

### F04 (part) · `Consent.changed` description broader than the behaviour - Severity: Nit

- **Reviewer Lens:** `design_critic` (7)
- **Affected Scope:** Key Entities `Consent`
- **Discrepancy Description**: "Whatever SAP holds" reads as an unconditional block.
- **Rationale & Recommendation**: Reword.

### F36 · User stories lack "Why this priority" and "Independent Test" - Severity: Nit

- **Reviewer Lens:** `structural` (2)
- **Affected Scope:** all four User Stories
- **Discrepancy Description**: Template fields missing; P1/P2 unjustified (spec 024 does the same).
- **Rationale & Recommendation**: Add one line each, or record the convention.

### F37 · Stories 3-4 have a different layout; scenarios lack When - Severity: Nit

- **Reviewer Lens:** `structural` (3, 4); `style` (N5)
- **Affected Scope:** User Stories 1-4
- **Discrepancy Description**: No "Acceptance Scenarios" label in Stories 3-4; "**Then** the same" scenarios depend on scenario 1.
- **Rationale & Recommendation**: Same label for all; state When once per story; name the outcome.

### F38 · Metadata lines render as one paragraph - Severity: Nit

- **Reviewer Lens:** `structural` (5)
- **Affected Scope:** lines 3-6
- **Discrepancy Description**: No blank line between Branch, Created, Status, Input.
- **Rationale & Recommendation**: Separate them with blank lines.

### F39 · "Goals" and "Non-Goals" are bold labels, not H3 - Severity: Nit

- **Reviewer Lens:** `structural` (6)
- **Affected Scope:** Goals & Non-Goals
- **Discrepancy Description**: They are cited as anchors but do not appear in the outline.
- **Rationale & Recommendation**: Make them H3 headings.

### F40 · The pseudocode fence has no info string - Severity: Nit

- **Reviewer Lens:** `structural` (7)
- **Affected Scope:** Proposed Architecture §2
- **Discrepancy Description**: Unlabelled fence with informal notation.
- **Rationale & Recommendation**: Label it `text`; write outcomes as assignments.

### F07 (part) · The diagram leaves out one blocked outcome - Severity: Nit

- **Reviewer Lens:** `structural` (8)
- **Affected Scope:** mermaid diagram
- **Discrepancy Description**: FR-006 has three outcomes, the diagram two; W's label includes conflicts on a no-conflict edge.
- **Rationale & Recommendation**: Add the edge; fix W's label.

### F41 · Source Traceability: empty spec ref, irregular labels and references - Severity: Nit

- **Reviewer Lens:** `structural` (9, 10); `style` (N12)
- **Affected Scope:** Source Traceability
- **Discrepancy Description**: A Covered row with "—" as spec ref; a seventh status label "(one case)"; matrix rows cited by count; FR-008 mapped to raw-text and ETag rules; "Decisions" instead of "Open Decisions"; "while auditing" as evidence.
- **Rationale & Recommendation**: Fill the ref, use the closed label set, cite rows by name or number column, remap, name reproducible checks.

### F42 · The Open Decisions list mixes a note with decisions - Severity: Nit

- **Reviewer Lens:** `structural` (12)
- **Affected Scope:** Open Decisions
- **Discrepancy Description**: The fourth bullet is a note; OD-3's recording place is unstated.
- **Rationale & Recommendation**: Make it a paragraph and name where OD-3 is recorded.

### F43 · Requirements and edge cases mix rule and rationale - Severity: Nit

- **Reviewer Lens:** `structural` (13); `style` (N8)
- **Affected Scope:** FR-002; FR-006; Edge Cases "Files not in the project"
- **Discrepancy Description**: Explanations inside MUST statements; one bullet holds three cases.
- **Rationale & Recommendation**: Split; move explanations into notes.

### F44 · The Input line repeats the Problem Statement - Severity: Nit

- **Reviewer Lens:** `style` (N1)
- **Affected Scope:** header Input
- **Discrepancy Description**: Diagnosis sentences duplicate paragraphs 1-3.
- **Rationale & Recommendation**: Keep the quote and the finding ID only.

### F45 · "Wrong for one case" undercounts the defects - Severity: Nit

- **Reviewer Lens:** `style` (N2)
- **Affected Scope:** Problem Statement ¶2
- **Discrepancy Description**: Two more gaps follow.
- **Rationale & Recommendation**: Number the gaps.

### F46 · The prompt sentence leaves out the condition - Severity: Nit

- **Reviewer Lens:** `style` (N3)
- **Affected Scope:** Problem Statement ¶2
- **Discrepancy Description**: When "Overwrite" appears is not said (`src/deployment.ts:1624-1632`).
- **Rationale & Recommendation**: Name the condition; say the reverted file is not counted.

### F08 (part) · "Preload exception" and "promoted" used before defined - Severity: Nit

- **Reviewer Lens:** `style` (N4)
- **Affected Scope:** Problem Statement ¶4; Goals; FR-005
- **Discrepancy Description**: The term comes from `plan()` and an ADR.
- **Rationale & Recommendation**: Define it at first use and link the ADR.

### F47 · Story 2 scenario 3 holds two scenarios - Severity: Nit

- **Reviewer Lens:** `style` (N6)
- **Affected Scope:** Story 2 scenario 3
- **Discrepancy Description**: The second sentence has the opposite outcome.
- **Rationale & Recommendation**: Split into scenarios 3 and 4.

### F48 · The warning text is wordy and lacks a plural form - Severity: Nit

- **Reviewer Lens:** `style` (N7)
- **Affected Scope:** Story 1 warning; FR-006
- **Discrepancy Description**: "confirmed … since that confirmation"; plural not given in the FR.
- **Rationale & Recommendation**: Shorter text; give singular and plural.

### F49 · Success criteria carry implementation estimates - Severity: Nit

- **Reviewer Lens:** `style` (N9)
- **Affected Scope:** SC-003; SC-004
- **Discrepancy Description**: Line-move estimates and parentheticals are not criteria.
- **Rationale & Recommendation**: Move them to Phase 1; point to the Test Plan.

### F50 · "Most approvals" is unmeasured - Severity: Nit

- **Reviewer Lens:** `style` (N10)
- **Affected Scope:** Alternative 6
- **Discrepancy Description**: No data supports "most".
- **Rationale & Recommendation**: State the mechanism instead.

### F51 · Filler and in-house shorthand - Severity: Nit

- **Reviewer Lens:** `style` (N11)
- **Affected Scope:** Risks row 3; OD-1 to OD-3; Key Entities `Consent`
- **Discrepancy Description**: "Recorded here as a known limit", "(default, built; …)", "cannot hold whatever SAP holds".
- **Rationale & Recommendation**: Drop or spell out.
