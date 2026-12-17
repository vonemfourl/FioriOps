# Stage 8 · Intermediate Zoom Out · spec 024 (retry pinned to journal)

Target: `specs/024-retry-pinned-to-journal/spec.md` (full file, 365 lines). Reviewer: egm-zoom-out (standard zoom-out-standard), run as a fresh headless Claude Code process (`claude -p`, Read/Grep/Glob only, no conversation history) with the GoldfishContext of Stage 5 plus the paths of zoom_out_report.md, comprehension_report.md and critic_report.md, auditing the earlier additions. Completed.

## Reviewer output

**Verdict: no Blocker. 3 Major and 3 Nit findings of my own.** The spec passes context sufficiency and root-problem focus: pinning the action to the history entry fixes the cause, not a symptom. The risk now is growth: the first Stage 5 round made the spec wider, and about half of the later recommendations would widen it again.

Nothing was run. Line counts are hand-counted from the working tree.

## 1. The first Stage 5 round: did the changes keep the design focused?

| Round-1 finding                             | What the spec did                              | Verdict                                                                                                                               |
| ------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Major 1, one predicate                      | `isOpen`, `newestFor`, `openFor`, `openRuns`   | Keep `isOpen` and `newestFor`. `openRuns` still restates the rule by hand, and `openFor` exists only for the wide FR-009 (finding 1). |
| Major 2, build FR-009 in spec 026's shape   | Row on every plan of a target with an open run | **Wrong call; reverse it.** This is the largest piece of scope creep in the spec (finding 1).                                         |
| Major 3, code out of the plan               | Signatures and ordered rules                   | Good. The remaining detail is the house format.                                                                                       |
| Nit 4, drop the duplicate-connection picker | First match wins                               | Good. It collapses further under finding 2.                                                                                           |
| Nit 5, unreachable guard                    | Removed                                        | Good.                                                                                                                                 |
| Nit 6, `connectionOf` shared                | Done                                           | Good.                                                                                                                                 |
| Nit 7, principle instead of code            | Done                                           | Good.                                                                                                                                 |
| Nit 8, traceability 47 to 27 rows           | Done                                           | Good enough.                                                                                                                          |

## 2. Later findings (Stage 5 re-run, Stages 6 and 7): accept, reject or defer

