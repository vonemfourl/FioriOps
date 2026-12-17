# Stage 7 Critic, Style Goldfish: spec 025 lines 1-215

**Verdict: REVISE (0 Blocker, 6 Major, 12 Nit).** The tone is dry and factual, with no marketing language. Code claims checked against the source hold: `unchangedSince`/`confirmed` at `src/core.ts:139-157`, `planStage` 150 lines at `src/deployment.ts:1140` (`node factory/lengths.cjs 115`), the current warning at `src/deployment.ts:792`, the overwrite count at `src/deployment.ts:1624-1632`, History capped at 100 (`src/deployment.ts:1723`), and traceability counts 29+1+5+9+1 = 45 rows. The problems are: terms that drift, one rule stated more broadly than the spec intends, the probe story repeated in three places, and two claims that need tighter wording.

Verified outside the spec: `test/live.test.cjs:1-4` runs against a loopback fake SAP (`test/fake-sap.cjs`), not a real system.

---

## Major

### M1. Consent vocabulary drifts across seven near-synonyms
- **Severity**: Major
- **Affected scope**: Title ("A retry overwrites only what the user approved"); Problem Statement ("the user confirms it", "reuses the confirmation"); Goals ("approved file", "return to review"); Story 1 warning ("you confirmed to overwrite"); Key Entities ("Approved", "Consent", "held"); Architecture ("consent.held"); Story 1 heading "reversion" vs Problem Statement "puts SAP back" vs Input "restored".
- **Style rationale**: "approval", "confirmation", "consent", "approved", "confirmed" and "held" name the same thing (a user's yes to overwrite one file), and "Consent" is also a separate type (the classification result). The same happens with "retry" / "Continue Deployment" / "continued run", "history entry" / "journal" (`newJournal`) / `Entry`, and "project's file" / "local". "Return to review" (Goals, Story 4, FR-002) is never defined and in practice means "blocks the retry". A new reader cannot tell whether "consent" in FR-002 means the user's act or the `Consent` object.
- **Recommendation**: Add a short glossary under Key Entities. Fix one word per concept: *approval* for the stored record, *Consent* only for the type, *retry* in prose with **Continue Deployment** only as the UI command, and *blocks* instead of "return to review". Use the UI word "confirmed" only inside user-facing strings.

### M2. Goals rule 3 says "anything else" blocks; the spec itself makes exceptions (CALIBRATE)
- **Severity**: Major
- **Affected scope**: Goals, rule 3: "Anything else (SAP changed to the baseline value, to a third value, deleted or created; the project's file changed): a conflict that blocks the retry".
- **Style rationale**: Story 2 scenario 2 (local L2 already on SAP: "does not block"), the Edge Case "Files not in the project" (`intended: null` does not block while SAP holds `before`), and traceability row "Exec plan, 035-C rule 3" ("Deliberately departs (one case)") all contradict "anything else". The pseudo-code in Architecture step 2 adds a third non-blocking case (`r === l needs nothing`). As written, the rule promises more than the spec delivers.
- **Recommendation**: State rule 3 with its carve-outs: "Otherwise, unless SAP already holds the project's file or the file is not in the project and SAP still holds `before`: a conflict…". Or add rule 0 "SAP equals the project: nothing to write, no block" and point to the Edge Case for `intended: null`.

### M3. SC-001 is ambiguous about which state passes and which fails
- **Severity**: Major
- **Affected scope**: SC-001: "The failing-first cases of the Test Plan pass and fail at the base commit for the reason given."
- **Style rationale**: Read literally, the cases "pass and fail at the base commit". The intended meaning is "fail at the base commit for the stated reason and pass after the change". An acceptance criterion should not need decoding.
- **Recommendation**: "Each failing-first case of the Test Plan fails at the base commit for the reason recorded next to it, and passes after Phase 4."

### M4. The probe's PASS/FAIL story appears three times, and SC-002 argues a rejected alternative
- **Severity**: Major
- **Affected scope**: SC-002 (four sub-bullets, including "Keeping `unchangedSince` exported only for the probe was rejected: …"); OD-3 ("prints 4 `PASS` and 3 `FAIL`; after this spec it stops with a `TypeError`", option (b)); Source Traceability rows 035-C.1 to 035-C.7.
- **Style rationale**: The same facts (which checks pass at base, why 035-C.2/.6/.7 cannot pass, the `TypeError` after deletion, the rejected "keep exported" option) are written out in full in all three places. A success criterion should state the measurable gate. The rationale and the rejected option belong in OD-3 or Alternatives. With three copies, one will drift on the next edit.
- **Recommendation**: Cut SC-002 to the criterion: "Repository tests cover 035-C.1 to 035-C.7 case for case (mapping in Source Traceability); the probe's 035-B lines print `PASS`; Script 2's `--assert` exit code is not a criterion (OD-3)." Keep the explanation once, in OD-3, and leave each traceability row to its one-line base result.

### M5. "No caller left … checked by grep at the base commit" does not match the base commit (CALIBRATE)
- **Severity**: Major
- **Affected scope**: SC-002, third sub-bullet: "`unchangedSince` is deleted (it has no caller left in `src/` or `test/`, checked by grep at the base commit)".
- **Style rationale**: At the base commit `unchangedSince` has two callers in `src/`: `src/core.ts:152` (inside `confirmed`) and `src/deployment.ts:1245` (`planStage`), and it is imported at `src/deployment.ts:82`. What grep shows at base is that `test/` has no caller and that the only `src/` callers are the two this spec rewrites. A reader who runs the grep will find the sentence false.
- **Recommendation**: "Its only callers, `confirmed()` (`src/core.ts`) and `planStage()` (`src/deployment.ts`), are rewritten by this spec; `test/` does not call it (grep at the base commit)."

### M6. "Live test" can be read as a real-SAP claim (CALIBRATE, constitution rule 7)
- **Severity**: Major
- **Affected scope**: Assumptions: "the existing live test of a continued Full relies on this"; Risks row 2: "The existing live test of a continued Full fails if the build is not deterministic"; Source Traceability, rows "Review, 035-C Observed" ("live test 'a colleague's reversion …'") and "Review, 035-C Fix / No request creation" ("live test 'live transport: …'").
- **Style rationale**: `test/live.test.cjs` runs against the loopback fake SAP (`test/fake-sap.cjs`; header lines 1-4). CLAUDE.md rule 7 forbids claiming live SAP behaviour without `TEST-RESULTS.md` evidence and asks for mock-only coverage to be labelled. "Live test" without a qualifier reads as real-system evidence, especially in a Risks mitigation.
- **Recommendation**: Call these tests "loopback tests (`test/live.test.cjs`, fake SAP)" at first mention, or define "live test" once as the name of that mock suite. In Risks row 2, say the mitigation is detection under mocks, not live evidence.

---

## Nit

### N1. Input line repeats the Problem Statement
- **Severity**: Nit
- **Affected scope**: Header **Input**: "`src/core.ts:confirmed` overlays the baseline only with approvals …"
- **Style rationale**: The second and third sentences are diagnosis, and paragraphs 1-3 of the Problem Statement repeat them. The Input field should hold the source quote.
- **Recommendation**: Keep the review quote and the finding ID; move the diagnosis into the Problem Statement only.

### N2. "Wrong for one case" undercounts the defects that follow (CALIBRATE)
- **Severity**: Nit
- **Affected scope**: Problem Statement: "That fallback is wrong for one case".
- **Style rationale**: The next two paragraphs add a second defect (a local L→L2 change) and a third (preload promotion). "One case" is accurate only for the fallback, so the paragraph reads as if there is a single bug.
- **Recommendation**: Open with "The retry has three gaps:" and number them.

### N3. "Asks only 'Deploy N files?' or repeats a generic 'Overwrite …' count" leaves the condition out
- **Severity**: Nit
- **Affected scope**: Problem Statement, paragraph 2, last sentence.
- **Style rationale**: The reader cannot tell when each prompt appears. Per `src/deployment.ts:1624-1632`, "Overwrite" appears only when other conflicts, replaced files or still-held approvals are in the upload.
- **Recommendation**: "…asks 'Deploy N files?', or 'Overwrite N files …' only when other confirmed files remain; the reverted file is not counted."

### N4. "Preload exception" and "promoted" are used before they are defined
- **Severity**: Nit
- **Affected scope**: Problem Statement paragraph 4 ("The same overlay feeds the generated preload exception"); Goals rule list ("before the preload exception"); FR-005.
- **Style rationale**: The term comes from `plan()` and an ADR, but the spec never says what it is.
- **Recommendation**: Define it in one clause at first use and link `docs/adr/2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md`.

### N5. "Then the same" scenarios have no When clause
- **Severity**: Nit
- **Affected scope**: Story 1 scenarios 2-4 ("**Given** SAP holds Y, **Then** the same."); scenario 5 also lacks **When**.
- **Style rationale**: Given/When/Then scenarios should each be checkable alone. "The same" makes the reader look back at scenario 1.
- **Recommendation**: Add "**When** the run is continued" to the table header text (it already sets the baseline values) and write "**Then** blocked with the Story 1 warning".

### N6. Story 2 scenario 3 holds two scenarios
- **Severity**: Nit
- **Affected scope**: Story 2 scenario 3: "…uploaded as in any retry (no new block). When this change alters the generated `Component-preload.js` and the preload was approved, … the retry is blocked."
- **Style rationale**: The second sentence has the opposite outcome. It should be a separate numbered scenario.
- **Recommendation**: Split it into scenarios 3 and 4.

### N7. Warning text is wordy and has no plural form
- **Severity**: Nit
- **Affected scope**: Story 1 scenario 1 warning: "1 file you confirmed to overwrite changed since that confirmation, on SAP or in your project. … choose Full to overwrite it."
- **Style rationale**: "confirmed … since that confirmation" repeats itself. The plural form ("them", as at `src/deployment.ts:792`) is not specified, although FR-006 applies it to N files.
- **Recommendation**: "N file(s) you confirmed to overwrite changed since, on SAP or in your project. Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite it/them." Give both the singular and plural forms.

### N8. FR-002 and FR-006 mix requirement and rationale
- **Severity**: Nit
- **Affected scope**: FR-002, trailing clause "a path absent from the project is never forced into review (nothing is written for it) but is still planned against its approved SAP value (FR-003)"; FR-006, from "The read-only transport check of planning stays: …" to the end.
- **Style rationale**: FR-002's clause repeats FR-003 and the Edge Case. FR-006's second half explains the code (`tx.seen`, `src/sap.ts:validate`, a quote from the review) inside a MUST statement.
- **Recommendation**: Keep the MUST clauses. Move the explanations to a "Notes" line or to the Source Traceability row that already records the read-only check fix.

### N9. Success criteria carry implementation estimates
- **Severity**: Nit
- **Affected scope**: SC-004: "Phase 1 moves about 33 lines into `resolveBundle` and about 25 into `computePlan`"; SC-003 parenthetical "(Test Plan, 'Existing tests whose expectation changes'); its continued branch is unchanged (…)".
- **Style rationale**: Estimates are not criteria. The measurable part is "`planStage` ≤ 110 lines" and "meta-gate 0 failures".
- **Recommendation**: Move the line estimates to Phase 1. Shorten the SC-003 parentheticals to a pointer to the Test Plan.

### N10. "Most approvals" is an unmeasured claim (CALIBRATE)
- **Severity**: Nit
- **Affected scope**: Alternatives 6: "a no-baseline Full run is where most approvals come from".
- **Style rationale**: No data supports "most". The mechanism ("every differing file is a conflict without a baseline") is the actual argument.
- **Recommendation**: "a no-baseline Full run turns every differing file into an approval, so its retry…"

### N11. Filler and in-house shorthand
- **Severity**: Nit
- **Affected scope**: Risks row 3: "Recorded here as a known limit."; OD-1/OD-2/OD-3: "(default, built; …)"; Key Entities `Consent`: "paths whose consent cannot hold whatever SAP holds".
- **Style rationale**: The first adds nothing, since the row is in the Risks table. "Built" is shorthand for "implemented by this spec". "Cannot hold whatever SAP holds" is hard to parse.
- **Recommendation**: Drop the sentence. Write "(default; implemented by this spec)". Write "paths that block whenever SAP differs from the project (project changed since the approval, or a legacy record)".

### N12. Traceability table: labels, references and evidence
- **Severity**: Nit
- **Affected scope**: Status values "Deliberately departs" vs "Deliberately departs (one case)"; row "Review, Engineering rules / No raw server text…" mapped to "FR-008 (only approved files change)"; row "Exec plan, master prompt §1" note "The spec's Assumptions and Decisions name the ADRs"; notes "Base behaviour reproduced against `out/core` while auditing" and "Verified at base against `out/core`".
- **Style rationale**: Status labels should come from a closed set. FR-008 says nothing about raw server text or ETags. There is no "Decisions" section (it is "Open Decisions"). "While auditing" is evidence nobody can reproduce.
- **Recommendation**: Keep the status label as "Deliberately departs" and put "one case" in the Note. Map the engineering-rules row to FR-006, FR-008 and "no protocol change". Rename the reference to "Open Decisions". Name the command or test row that reproduces each base-behaviour check.
