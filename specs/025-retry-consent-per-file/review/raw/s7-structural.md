# Stage 7 Critic: Structural Goldfish (feature-spec-standard)

Target: `specs/025-retry-consent-per-file/spec.md`, lines 1-215. Mode: REVIEW.

**Verdict: Pass with changes.** All the sections the standard requires are present, in a sensible order, and every heading level is nested correctly. One Major gap (the standard asks for security implications, and Risks & Mitigations has none) and twelve Nits, mostly where the spec departs from the Spec Kit template or is inconsistent with itself.

## Structure map (lines 1-215)

```
H1  Feature Specification: A retry overwrites only what the user approved   (1)
    metadata: Feature Branch / Created / Status / Input                     (3-6)
H2  Problem Statement                                                        (8)
H2  Goals & Non-Goals   (bold labels "Goals", "Non-Goals", no H3)            (18)
H2  User Scenarios & Testing                                                 (37)
  H3  User Story 1 (P1), H3 User Story 2 (P1), H3 User Story 3 (P2), H3 User Story 4 (P2)
  H3  Edge Cases                                                             (66)
H2  Requirements -> H3 Functional Requirements (FR-001..008), H3 Key Entities (74-92)
H2  Success Criteria (SC-001..004)                                           (93)
H2  Assumptions                                                              (104)
H2  Proposed Architecture (numbered steps, pseudocode fence, mermaid)        (109)
H2  Alternatives Considered (6)                                              (138)
H2  Risks & Mitigations (table, 5 rows)                                      (147)
H2  Open Decisions (OD-1..3 + 1 note bullet)                                 (157)
H2  Source Traceability (table, 45 rows)                                     (164)
```

Comparison with the blueprint: the feature-spec-standard asks for Problem Statement, Goals & Non-Goals, Proposed Architecture, Alternatives Considered and Risks & Mitigations. All are present under exactly those names. The Spec Kit template's mandatory sections are present too: User Scenarios & Testing, Requirements and Success Criteria. Assumptions, an optional template section, is also present. No heading level is skipped. The H2 order matches the sibling spec 024, so this is a project convention.

Checks that passed:

- The IDs run in sequence with no gaps: FR-001 to FR-008, SC-001 to SC-004, OD-1 to OD-3, Alternatives 1 to 6.
- Every row of both tables has the same number of columns. The escaped `\|` at line 185 does not break the table.
- Every code fence is closed.
- Source Traceability claims "29 covered, 1 partly covered and fixed, 5 missing and added, 9 deliberate departures (seven of them the probe's `035-C` checks) … 1 row belongs to spec 024". Recounting the Status column gives the same figures: 29, 1, 5, 8 plus 1 for "(one case)", and 1. The seven `035-C` rows are lines 206 to 212.
- The links into content outside the range all point to something that exists: Test Plan, "Fixture rules", "Existing tests whose expectation changes", the live and commands test names, and the core-matrix rows 2–7, 9–12 and "row 6" (recreation).
- The code claims hold at HEAD `caf4d05`:
  - `unchangedSince` is at `src/core.ts:139` and is called from `confirmed()` at `src/core.ts:152` and from `src/deployment.ts:1245`.
  - `Entry.overwrites` is at `src/deployment.ts:99`.
  - `planStage` starts at `src/deployment.ts:1140`.
  - The `seen` share of `validate()` is at `src/sap.ts:47-83`.
  - The current blocked text "changed on SAP since your last deployment" is at `src/deployment.ts:792`.

## Findings

### 1. Risks & Mitigations names no security implication
- **Severity**: Major
- **Affected Scope**: "## Risks & Mitigations" (lines 147-155). The standard says: "It must identify potential failure modes, security implications, scalability limits".
- **Problem**: The feature is about consent to change SAP: an approval in history allows an overwrite on SAP without a new question. Source Traceability line 193 itself says that "Phase 6 routes the security review (consent to overwrite on SAP)", yet none of the five Risks rows is about security. Three failure modes have no row:
  - an `approved` record that is malformed or partly written (for example, `intended` missing on a non-legacy entry);
  - approvals carried forward across several retries ("Several retries", line 71), so that consent outlives the session in which it was given;
  - the remaining window between planning's inventory read and the write, which is covered elsewhere by the `If-Match` ETag but is not named here.
