# Goldfish Review Report · Stage 8 (Intermediate Zoom Out)

**Target:** `specs/025-retry-consent-per-file/spec.md` (lines 1-433 at review time, base commit `caf4d05`)

## Reviewer Status

| Reviewer                  | Status    | Raw report           | Counts (B / M / N)                          |
| ------------------------- | --------- | -------------------- | ------------------------------------------- |
| `zoom_out` (intermediate) | completed | `raw/s8-zoom_out.md` | new 0 / 1 / 2; with stage 5 open: 0 / 2 / 9 |

Verdict: "Pass with changes". The architecture holds (overlay of approved values decided by `plan()`'s existing rule, pure functions in `src/core.ts`, flow in `src/deployment.ts`, text in `src/flow.ts`, no `vscode`). The spec text was unchanged since stage 5, so every stage 5 finding still stood. The reviewer ran an overlay-only variant against the compiled `out/core.js` and confirmed stage 5 M1: all matrix rows give the expected results, and the FR-005 preload guard is the only approval input `plan()` needs. The reviewer also read the stage 6, 7 and 9 reports; Z1 overlaps design_critic 1-2 and implementation_readiness M2 but was derived independently.

## Status of the stage 5 findings at stage 8

| Stage 5 finding                              | Status at stage 8         | Consolidated ID |
| -------------------------------------------- | ------------------------- | --------------- |
| M1 · second conflict rule                    | Stands, verified by a run | F04             |
| N1 · positional parameters                   | Stands                    | F26             |
| N2 · `NO_CONSENT`                            | Stands (removed by Z1+M1) | F04             |
| N3 · `blockedText` half, `consent` shadowing | Stands                    | F27             |
| N4 · dead argument in the test               | Stands                    | F28             |
| N5 · held direct-mode retry                  | Stands                    | F29             |
| N6 · Continue Deployment row text            | Stands                    | F30             |
| N7 · probe repetition                        | Stands                    | F14, F31        |

IDs (F..) refer to [consolidated_review_report.md](consolidated_review_report.md).

## Prioritized Findings (Blockers -> Major -> Nits)

### F03 · Z1 · The consent survives one retry only, so R3 returns on the second retry - Severity: Major

- **Reviewer Lens:** `zoom_out` (Z1, Root Problem Focus)
- **Affected Scope:** Edge Cases "Several retries"; Proposed Architecture §1-2; Phase 4 step 6
- **Discrepancy Description**: Only `deployed()` moves the baseline (`src/deployment.ts:1796-1811`), so the journal is the only record of an approval. Rule-1 paths and approved files deleted locally are in neither `changed` nor `held` and drop out of the next entry. A Full writes L over X and is cancelled; retry 1 skips the file and is cancelled too; a colleague restores B; retry 2 compares with baseline B and uploads L without a conflict. The base code has the same lossy pattern (`newJournal` carries the filtered `overwrites`).
- **Rationale & Recommendation**: Record the continued entry's approvals verbatim plus this run's new ones and drop `held`; the overwrite count can filter the approved paths in `upload`. With M1, `consent()` becomes one map and `Consent`, `held`, `changed` and `NO_CONSENT` disappear. Add a second-retry case. If `held` is kept, list "carry all approvals" as a rejected alternative.

### F06 (part) · Z2 · The legacy loop repeats the semantics of `intended: null` - Severity: Nit

- **Reviewer Lens:** `zoom_out` (Z2)
- **Affected Scope:** Proposed Architecture §2 legacy loop; `consent()` signature; FR-004
- **Discrepancy Description**: A legacy `{ n: h }` behaves exactly like `{ before: h, intended: null }`; the second loop needs a fourth parameter and cannot carry a legacy path not in the project.
- **Rationale & Recommendation**: Convert `overwrites` to that form when the entry is read; remove the `legacy` parameter and the loop.

### F35 · Z3 · Full, the warning's way out, re-confirms without the approval context - Severity: Nit

- **Reviewer Lens:** `zoom_out` (Z3)
- **Affected Scope:** Story 1 warning; Non-Goals; Risks row 3
- **Discrepancy Description**: `modeOf` sets `last` only for a retry, so Preview and Full apply no approval. After an X→B block, Full plans against baseline B, SAP also holds B, and the reverted file is a plain upload; a Preview drops the conflict row the blocked retry showed. The warning names no file.
- **Rationale & Recommendation**: Add a Risks row; optionally name the blocked approved files (project-relative paths, not from SAP).