| Cluster (raised by)                                                                                                                                                         | Verdict                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Specs 024 and 026 describe different interfaces (re-run M2, design 2, structural M1, style M1)                                                                              | **Accept; top priority.** Finding 1 gives the cheapest fix. Also cut the forward claims about 026 to one Non-Goals line; each one becomes false when 026 changes.                                                                                                                                                                            |
| Connection id changes on every edit (catalyst 1, design 1, comprehension F5, design 7, re-run N4)                                                                           | **Accept the problem, reject the fix.** "Id as a hint, then fall back" keeps two rules and adds a third path. Finding 2 removes the field.                                                                                                                                                                                                   |
| A refused click voids the preview and can ask the application (re-run M4, catalyst 2, design 3, style M4)                                                                   | **Accept as a wording fix only.** Reject reordering `run()`: it adds a retry-only special case to the central function, which has about one line of budget left (finding 3). Say in FR-003 that a refusal voids the preview buttons, as any run does. Add the removed-folder case to Edge Cases as "the application is asked, then refused". |
| Wide FR-009 row cannot be cleared (re-run M1, design 4)                                                                                                                     | **Accept; build the narrow form.** Reject "close the run in `adopt()` here": spec 026 FR-006 owns that marker.                                                                                                                                                                                                                               |
| `cannotUpload()` and `refuse()` rows lack the row (design 9)                                                                                                                | **Defer to 026.**                                                                                                                                                                                                                                                                                                                            |
| Dismissed pinned retry rewrites `sel<root>` (design 5, catalyst 5)                                                                                                          | **Reject the second commit point.** Spec 026 FR-003 moves the write; two commit rules in one release is worse than one Risks row here.                                                                                                                                                                                                       |
| Record `description` on the entry (catalyst 3, design 10)                                                                                                                   | **Reject.** It is a third new field to save one input box, and only for a new BSP cancelled before its first file.                                                                                                                                                                                                                           |
| Exempt open runs from the 100-entry cap (catalyst 4)                                                                                                                        | **Reject for this spec.** The owner's review schedules "preserve uncertain records across … history trimming" under 0.7.0 (070-A).                                                                                                                                                                                                           |
| "One rule, every caller" overclaims (re-run M3, style M2)                                                                                                                   | **Accept as wording** ("for every retry"). Do not migrate `localEdit()` or `showRows` here.                                                                                                                                                                                                                                                  |
| Absolute claims: FR-004, "no question", "always Incremental" (design 6, style M3, M4, M8, comprehension F4, F12)                                                            | **Accept as edits inside the existing sentences.** No new sections.                                                                                                                                                                                                                                                                          |
| Risk row on `localEdit()` that cannot occur (comprehension F6, style M6)                                                                                                    | **Accept: delete the row.**                                                                                                                                                                                                                                                                                                                  |
| Continue Latest Deployment is extra (re-run N3)                                                                                                                             | **Leave to the owner (OD-1).** It is cheap either way.                                                                                                                                                                                                                                                                                       |
| Three ways to name a target (re-run N1)                                                                                                                                     | **Leave.** `runItem` also formats the start time differently from History, but the History helper is private to `src/extension.ts`, so there is nothing to reuse.                                                                                                                                                                            |
| Glossary, References list, entry-lifecycle paragraph, field lists (comprehension F1, F3, F7, F8, F10, F11, F16)                                                             | **Reject as bloat** on a 365-line spec. Accept two one-line fixes: define "target" as system, client and BSP once, and list the result values in FR-006.                                                                                                                                                                                     |
| Story template fields and Given/When/Then rewrites (structural M2, N1, style N9)                                                                                            | **Reject.** Form-filling with no design value.                                                                                                                                                                                                                                                                                               |
| Missing "already completed" text, "built" under Draft, Test Plan headings, Mermaid labels, `printable()` row (structural M4, N3, N7, style M5, comprehension F15, design 8) | **Accept.** Each is a one-line correction.                                                                                                                                                                                                                                                                                                   |
| `openRuns` restates the rule; line-level facts in the architecture (re-run N2, N5)                                                                                          | **Accept.**                                                                                                                                                                                                                                                                                                                                  |

## 3. Findings the earlier stages missed

### Major 1. FR-009 should be the narrow form; that also removes most of the 024/026 mismatch

- **Citation:** Requirements, FR-009: "Every plan shown in Changes to Deploy by `showPlan()` (preview, dismissed confirmation, blocked run, retry) for a target with an open run".
- **Problem:** The two zoom-out rounds contradict each other, and nobody has settled it. Four facts decide it:
  - **Probe.** Check `035-B.3` only looks for a `fdm.retry` row with an id after a dismissed pinned retry. The narrow form passes it.
  - **Clearing.** `adopt()` and the "up to date" exit write no History. So nothing in this spec can remove a wide row once a run is settled by baseline adoption.
  - **Owner's plan.** "Continue … until a verified deploy or remote reconciliation" sits under 035-D, not 035-B.
  - **Spec 026.** It already assumes the narrow prefix and replaces it. With the narrow form, 026 needs only a rename (`continuable` to `isOpen`/`newestFor`), not a redesign.
- **Cost of the wide form:** Story 2 scenario 4, one test, the Phase 4 audit, one Edge Case, two Risk rows, Alternative 7, `openFor` and `resumeRow`.
- **Knock-on:** With the narrow form `openFor` has no caller here, the same defect round 1 raised for `continuable`. `resumeRow` would live for one spec.
- **Recommendation:**
  - Prefix the row only when the run is a pinned retry; the pin already travels through `Known` and `Before`, so this adds one name to `ShowIn`.
  - Drop `openFor` and `resumeRow` from this spec; call `continueRow()` with the description at the call site.
  - Spec 026 adds `openFor` to `src/retry.ts`, built on `newestFor` and `isOpen`, and is rebased on the new names.

