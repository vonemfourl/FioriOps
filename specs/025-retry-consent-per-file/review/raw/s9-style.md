# EGM Stage 9 (Implementation Readiness): Style Goldfish

Target: `specs/025-retry-consent-per-file/spec.md`, lines 216-433 ("Detailed Implementation Plan" through the end of "Test Plan"). Mode: REVIEW. No document standard.

**Verdict: Ready after minor revision.** 0 Blocker, 5 Major, 15 Nit. The plan is terse and mostly precise. The verbatim-string claim for `blockedText()` (lines 366-371 against `src/deployment.ts:787-796`) and the hand check of the unchanged `confirmed()` test (line 302 against `test/core.test.cjs:671-687`) hold. The Major findings are user-facing CHANGELOG sentences that claim more than the spec builds, a gate threshold that contradicts SC-004, an ambiguous expected result in one test, and a flow table that is hard to use as a work instruction.

## Major

### M1. CHANGELOG claims every changed preload is protected, but only approved ones are
- Severity: Major
- Citation: Phase 5, CHANGELOG bullet (line 382): "A generated `Component-preload.js` that changed on SAP again is never replaced automatically."
- Problem: The sentence covers every preload. Non-Goals (line 33) keep the unapproved case out of scope: "The pre-existing case where a non-approved preload conflict is promoted by the run's own uploads is R5's; this spec exempts only approved files." FR-005 also limits the rule to "an approved `Component-preload.js`". The user-facing claim is wider than the built behaviour.
- Recommendation (CALIBRATE): "A generated `Component-preload.js` you confirmed to overwrite is never replaced automatically if it changed on SAP again."

### M2. CHANGELOG says all 0.3.4 cancelled deployments return to review
- Severity: Major
- Citation: Phase 5, CHANGELOG bullet (line 382): "Deployments cancelled with 0.3.4 return to review."
- Problem: Only entries with `overwrites` are affected. FR-008 says "Retries of entries without approvals … plan exactly as before". Story 4 also skips "a file SAP already holds as the project has it". As written, a reader expects every cancelled 0.3.4 run to need a new Full.
- Recommendation (CALIBRATE): "A deployment cancelled with 0.3.4 after you confirmed overwrites returns to review for those files, unless SAP already holds your version."

### M3. The Phase 1 and Phase 4 length gates contradict SC-004
- Severity: Major
- Citation: Phase 1 step 4 (line 268): "`node factory/lengths.cjs 115` must not list `planStage`"; Phase 4 step 9 (line 376). Compare SC-004 (line 102): "`planStage` is at most 110 lines after Phase 1".
- Problem: The phase check accepts 111-115 lines, which SC-004 rejects. The implementer runs the phase check, not the success criterion, so a failure would only be found at acceptance.
- Recommendation: Use `node factory/lengths.cjs 110` in Phase 1 step 4. Otherwise change SC-004 to 115. Use one number in both places. Phase 4 step 9 can keep 115 for the other functions, but it should name the `planStage` bound too.

### M4. The expected result of the legacy-entry test depends on an unclear "it"
- Severity: Major
- Citation: Test Plan, flow table, row "an entry from 0.3.4 with only overwrites returns to review" (line 424): "with `overwrites` (no `approved`) for `Component.js` whose SAP digest equals it; continue: warning of Story 1, nothing written."
- Problem: "it" can mean the recorded `overwrites` digest or the project's digest. Story 4 and FR-004 give opposite outcomes for the two readings. If SAP equals the recorded digest and the project differs, the result is a block. If SAP equals the project's digest, the file is skipped. The asserted warning is only right under the first reading.
- Recommendation: State the values: "`overwrites: { 'Component.js': 'teammate-c' }`, SAP's `Component.js` = `'teammate-c'`, local `Component.js` differs."