- **Recommendation**: Add one row for "stale or malformed consent overwrites a colleague's file". Its mitigation should point to the parts that already handle it: the classification is fail-closed (anything other than rules 1 and 2 blocks), a malformed record is treated as legacy, the `If-Match` ETag guards the write, and nothing is written without a held approval. Also say what bounds the lifetime of a carried approval.

### 2. User stories leave out the template's "Why this priority" and "Independent Test"
- **Severity**: Nit
- **Affected Scope**: lines 39-64, all four "### User Story" sections.
- **Problem**: In the Spec Kit template (`.specify/templates/spec-template.md`), every story has "**Why this priority**", "**Independent Test**" and "**Acceptance Scenarios**". This spec keeps only the last, and only for Stories 1 and 2. The P1/P2 split (Stories 3 and 4 are P2) is never justified. Spec 024 leaves these fields out too, so this is a project-wide deviation from the template, not one specific to this spec.
- **Recommendation**: Either add one line of priority rationale per story, or record the omission as a project convention (for example, in `specs/README.md`) so that template audits stop flagging it.

### 3. Stories 3 and 4 use a different layout from Stories 1 and 2
- **Severity**: Nit
- **Affected Scope**: Story 3 (line 60, "**Given** a cancelled Full that approved …") and Story 4 (line 64).
- **Problem**: Stories 1 and 2 have an "**Acceptance Scenarios**:" label and a numbered list. Stories 3 and 4 are each a single unlabelled Given/When/Then paragraph. Because the four sibling sections are not laid out alike, the scenarios cannot be cited the same way ("Story 1 scenario 1" works, but "Story 3 scenario 1" has no anchor).
- **Recommendation**: Give Stories 3 and 4 the same "**Acceptance Scenarios**:" label and a one-item numbered list.

### 4. Acceptance scenarios leave out the When clause
- **Severity**: Nit
- **Affected Scope**: Story 1 scenarios 2–6 (for example, line 44: "**Given** SAP holds Y, **Then** the same.") and all of Story 2 (lines 54-56).
- **Problem**: Only Story 1 scenario 1 has a complete Given/When/Then. In the other scenarios the reader has to infer "When the run is continued", and Story 2 scenario 3 is a different action (an unapproved file changed). For a fresh reader, "the same" points back across several scenarios.
- **Recommendation**: Either state "**When** the run is continued" once in the bold lead line of each story, as Story 1 does for the preconditions ("baseline B, approved before X …"), or repeat it in each scenario.

### 5. The metadata lines render as one paragraph
- **Severity**: Nit
- **Affected Scope**: lines 3-6 (`**Feature Branch**` … `**Input**`).
- **Problem**: There is no blank line or trailing hard break between the four lines, so standard Markdown joins Branch, Created, Status and Input into a single run-on paragraph. The template separates them with blank lines.
- **Recommendation**: Separate the lines with blank lines, as the template does. Spec 024 has the same problem.

### 6. "Goals" and "Non-Goals" are bold labels, not H3 headings
- **Severity**: Nit
- **Affected Scope**: lines 20 and 30.
- **Problem**: Every other H2 that has subsections in this spec (User Scenarios, Requirements) uses H3 headings. Here the two subsections are bold paragraphs, so they do not appear in the outline and cannot be linked to. Several places cite "Goals rule 1/2/3" as an anchor.
- **Recommendation**: Make them `### Goals` and `### Non-Goals`, or leave them as they are and treat this as a known convention.