### Major 2. `Entry.profile` decides nothing; drop it

- **Citation:** Requirements, FR-002: "MUST record the connection id (`profile`, `""` for Simulation)".
- **Problem:**
  - Every edit of a connection stores a new record under a new id and removes the old one (`src/connections.ts`, `manage()` and `profileOf()`). Only a password change keeps the id.
  - So when the id matches, the URL and client cannot have changed. When it does not match, the id says nothing.
  - The entry already records URL, client and user in `target`. The spec already defines matching on those three for old entries.
  - The field therefore buys only a tie-break between duplicate connections, which the spec itself calls near-identical.
  - It costs a field, a legacy branch, Alternative 6, a Risk row, a live sub-test that stages a state the product never writes, and a false refusal after a rename.
- **Recommendation:**
  - Use one rule for every entry: the first saved connection with the entry's URL, client and user.
  - Change the refusal text to "was removed or changed".
  - FR-002 then records `canon` only.
  - This departs from the letter of the owner's execution plan ("matched by profile ID and `url` + `client`"). Record it as an Open Decision with this reason; do not make it silently.

### Major 3. The line budgets start from wrong numbers, and `run()` has almost no room

- **Citation:** Detailed Implementation Plan, Target Scope & File Boundary: "`run` 98, `remembered` 64, `modeOf` 52, `showPlan` 80".
- **Problem:**
  - Counted as `factory/lengths.cjs` counts (first line to last), the working tree gives `run()` 105, `remembered()` 69 and `showPlan()` 81. `modeOf`, `localEdit` and `chooseApp` match the spec, so the counting rule is right.
  - Phase 3 step 2 adds about nine lines to `run()`. That lands near 114 against the 115 of SC-003.
  - The package-stop text is a long concatenation, and prettier will likely spread it over about ten lines. That alone could pass 115.
  - An earlier reviewer saw this file shift by five lines between reads, so the base may have moved.
- **Recommendation:**
  - Re-run `node factory/lengths.cjs 40` and restate every budget before the build.
  - Move the package comparison and its text into a small helper beside `pinRun()`, so `run()` gains one call.
  - Treat `run()` as full: this is why section 2 rejects the reordering and prefers documenting the removed-folder case over a guard.

### Nit 4. Too many sentences about a draft that lands later

- **Citation:** Requirements, FR-006: "Spec 026 extends `isOpen` and moves `localEdit()` to `openFor`."
- **Problem:** The spec refers to spec 026 about twenty times, in Goals, FRs, Edge Cases, Alternatives, Risks and the plan. Three reviewers found these statements already false.
- **Recommendation:** Keep one Non-Goals line naming what 026 owns. Delete the rest.

### Nit 5. A test for code that does not exist

- **Citation:** Test Plan: "a journal without root is a palette Retry; other commands ignore journal".
- **Problem:** Part (b) passes at base and guards nothing: no other command reads `journal`. The Edge Case "`journal` on other commands" exists only to support it.
- **Recommendation:** Drop part (b) and that Edge Case. Keep part (a).

### Nit 6. The palette resolves the run twice

- **Citation:** Phase 3 step 1: "`pin = resolvePin(entries, id, root, canon, profiles)`".
- **Problem:** On the palette path `openRuns` has already proved the entry exists, belongs to the application, is newest and is open. `resolvePin` then re-checks all four to reach the connection check.
- **Recommendation:** Acceptable as one code path. Say so in one clause, so an implementer does not add a second path to avoid it.

## Net effect if all verdicts are applied

The spec gets shorter:

- **Removed:** one `Entry` field, `openFor`, `resumeRow`, one story scenario, two tests, about four Risk rows, one Alternative and most 026 cross-references.
- **Added:** one Open Decision (connection matching), one Risks row (`sel<root>` after a dismissed pinned retry) and two Edge Case lines.