### M5. The flow-table cells mix set-up, steps and assertions
- Severity: Major
- Citation: Test Plan, "Flow and end-to-end" table (lines 417-425). The "Asserts" cells of rows 1, 3, 4 and 5 run from about 600 to 1,000 characters and start with set-up ("`first()` …", "`setup()` …", "`setup(t, "ZDEMO")` …").
- Problem: The column is named "Asserts", but most of each cell is set-up and steps. The assertions sit at the end of one long line. In a rendered table these cells wrap into narrow columns of 40 or more lines. That makes the plan slow to execute and easy to misread, at the stage where it serves as a work order.
- Recommendation: Turn each flow test into a short subsection or a numbered list with **Set-up**, **Steps** and **Asserts**. Keep the table only as an index (file, name, fails-at-base reason).

## Nit

### N1. "moved verbatim" cannot be literal
- Citation: Phase 1 step 1 (line 251): "moved verbatim … Reads `ui` from `x.c`"; step 2 (line 266): "Body (current logic, verbatim)".
- Problem: The moved statements use local bindings that `planStage` destructures (`canon`, `root`, `source`, `fresh`; `src/deployment.ts:1145-1160`). The new functions receive `x`/`s`, so the moved code needs a destructuring line. "Verbatim" claims more than is possible.
- Recommendation (CALIBRATE): "moved unchanged apart from a leading `const { canon, root, source } = x; const { ui } = x.c;`" (and `const { fresh } = x;` in `computePlan`).

### N2. "if unused" hedges a fact that can be checked
- Citation: Phase 4 step 2 (line 332): "drop `unchangedSince` and `Overwrites` from the import list if unused."
- Problem: `Overwrites` is still used. `Entry.overwrites?: Overwrites` stays (`src/deployment.ts:99`; Phase 4 step 1 keeps it). The conditional leaves the implementer to find this out.
- Recommendation (CALIBRATE): "drop `unchangedSince`; keep `Overwrites` (still the type of `Entry.overwrites`)."

### N3. Garbled sentence in Phase 4 step 8
- Citation: line 375: "and destructure `consent` is not needed (read `y.consent`)."
- Recommendation: "No new destructuring: read `y.consent`."

### N4. `consent` names both a function and a value
- Citation: Phase 3 step 1 (`export function consent(`), Phase 4 step 2 (`return { direct, consent: cs, p }`), step 3 ("destructure `{ direct, consent, p }`"), steps 4-6 (`x.consent.held`).
- Problem: In `src/deployment.ts`, the imported function `consent` and the destructured value `consent` share one name. Inside `planStage` the value hides the import. The code is legal, but the reader has to check which one each mention means.
- Recommendation: Name the value `cs` or `approval` throughout (`UploadIn`/`WriterIn`/`JournalIn` key, `y.cs`), or rename the function `classify()`.

### N5. Target Scope leaves out a USER-GUIDE edit that Phase 5 makes
- Citation: Target Scope (line 230): "`USER-GUIDE.md` (paragraph "To finish, choose **Continue Deployment** …" and the one after it)"; Phase 5 (line 384) also edits the line "After a cancelled or interrupted deployment, **Continue Deployment** stays first …" (`USER-GUIDE.md:59`).
- Recommendation: Add "and the bullet at line 59" to the Target Scope entry.

### N6. The traces rationale is wrong as stated
- Citation: Target Scope (line 239): "`test/traces/*` (no traced text changes: the new warning appears only in new tests)".
- Problem: The new warning also appears in an existing test (line 431, the `again` branch of "live: a cancelled Full that overwrites conflicts can be continued …"). The conclusion still holds, because that test writes no trace, but the stated reason does not.
- Recommendation (CALIBRATE): "(no traced text changes: no traced flow continues a run with approvals)".

### N7. Phase 3.2 and Proposed Architecture give different `confirmed()` signatures
- Citation: Phase 3 step 2 (line 302): "new signature `confirmed(base: Base, asked: Overwrites): Base`"; Proposed Architecture §3/§4 (lines 123-124): "`confirmed(base, consent.before, remote)`", "`confirmed({ index: remoteIndex, build: "" }, consent.before, remoteIndex)`".
- Problem: Phase 3 step 1 tells the implementer to follow "Proposed Architecture §2", so the reader moves between the two sections and finds different arities.
- Recommendation: Drop the third argument in §3/§4 (outside this range, but the plan points to it).

