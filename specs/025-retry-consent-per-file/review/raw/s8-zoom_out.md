# Stage 8 · Intermediate Zoom Out (Skeptical Architect) · spec 025, lines 1-433

**Verdict: Pass with changes.** The architecture still holds. The overlay of approved `before` values decides the result through `plan()`'s existing rule, the logic stays in the right layers (pure functions in `src/core.ts`, the flow in `src/deployment.ts`, the text in `src/flow.ts`), and nothing imports `vscode`. Two things change at this stage:
- One new Major: the consent record survives only one retry, so R3 returns on the second retry.
- The fix for it, together with S5 M1, shrinks `Consent` to a single overlay map.

Counts: new findings Blocker 0, Major 1, Nit 2. Still open from Stage 5: Major 1, Nit 7. Total: Blocker 0, Major 2, Nit 9.

**Baseline.** `spec.md` was last modified at 18:53 and every review file at 22:16 or later. Git has one commit for the folder (`d942bc9`). Stage 8 therefore reviews the same text as Stage 5, and no S5 finding has been addressed.

**Isolation note.** I also read the Stage 6, 7 and 9 reports. Z1 overlaps S7 design_critic findings 1-2 and S9 implementation_readiness M2. It is derived here independently from the code, and its contribution is the structural simplification. Their non-architecture findings are left out.

---

## Status of the Stage 5 findings

| S5 finding | Status | Check at this stage |
| --- | --- | --- |
| M1 · second conflict rule in `plan()` | **Stands, and is now verified** | S5 left "re-run rows 7, 8 and 13" open. I ran an overlay-only variant against the compiled `out/core.js`: the existing `plan()` with no fork, and overlay value `l` for paths whose project digest differs from `intended`, otherwise `before`. Rows 1-10, 13, X/L2, L2/L2, legacy and the deleted-locally rows all give the spec's expected `conflicts`, `upload` and `deleted`. A preload whose intended digest changed (local PL2, SAP still PX) is a conflict under the overlay, and the `some(…)` term then promotes it to `replaced`. So the FR-005 guard is still needed. It is the only consent input `plan()` needs: a set of approved paths. |
| N1 · positional parameters of `plan()` | Stands | `specs/029-preload-replacement-guard/spec.md` lines 100, 320 and 381 still rely on 025's sixth slot and pass `undefined` for it. |
| N2 · `NO_CONSENT` ceremony | Stands | Z1 together with M1 removes `Consent` entirely (see below). |
| N3 · `blockedText()` covers only one of two texts; `consent` shadows the function | Stands | Phase 4 step 3 still destructures `{ direct, consent, p }`. |
| N4 · dead third argument in the `confirmed()` test | Stands | `test/core.test.cjs:671-687` is unchanged. |
| N5 · held direct-mode retry has no scenario | Stands | |
| N6 · Continue Deployment row text | Stands | `src/local.ts:43` still reads "· continues with your current files". |
| N7 · probe discussion repeated in three places | Stands | |

---

## Z1 · The consent survives one retry only, so R3 returns on the second retry

- **Severity**: Major (Root Problem Focus)
- **Affected scope**:
  - Edge Cases, "Several retries": "carries forward the approvals that still hold (rule 2), adds the ones it asked for itself, and drops the ones already written".
  - Proposed Architecture §1: "plus every `consent.held` entry of the continued run".
  - Proposed Architecture §2: the pseudocode assigns a path to `held` only when `l === a.intended && r === a.before`.
  - Phase 4 step 6: `approved: { ...x.consent.held, … }`.
- **Evidence in the code**:
  - A cancelled run never moves the baseline. Only `deployed()` writes it (`await state.update(k, verified)`, `src/deployment.ts:1808-1811`), and `record()` calls `deployed()` only after verification (`src/deployment.ts:1796`). The `catch` branch only marks the entry as stopped.
  - The journal is therefore the only record that "SAP held X and the user agreed to replace it". Whatever `newJournal` leaves out is lost for every later retry.
  - The base code already has this lossy pattern: `newJournal` carries `x.overwrites` (`src/deployment.ts:1677-1678`), and that value was filtered by `unchangedSince` (`src/deployment.ts:1243-1246`). The spec renames the filter to `held` but keeps the loss.