### 7. The pseudocode fence has no info string, and its notation is informal
- **Severity**: Nit
- **Affected Scope**: "## Proposed Architecture" step 2, the fence at lines 113-122.
- **Problem**: A bare ```` ``` ```` fence holds mixed notation (`→ changed`, `(always: the overlay)`). This is acceptable as prose-code, but the fence is unlabelled while the mermaid fence next to it is labelled.
- **Recommendation**: Label the fence `text`. Optionally, write the outcomes as assignments (`changed.add(n)`, `held[n] = a`) so the pseudocode matches the Key Entities `Consent` fields (`before`, `changed`, `held`).

### 8. The architecture diagram leaves out one blocked outcome
- **Severity**: Nit
- **Affected Scope**: the mermaid block at lines 127-136. The edges are `P -->|conflicts with approved paths| B` and `P -->|no conflicts| W`.
- **Problem**: FR-006 has three outcomes: block with the new text, block with "the current warning" (conflicts but no approved path), or continue. The diagram shows only two. Also, node W's label "held ∪ conflicts ∪ replaced" includes conflicts on a path that the diagram reaches only when there are no conflicts.
- **Recommendation**: Add a `P -->|conflicts, none approved| B0["current warning"]` edge. Either remove "conflicts" from W's label or note that W is shared with Full.

### 9. Source Traceability row marked Covered has no spec reference
- **Severity**: Nit
- **Affected Scope**: line 195, "Exec plan, §1.2 rule 2 | Raw SHA-256 vs CRLF-normalized digests | — | Covered".
- **Problem**: The Spec ref column is "—" while the row's Status is Covered. The covering sections (Edge Cases "Line endings", Alternative 3) appear only in the Note column. This is the only Covered row with an empty reference, so it breaks the table's rule that Spec ref says where an item is covered.
- **Recommendation**: Put `Edge Cases "Line endings"; Alternative 3` in the Spec ref column.

### 10. Status labels and row numbers in Source Traceability are not fully regular
- **Severity**: Nit
- **Affected Scope**: line 190, "Deliberately departs (one case)". Line 177 and the Note at line 177 cite "Core matrix rows 2–7, 9–12" and "row 6".
- **Problem**:
  - The status column uses a seventh label form; the summary at line 166 counts it with the departures.
  - The Test Plan's engine-matrix table (lines 395-410, outside the range) has no row-number column, so "rows 2–7, 9–12" can only be resolved by counting. Elsewhere the spec cites rows by test name (for example, core row "X → L already written").
- **Recommendation**: Use the plain label "Deliberately departs" and put "(one case)" in the Note. Cite matrix rows by test name, or add a `#` column to the Test Plan table.

### 11. The same OD-3 reasoning appears in three places
- **Severity**: Nit
- **Affected Scope**: SC-002 with its four nested bullets (lines 95-99), OD-3 (line 161), and Source Traceability lines 206-212.
- **Problem**: SC-002 is a success criterion, yet it holds the rationale for a decision ("Keeping `unchangedSince` exported only for the probe was rejected …") and ends with "The owner rules on this in OD-3". The PASS/FAIL counts of the probe's checks are stated in SC-002, in OD-3 and in seven traceability rows. If the owner picks OD-3 (b) or (c), three sections must change together.
- **Recommendation**: Keep in SC-002 only the measurable criterion: the repository tests replace the probe's `035-C` checks case for case, and the probe's `035-B` lines print `PASS`. Move the rationale into OD-3 and link to it.

### 12. The Open Decisions list mixes decisions with a note, and OD-3's recording is unstated
- **Severity**: Nit
- **Affected Scope**: line 162: "OD-1 and OD-2 are recorded in the new ADR …".
- **Problem**: The fourth bullet is not a decision but sits in the same list as OD-1 to OD-3. It also leaves OD-3 out of the ADR without saying where OD-3's outcome is recorded.
- **Recommendation**: Make the note a paragraph below the list, and name where OD-3's outcome is recorded (for example, the Phase 6 handoff report).

### 13. Some FR and Edge Case items mix requirement and rationale in one long line
- **Severity**: Nit
- **Affected Scope**: FR-006 (line 83: "… That check changes nothing on SAP (review, engineering rules: …)") and Edge Cases "Files not in the project." (line 68, three cases in one bullet).
- **Problem**: The MUST statement is followed by background in the same bullet, so it is hard to see what is normative. Line 68 combines three separate cases: deleted locally before the confirmation, deleted locally after it, and back in the project.
- **Recommendation**: Split line 68 into sub-bullets. In FR-006, move the planning-check explanation into a "Note:" sub-bullet.

## Not findings (checked)

- Links: ADRs and source locations are cited as code-formatted paths rather than Markdown links, the same as in the rest of `specs/` and in `CLAUDE.md`. Every existing ADR named exists in `docs/adr/`. `docs/adr/2026-12-17-retry-consent-per-file.md` is declared as new.
- The Alternatives rule is met: there are six alternatives, each rejected for a concrete technical or scope reason, and none is attributed to a maintainer.