### N8. Phase 4 step 9 does not list `chooseWriter`
- Citation: line 376: "`run`, `planStage`, `computePlan`, `newJournal`, `plan` not listed."
- Problem: Step 5 edits `chooseWriter` (96 lines per Source Traceability), but the gate list leaves it out.
- Recommendation: Add `chooseWriter` and `consent`.

### N9. The ADR's Rejected list skips alternatives 2 and 5 without a reason
- Citation: Phase 5, ADR bullet (line 380): "\"Rejected\" (alternatives 1, 3, 4 and 6 of this spec)".
- Problem: Alternatives 2 and 5 are also rejected (lines 141, 144). A reader of the ADR cannot tell whether they were left out on purpose.
- Recommendation: List 1-6, or add "(2 and 5 are implementation choices, not decisions)".

### N10. "also back to the earlier version" is ambiguous in both user texts
- Citation: Phase 5, CHANGELOG (line 382): "(also back to the earlier version)"; USER-GUIDE (line 383): "(also back to an earlier version)".
- Problem: "also" here means "including", and the two texts use different articles for the same case (the baseline).
- Recommendation: "(even back to the version it had before)" in both places.

### N11. The USER-GUIDE text "If either changed … nothing is uploaded" is too broad
- Citation: Phase 5, USER-GUIDE (line 383).
- Problem: Story 2 scenario 2 and rule 1 do not block when SAP already holds the project's file. Low impact.
- Recommendation (CALIBRATE): "If either changed and SAP does not already hold your file, nothing is uploaded …"

### N12. The TROUBLESHOOTING row has no section, and its verb does not match the warning
- Citation: Phase 5 (line 385): "row … → \"… then run Full to confirm again.\""
- Problem: `TROUBLESHOOTING.md` has seven sections. The row belongs under "## Deployment", but the plan names none. The warning and USER-GUIDE say "choose Full", while this row says "run Full".
- Recommendation: "under ## Deployment" and "choose **Full**".

### N13. The "Fails at base because" column repeats one value and contradicts line 413 once
- Citation: Test Plan, engine matrix (lines 396-411): 13 of 14 cells read "`consent` is not a function". The last row reads "At base (`unchangedSince` + old `plan`) the preload is in `replaced`". Line 413 says "At the base commit every row fails with `TypeError: consent is not a function`".
- Problem: The column carries no information, and the one different cell contradicts line 413. That row calls `consent()` too, so it also throws.
- Recommendation: Drop the column and keep the sentence at line 413. Move the base-behaviour notes (row 2's parenthetical, row 14) into one "Base behaviour, for reference" sentence.

### N14. The fixture notation is compressed, and two terms are not defined in this spec
- Citation: Test Plan intro (line 394): "`files` = `A.js` = \"L\" plus `Component-preload.js` = \"PL\" … digests of `{ A.js: "B", preload: "P0" }` … `h = (s) => …`" (`h` is used before it is defined; "preload" is shorthand for `Component-preload.js`). Flow rows 1, 3, 4 (lines 419, 421, 422): "continue with the cancel row's args". That term is defined only in spec 024.
- Recommendation: Write the fixture as a code block (`const h = …; const files = new Map([["A.js", …], [preload, …]]); …`). Replace "the cancel row's args" with "`fdm.retry` with the arguments of the **Continue Deployment** row of `cancelRows` (spec 024)".

### N15. Phase 6 leaves the job folder as a placeholder
- Citation: Phase 6 (line 390): "Record … in `factory/jobs/<job>/`."
- Problem: Existing jobs are named after their spec (`factory/jobs/023-pull-keeps-newer-local-save`). The implementer has to infer the name.
- Recommendation: "`factory/jobs/025-retry-consent-per-file/`".

Final totals: 0 Blocker, 5 Major (M1-M5), 15 Nit (N1-N15).