- **Simplicity rationale**:
  - Rule-1 paths (SAP and the project both hold L) and approved paths the user deleted locally are in neither `changed` nor `held`, so they drop out of the next entry.
  - Example: a Full writes L over X and is cancelled. Retry 1 skips the file under rule 1 and is cancelled too. A colleague then restores B. Retry 2 plans this file against baseline B, sees SAP B equal to the baseline and uploads L without a conflict. That is the R3 scenario of the Input line, one retry later.
  - Fix: carry the continued entry's approvals unchanged and add this run's new ones, `approved: { ...lastApproved, ...new }`. A carried approval stays correct whatever happened in between. I ran the same `plan()` trace on the second retry:
    - written, then restored to B: conflict;
    - deleted locally while SAP still holds X: no conflict, file in `deleted`;
    - SAP still X and project still L: uploaded, as rule 2.
  - A carried path that would now break the consent is a conflict, and a conflict blocks the run, so no entry is written for it.
  - The overwrite count needs no `held` either. In a plan that is not blocked, an approved path that is in `p.upload` must have `actual === before` and an unchanged project file, which is exactly rule 2. `chooseWriter` can count `Object.keys(approved).filter((n) => p.upload.includes(n))`, the same filter it uses today (`src/deployment.ts:1624-1628`).
  - With S5 M1 applied as well, `consent()` becomes one map: `overlay[n] = (l !== null && l !== a.intended) ? l : a.before`. `Consent`, `held`, `changed` and `NO_CONSENT` disappear. `plan()` gets only the approved-path set for FR-005.
- **Recommendation**:
  - Record the continued entry's approvals verbatim in the new entry. Drop `held` from the design.
  - Replace the "Several retries" edge case with "a later retry keeps every approval of the continued run".
  - Add one core or Simulation case for the second retry: written by the cancelled run, retry cancelled again, colleague restores B, retry blocks.
  - If the spec keeps `held`, list "carry all approvals" under Alternatives Considered with the reason for rejecting it.

## Z2 · The legacy loop repeats the semantics of `intended: null`

- **Severity**: Nit
- **Affected scope**:
  - Proposed Architecture §2, "for each legacy overwrites n not approved: before[n] = h; if local has n → changed".
  - The `consent(approved, legacy, remote, local)` signature (Phase 3 step 1).
  - FR-004.
- **Simplicity rationale**:
  - A legacy entry `{ n: h }` behaves exactly like `{ before: h, intended: null }` under the approved-path rule: it is `changed` when the project has the file, and otherwise it is planned against `h`.
  - The Edge Cases already say "A file with `intended: null` that is back in the project is a local change".
  - With a second loop, `consent()` needs a fourth parameter. The second loop also cannot carry a legacy path that is not in the project, because it is never `held`.
- **Recommendation**: Convert `last.overwrites` to that form when the entry is read (`last.approved ?? mapValues(last.overwrites, h => ({ before: h, intended: null }))`). Then remove the `legacy` parameter and the second loop. The FR-004 behaviour stays the same.

## Z3 · Full, the warning's way out, re-confirms without the approval context

- **Severity**: Nit
- **Affected scope**:
  - Story 1 scenario 1 warning: "Review Changes to Deploy, then choose Full to overwrite it."
  - Non-Goals: "A blocked retry returns to Preview and Full".
  - Risks row 3.
- **Simplicity rationale**:
  - `modeOf` sets `last` only for `op === "retry"` (`src/deployment.ts:1308-1321`). Full and Preview therefore apply no approval.
  - After an X→B block, the next Full plans against baseline B. SAP also holds B, so the reverted file is a plain upload, not a conflict. Full's question then names it only in "Deploy N files to …?", or in an overwrite count of other files. A Preview drops the conflict row that the blocked retry showed (`showPlan` runs before the block, `src/deployment.ts:782-787`).
  - So the user is told to review a file that the next view no longer marks, and the warning names no file.
  - The spec's rules behave correctly here. The gap is that the user cannot see which file the warning means.
- **Recommendation**:
  - Add a Risks row saying that after a block, Preview and Full compare with the baseline again and no longer mark a file reverted to it.
  - Optionally, put the project-relative paths of the blocked approved files in the warning. Those names come from the local project, not from SAP, so rule 6 is respected.

---

## Considered and not raised

- **Layer placement**: unchanged and sound. The engine is pure, `run()` keeps its early return before `chooseWriter()`, and FR-006's single read-only planning check is consistent with `planStage()` → `repo.validate()`.
- **Phase 1 extractions**: still required. `planStage` is 150/150, and the owner's plan mandates the extractions.
- **The FR-005 preload guard**: required under every variant. The trace confirms that the `some(…)` term promotes an approved preload once the run's own uploads have landed.
