# Feature Specification: Public documents state the owner-reported DEV run the same way

**Feature Branch**: `033-live-evidence-wording`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4 (finding R8, job 036-D, partly addressed): "The owner report now covers the DEV run. README.md, USER-GUIDE.md, SAP-UAT-GUIDE.md and PUBLISHING.md retain older claims or version labels." Suggested public wording: "The owner reports that the DEV acceptance cases passed on one private SAP system. Public release-specific qualification and performance measurements are pending. Transport deployment remains experimental. Verify the actual request in SE09 or SE10." The execution plan's trap: README lines are context and minus lines of `specs/020-reliability-0.3.3/close-transport-gate.patch`, and `test/package.test.cjs` asserts the old README phrase and runs `git apply --check` on the patch.

## Problem Statement

`TEST-RESULTS.md` ("Real SAP systems") records the owner's 2026-12-17 report that every case of `docs/live-test-prompt.md` passed on a development system, without naming the system or its release. The other public documents still say the opposite:

- `README.md:7` (the Marketplace listing): "Live SAP compatibility and transport recording have not yet been confirmed on a real system."
- `README.md:153`: "Transports: experimental, tested against mocks only."
- `USER-GUIDE.md:39`: "tested against SAP service mocks and in Simulation, not yet on a real system."
- `SAP-UAT-GUIDE.md:3`: "Status: pending. No live request or modification performed during development."; line 29 "although no transport deployment has been run on a real system"; line 31 "still owed, with the released build"; line 37 "README, user guide and listing say that transport deployment was not run on a real system."
- `PUBLISHING.md:17` names version 0.3.3 (the package is 0.3.4); line 21 "no run on a real system is documented"; line 22 "covered by mocks and Simulation only … then remove the 'not on a real system' statements"; line 48 "labels transport deployment experimental and mock-tested".
- `docs/scorecard.md` has no record of the 0.3.4 review that scored this rubric's nine categories.
- `MARKETPLACE-CHECKLIST.md:31`: "The README says it is covered only by unit tests and read-only probes."; line 40: "Transport-bound deployment not validated on a real system** (still true; …". `CLAUDE.md:57` and `AGENTS.md:57` (identical decision lists) describe the transport ADR as "labelled as mock-tested only".

Readers get two contradictory accounts. At the same time, constitution principle VI allows calling live behaviour "supported" only when `TEST-RESULTS.md` names the SAP release, which the owner keeps private. The documents must recognise the report without claiming support.

## Goals & Non-Goals

**Goals**

- One wording, the approved one, everywhere the live status is stated publicly; no remaining "not yet confirmed on a real system", "tested against mocks only", "No live request or modification performed" or "no run on a real system is documented".
- Keep "experimental" for transport deployment and "Verify the actual request in SE09 or SE10".
- Keep both states of the transport gate valid: the open state (shipped) and the closed state (`close-transport-gate.patch` applies and its closed wording passes the package test).
- Keep every private detail (system, client, release, objects, requests, logs) out of the repository.
- Record the 0.3.4 external review in the scorecard record without touching the rubric.

**Non-Goals**

- Claiming any SAP release as supported (principle VI; Open Decision 1).
- Changing `TRANSPORT_DEPLOY`, `package.json` or the listing description (it says "tested with Simulation and SAP service mocks; transport deployment is experimental", which stays true).
- The live contract checklist (spec 034, which builds on this wording) and measurements (spec 035).
- `SECURITY.md:5` (says the security fixes were not tried against SAP; the DEV run was not a security test, so it stays true), `FEATURE-PLAN.md` (a plan, not a status page) and `docs/live-test-prompt.md`.

## User Scenarios & Testing

### User Story 1 - A Marketplace reader sees one consistent status (Priority: P1)

**Acceptance Scenarios**:

1. **Given** the README top, **Then** it says that the owner reports the DEV acceptance cases passed on one private SAP system, that public release-specific qualification and performance measurements are pending, that deployment to transportable packages is experimental, and to verify the actual request in SE09 or SE10; it no longer says live compatibility was not confirmed.
2. **Given** README Known limits, **Then** the Transports line says experimental, mock-tested, owner-reported DEV pass, public release-specific record pending.

### User Story 2 - The guides agree with the verification report (Priority: P1)

**Acceptance Scenarios**:

1. **Given** USER-GUIDE, SAP-UAT-GUIDE and PUBLISHING, **Then** none contains the stale phrases listed in FR-004, and each refers to the owner report in `TEST-RESULTS.md`.

### User Story 3 - The gate can still be closed (Priority: P1)

**Acceptance Scenarios**:

1. **Given** the shipped tree, **When** `test/package.test.cjs` runs, **Then** `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` passes.
2. **Given** the patch applied, **When** `test/package.test.cjs` and `test/sap.test.cjs` run, **Then** they pass (verified on a scratch copy of `e1d65b9` with the sentences of this spec: 10 and 31 tests passed, 0 failed).

### Edge Cases

- **The live run fails later**: the owner applies the patch; its closed README line keeps the new owner-report sentences and states that live deployment is only for `$TMP`.
- **Spec 031 edits README line 156** (a context line of the same hunk) before this spec lands; both edits keep the hunk valid. Re-verify the patch after spec 031.
- **A grader reads the scorecard**: the new row says the score is an external review using the nine categories, not this file's reviewer prompt with a fresh grader.

## Requirements

### Functional Requirements

- **FR-001**: `README.md` line 7 and line 153 MUST read exactly as in Phase 1 of the plan; the patch's minus lines and closed-state plus line for line 7 MUST change with them.
- **FR-002**: `test/package.test.cjs` MUST assert the new README sentences, assert that the README contains neither "not yet been confirmed on a real system" nor "tested against mocks only", and keep every other assertion of the listing test.
- **FR-003**: A new test MUST assert that `USER-GUIDE.md`, `SAP-UAT-GUIDE.md` and `PUBLISHING.md` contain none of the stale phrases of FR-004.
- **FR-004**: Stale phrases: "not yet on a real system", "No live request or modification performed", "no run on a real system is documented", "although no transport deployment has been run on a real system", "say that transport deployment was not run on a real system", "experimental and mock-tested", "labelled experimental and tested with mocks only", "covered only by unit tests and read-only probes".
- **FR-005**: `TEST-RESULTS.md` "Real SAP systems" MUST quote the public wording once, as the wording derived from the owner report.
- **FR-006**: `docs/scorecard.md` MUST gain one row in "Record"; the rubric table and the reviewer prompt MUST NOT change.
- **FR-007**: The transport ADR of 2026-12-16 MUST gain an amendment saying the labels changed from "mocks only" to the owner-report wording, and that the decision (gate open) stands.
- **FR-008**: No file MUST name a system, client, release, package, BSP, request or user of the owner's run.
- **FR-009**: `MARKETPLACE-CHECKLIST.md` lines 31 and 40 and the transport-decision line of `CLAUDE.md` and `AGENTS.md` (line 57 of each) MUST state the same status (Phase 2.6, 2.7). Their wording names no system detail.
- **FR-010**: The test of FR-003 MUST also assert, for `README.md`, `USER-GUIDE.md` and `SECURITY.md`, the two R8 checks of the owner's gate script `review-zero-rework-gate.cjs`: none matches `/transportable deployment is switched off/i`, and none matches `/live-verified transport deployment/i` (no such claim without a release-specific record in `TEST-RESULTS.md`).

## Success Criteria

- **SC-001**: `bash factory/checks.sh` passes (it runs the package test, including `git apply --check`).
- **SC-002**: `grep -rn` for the FR-004 phrases and "not yet been confirmed on a real system" over `README.md USER-GUIDE.md SAP-UAT-GUIDE.md PUBLISHING.md TEST-RESULTS.md MARKETPLACE-CHECKLIST.md` finds nothing, and "mock-tested only" is absent from `CLAUDE.md` and `AGENTS.md`.
- **SC-004**: The owner's gate script `review-zero-rework-gate.cjs --assert` (kept outside the repository) still reports its "[R8 Docs]" check as PASS and "[Gate Patch] close-transport-gate.patch applies cleanly".
- **SC-003**: With the patch applied in a scratch copy, `test/package.test.cjs` and `test/sap.test.cjs` pass; the scratch copy is then discarded.

## Assumptions

- The owner approved the public wording quoted in the Input (brief of this job). It is used verbatim where a sentence states the status; elsewhere sentences refer to it.
- `TEST-RESULTS.md` says every case of `docs/live-test-prompt.md` passed. That prompt contains transport scenarios, but the public record does not say which of them ran against a transportable package. The documents therefore repeat the approved wording only and do not state that transport deployment ran on SAP (Open Decision 3). Transport deployment stays "experimental", as the approved wording says.
- The review's statement that the record "does not pin the live run to this exact commit" stands; the wording says "release-specific qualification … pending".

## Proposed Architecture

Documents and two tests only. The single source of the status is `TEST-RESULTS.md` "Real SAP systems"; every other document repeats the approved sentences or points there. `test/package.test.cjs` enforces the listing (README) and the three guides.

## Alternatives Considered

1. **Keep "not yet confirmed" until a release-specific record exists.** Rejected: it contradicts `TEST-RESULTS.md`, which the review rated as the documentation weakness of 0.3.4.
2. **Say "tested on SAP" or "supported" without the release.** Rejected: principle VI requires the release for a support claim; the owner keeps it private.
3. **Close the transport gate now.** Rejected: the owner decided on 2026-12-16 to keep it open, and the owner report is positive; the patch stays ready.
4. **Change the listing description in `package.json`.** Rejected: it is true as written ("tested with Simulation and SAP service mocks; transport deployment is experimental"); changing it would add a third hunk to the patch for no gain.
5. **Rewrite the scorecard anchors to mention owner reports.** Rejected: the file is a fixed rubric so that scores stay comparable; only the record grows.

## Risks & Mitigations

| Risk                                                       | Mitigation                                                                                                            |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| The patch stops applying.                                  | Exact replacement lines below; verified on a scratch copy; `package.test.cjs` checks it on every run.                 |
| Prettier rewraps the new long `a.match` lines in the test. | Run `npx prettier --write test/package.test.cjs`; the patch does not cover test files other than `test/sap.test.cjs`. |
| A later edit reintroduces a stale phrase.                  | FR-003 test.                                                                                                          |
| Private details leak.                                      | FR-008; every sentence below names no system detail.                                                                  |

## Open Decisions

1. **Principle VI and the private release.** Options: (a) keep the owner-report wording, claim no support (recommended, used below); (b) amend principle VI so that an owner report without release counts as evidence; (c) publish the release. Default (a); (b) and (c) are owner decisions outside this spec (spec 022 Phase 3, spec 034).
2. **Publication record of 0.3.3 and 0.3.4.** `PUBLISHING.md:3` names 0.3.0–0.3.2 as published. Default: the version row names the version `package.json` holds when the job runs (0.3.4 at drafting) and says the publication of versions after 0.3.2 is not recorded there; the owner fills it in.
3. **Say that transport deployment ran on SAP.** The record says every case of `docs/live-test-prompt.md` passed, and that prompt has transport scenarios, but the public record does not say which ran against a transportable package. Default: no document says that transport deployment ran on SAP; they repeat the approved wording only. The owner may add one sentence to `TEST-RESULTS.md` and the guides later if the private record supports it.

4. **Instruction files.** `CLAUDE.md` and `AGENTS.md` are the owner's instruction files. Options: (a) update their transport-decision line with this spec (recommended: the label it states is the one this spec changes); (b) leave them for the owner. Default (a); if the owner prefers (b), drop Phase 2.7 and the `CLAUDE.md`/`AGENTS.md` part of SC-002.

## Source Traceability

Sources: (1) the owner's review "FioriOps 0.3.4", section "036-D · R8" and the Documentation row of its rating table; (2) the owner's zero-rework execution plan, section 3 table row `036-D` and rules 3, 4 and 8 of section 1; (3) the owner's review test scripts, Script 7 `review-zero-rework-gate.cjs` (checks "[Gate Patch]" and "[R8 Docs]"). Test parts added during this audit are marked "added in the source audit, not run".

| Source | Item                                                                                                                                                                                                     | Spec ref                                      | Status          | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, 2   | Approved public wording (owner-reported DEV pass on one private system; release-specific qualification and performance measurements pending; transport experimental; verify the request in SE09 or SE10) | Input; Goals 1, 2; FR-001, FR-005; Phases 1–2 | Covered         | Used verbatim where the status is stated.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 1, 2   | Align README (Marketplace listing)                                                                                                                                                                       | FR-001, FR-002; Phase 1                       | Covered         | `package.json` description unchanged: it already says "tested with Simulation and SAP service mocks; transport deployment is experimental" (Alternative 4).                                                                                                                                                                                                                                                                                                                                                          |
| 1, 2   | Align USER-GUIDE, SAP-UAT-GUIDE, PUBLISHING                                                                                                                                                              | FR-003, FR-004; Phase 2                       | Covered         | Line claims checked at `d1bd9d5` (README 7 and 153, USER-GUIDE 39, SAP-UAT-GUIDE 3/29/31/37, PUBLISHING 14/17/21/22/29/48).                                                                                                                                                                                                                                                                                                                                                                                          |
| 1, 2   | Align TEST-RESULTS (verification report)                                                                                                                                                                 | FR-005; Phase 2.5, 3.1                        | Covered         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 1, 2   | Align the scorecard                                                                                                                                                                                      | FR-006; Phase 3.2                             | Covered         | Record row only; rubric unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 1, 2   | Align the package assertions                                                                                                                                                                             | FR-002, FR-003, FR-010; Test Plan 1, 2        | Covered         | Quoted assertions checked in `test/package.test.cjs` at `d1bd9d5` (line 100 and the gate-open branch).                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2      | Trap: README edit without the patch and package test breaks the gate                                                                                                                                     | Phase 1 (one commit); SC-001, SC-003          | Covered         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 1, 2   | Keep the transport decision and both gate states (open shipped; `git apply --check` of the closing patch)                                                                                                | Goals 3; US3; Alternative 3; FR-007           | Covered         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 1      | If live validation fails, review the gate-closing patch against the current release                                                                                                                      | Edge Cases 1                                  | Covered         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 1, 2   | Keep private SAP details out of git                                                                                                                                                                      | FR-008, FR-009                                | Covered         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 1      | Replace approval-dependent claims only after the owner resolves principle VI                                                                                                                             | Open Decision 1; Non-Goals 1                  | Covered         | No support claim is made.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2      | Zero stale "no live run occurred" contradictions across guides                                                                                                                                           | FR-004, SC-002; Test Plan 2                   | Partly → added  | Audit grep found stale statements outside the earlier boundary: `MARKETPLACE-CHECKLIST.md:31,40`, `CLAUDE.md:57`, `AGENTS.md:57`. Added (FR-009, Phase 2.6–2.7, Open Decision 4). Left as they are, with reason: `SECURITY.md:5` (security fixes not tried against SAP, still true), `SAP-API-FEASIBILITY.md:3` (request sources covered by mock tests), `TROUBLESHOOTING.md:36` (the error text of 0.3.0 and earlier), `FEATURE-PLAN.md`, `DECISION-LOG.md`, `CHANGELOG.md` history and `docs/live-test-prompt.md`. |
| 2      | Coupled-file matrix (CHANGELOG, README, USER-GUIDE, TROUBLESHOOTING, SECURITY, ARCHITECTURE, PUBLISHING; patch)                                                                                          | File boundary; row above                      | Covered         | TROUBLESHOOTING, SECURITY and ARCHITECTURE need no change (no live-status claim).                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 3      | Script 7 "[R8 Docs]": README, USER-GUIDE, SECURITY never say "transportable deployment is switched off" nor claim "live-verified transport deployment" without evidence                                  | FR-010; Test Plan 2; SC-004                   | Missing → added | PASS at `d1bd9d5`; now guarded by a `node:test` case. The closed-state README line ("Transports: switched off.") does not match the regex.                                                                                                                                                                                                                                                                                                                                                                           |
| 3      | Script 7 "[Gate Patch]" applies cleanly                                                                                                                                                                  | SC-001, SC-003, SC-004                        | Covered         | PASS at `d1bd9d5`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 3      | Probe run with `--assert`                                                                                                                                                                                | SC-004                                        | Covered         | At `d1bd9d5`: 0 failures, 3 warnings (functions near 150 lines: `prepare`, `chooseApp`, `planStage`, `activate`; bare `fs.realpathSync(` in `test/names.test.cjs` and `test/pull.test.cjs`). None of the warnings concerns this spec's files; `--assert` fails only on failures.                                                                                                                                                                                                                                     |
| 2      | Generic factory rules (failing-first test, protected files untouched, evidence honesty, no push)                                                                                                         | Phases 1–4; Not touched list                  | Covered         | No `src/` change.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## Detailed Implementation Plan

### Target Scope & File Boundary

Modified:

- `README.md` (lines 7 and 153)
- `specs/020-reliability-0.3.3/close-transport-gate.patch` (README hunks only)
- `test/package.test.cjs`
- `USER-GUIDE.md` (line 39)
- `SAP-UAT-GUIDE.md` (lines 3, 29, 31, 37)
- `PUBLISHING.md` (lines 14, 17, 21, 22, 29, 48)
- `TEST-RESULTS.md` ("Real SAP systems", plus the job's record)
- `docs/scorecard.md` ("Record" table)
- `docs/adr/2026-12-16-transport-deployment-ships-before-its-live-test.md` (new amendment section)
- `MARKETPLACE-CHECKLIST.md` (lines 31 and 40)
- `CLAUDE.md`, `AGENTS.md` (line 57 of each, the transport decision)
- `CHANGELOG.md`

Not touched: `src/`, `package.json`, `test/sap.test.cjs`, `SECURITY.md`, `.specify/memory/constitution.md`, `factory/`.

### Phase 1 - README, patch and package test together (one commit; the gate stays green)

1. `README.md` line 7 becomes (one line):

   ```text
   > **Preview release.** The clips below are recorded in Simulation. Automated tests use local SAP service mocks. The owner reports that the DEV acceptance cases passed on one private SAP system. Public release-specific qualification and performance measurements are pending. Start with Simulation. For a live evaluation, use a disposable application on a development system. Deployments have no automatic rollback. Deployment to transportable packages is experimental: verify the actual request in SE09 or SE10.
   ```

2. `README.md` line 153 becomes:

   `- **Transports:** experimental. Tested against mocks; the owner reports that the DEV acceptance cases passed on one private SAP system, and a public release-specific record is pending. FioriOps does not release requests. Release them in SE09 or SE10, and check there that the request holds your objects.`

3. `specs/020-reliability-0.3.3/close-transport-gate.patch`, README part only:
   - first hunk: the `-` line becomes `-` + the new line 7; the `+` line becomes:

     ```text
     +> **Preview release.** The clips below are recorded in Simulation. Automated tests use local SAP service mocks. The owner reports that the DEV acceptance cases passed on one private SAP system. Public release-specific qualification and performance measurements are pending. Start with Simulation. For a live evaluation, use a disposable application on a development system. Deployments have no automatic rollback. Live deployment is only for local objects (package `$TMP`) until deployment with transport requests has passed its live test.
     ```

   - second hunk: the `-` line becomes `-` + the new line 153; the `+` line ("Transports: switched off. …") is unchanged.
   - Hunk headers are unchanged (no line count changes). If spec 031 changed README line 156 first, its context line is already updated; keep it.

4. `test/package.test.cjs`, listing test:
   - Comment above `const readme`: "The listing says how far the product was tested (constitution VI): the clips are Simulation, the tests use mocks, the live run is the owner's report without a release, and what "Verified" covers. Both states of the release gate (spec 002)."
   - Replace `a.match(top, /not yet been confirmed on a real system/);` with:

     ```js
     a.match(
       top,
       /owner reports that the DEV acceptance cases passed on one private SAP system/,
     );
     a.match(
       top,
       /release-specific qualification and performance measurements are pending/,
     );
     a.doesNotMatch(
       readme,
       /not yet been confirmed on a real system|tested against mocks only/,
     );
     ```

   - In the `else` branch (gate open), add `a.match(top, /verify the actual request in SE09 or SE10/);`.
   - Every other assertion of the test stays: `**Preview release.**`, `recorded in Simulation`, `local SAP service mocks`, `no automatic rollback`, the "(Simulation)" headings, the "Verified" sentence, `pkg.description` `/Preview release/` and `/mocks/`, the three patch assertions, `git apply --check`, and both gate branches.

5. Verify: `npx prettier --write test/package.test.cjs && node --test test/package.test.cjs`; then in a scratch copy (`git worktree add` under the scratch directory, or a copied tree) `git apply specs/020-reliability-0.3.3/close-transport-gate.patch && npx tsc && node --test test/package.test.cjs test/sap.test.cjs`, then remove the scratch copy.

### Phase 2 - Guides

1. `USER-GUIDE.md` line 39: "Transport deployment is experimental. It is tested against SAP service mocks and in Simulation, and the owner reports that the DEV acceptance cases passed on one private SAP system; public release-specific qualification and performance measurements are pending. Verify the actual request in SE09 or SE10."
2. `SAP-UAT-GUIDE.md`:
   - line 3: "**Status: the owner reports that the DEV acceptance cases passed on one private SAP system (2026-12-17, `TEST-RESULTS.md`). Public release-specific qualification and performance measurements are pending.**"
   - line 29: "Since 0.3.1 the released build deploys to transportable packages: `TRANSPORT_DEPLOY` in `src/cts.ts` is `true` by owner decision (2026-12-16). `TEST-RESULTS.md` records the owner-reported DEV run of 2026-12-17 without its SAP release, so transport deployment remains experimental. Up to 0.3.0 the build refused it."
   - line 31: "A release-specific record of the live transport test (FEATURE-PLAN.md, Feature 12, eleven scenarios) is still owed, with the released build:"
   - line 37: "Until that record exists, README, user guide and listing say that transport deployment is experimental and that public release-specific qualification is pending. If a scenario fails, set the constant back to `false` and release that: `specs/020-reliability-0.3.3/close-transport-gate.patch` holds that change with its listing wording, and `test/package.test.cjs` checks that it still applies."
3. `PUBLISHING.md`:
   - line 14, "What has to change" cell: replace "labelled experimental and tested with mocks only (ADR of 2026-12-16)" with "labelled experimental, with the advice to verify the request in SE09 or SE10 (ADR of 2026-12-16 and its amendment)".
   - line 17, "Today" cell: "`<v>` in `package.json`; `CHANGELOG.md` heading "<v> • <d>" (0.3.0 to 0.3.2 published 2026-12-15 and 2026-12-16; the publication of later versions is not recorded here)", where `<v>` is the `version` of `package.json` and `<d>` the date of the newest dated heading of `CHANGELOG.md` when the job runs (0.3.4 and 2026-12-17 at drafting; a release step of 0.3.5 may have raised them). "What has to change" cell unchanged.
   - line 21, "Today" cell: "None is claimed. `TEST-RESULTS.md` records the owner's report of a passing DEV run on one private system, without the release (constitution principle VI)"; "What has to change" cell: "Name a release only with a public release-specific record (spec 034)."
   - line 22, "Today" cell: "Switched on in 0.3.1 by owner decision of 2026-12-16 (`docs/adr/2026-12-16-transport-deployment-ships-before-its-live-test.md`); covered by mocks and Simulation; `TEST-RESULTS.md` records the owner-reported DEV run of 2026-12-17 (no release named). Labelled experimental"; in "What has to change", replace "then remove the "not on a real system" statements from README, user guide and listing description" with "then replace "experimental" and the "release-specific qualification … pending" sentences in README, user guide and listing".
   - line 29: "- Transport creation, selection and CTS recording (spec 002; no public release-specific record yet, see `TEST-RESULTS.md`)."
   - line 48: replace "the live transport test (spec 002; until then the listing labels transport deployment experimental and mock-tested, ADR of 2026-12-16)" with "the release-specific record of the live transport test (spec 002; until then the listing labels transport deployment experimental, ADR of 2026-12-16)".
4. `test/package.test.cjs`, new test after the listing test:

   ```js
   test("the guides agree with the recorded owner report", () => {
     const stale =
       /not yet on a real system|No live request or modification performed|no run on a real system is documented|although no transport deployment has been run on a real system|say that transport deployment was not run on a real system|experimental and mock-tested|labelled experimental and tested with mocks only|covered only by unit tests and read-only probes/;
     for (const f of [
       "USER-GUIDE.md",
       "SAP-UAT-GUIDE.md",
       "PUBLISHING.md",
       "MARKETPLACE-CHECKLIST.md",
     ])
       a.doesNotMatch(read(f), stale, f);
     // The R8 checks of the owner's review gate script.
     for (const f of ["README.md", "USER-GUIDE.md", "SECURITY.md"]) {
       a.doesNotMatch(read(f), /transportable deployment is switched off/i, f);
       a.doesNotMatch(read(f), /live-verified transport deployment/i, f);
     }
     a.match(
       read("TEST-RESULTS.md"),
       /The owner reports that the DEV acceptance cases passed on one private SAP system\./,
     );
   });
   ```

5. `TEST-RESULTS.md`, end of the "Real SAP systems" owner-report paragraph (in this phase, because the test of step 4 reads it), add: "Public wording derived from it, used in README, user guide and the guides: "The owner reports that the DEV acceptance cases passed on one private SAP system. Public release-specific qualification and performance measurements are pending. Transport deployment remains experimental. Verify the actual request in SE09 or SE10.""

6. `MARKETPLACE-CHECKLIST.md`:
   - line 31: "- [ ] Record a release-specific live test of transport-bound deployment (spec 034). The README labels it experimental: the owner reports that the DEV acceptance cases passed on one private SAP system, and a public release-specific record is pending."
   - line 40: replace "(still true; shipped switched on in 0.3.1 by owner decision, see the ADR of 2026-12-16)" with "(no public release-specific record yet; the owner reports that the DEV acceptance cases passed on one private SAP system, see `TEST-RESULTS.md`; shipped switched on in 0.3.1 by owner decision, see the ADR of 2026-12-16)". Only this status note changes: the finding itself (bold title and text) is a recorded review finding that the file keeps "as written" (its introduction).
7. `CLAUDE.md` and `AGENTS.md`, line 57: "- Transport deployment ships switched on before its live test, labelled experimental (amended 2026-12-17: owner-reported DEV pass, release-specific record pending): `docs/adr/2026-12-16-transport-deployment-ships-before-its-live-test.md`".

Run `node --test test/package.test.cjs`: green.

### Phase 3 - Record, scorecard, ADR, change log

1. `TEST-RESULTS.md`: add the job's gate run to the 0.3.6 section (observed values only).
2. `docs/scorecard.md`, "Record", one row after the last: `| 2026-12-17 | 0.3.4 (`1a58e72`) | 6.9 | External review using this rubric's nine categories, not the reviewer prompt below. Product 6.5, Architecture 8, Code 7.5, Security 7, Testing 8, DX 7, Docs 6.5, Performance 6, Readiness 6. Readiness reflects the owner-reported DEV run |` (prettier aligns the table).
3. `docs/adr/2026-12-16-transport-deployment-ships-before-its-live-test.md`, new section at the end: "## Amendment, 2026-12-17 (0.3.6, spec 033)" — "`TEST-RESULTS.md` records the owner's report that the DEV acceptance cases passed on one private SAP system; the record names no release. README, user guide, guides and listing now say so in one approved wording and keep transport deployment experimental, with the advice to verify the request in SE09 or SE10. Constitution principle VI is unchanged: no release is claimed as supported. The gate stays open; the closing patch stays ready and was updated to the new wording."
4. `CHANGELOG.md` under `## Unreleased`: "**The live status reads the same everywhere.** README, user guide, SAP acceptance guide and publishing notes now say what `TEST-RESULTS.md` records: the owner reports that the DEV acceptance cases passed on one private SAP system; public release-specific qualification and performance measurements are pending. Transport deployment stays experimental: verify the actual request in SE09 or SE10."

### Phase 4 - Gate

`bash factory/checks.sh`; then SC-002's grep; then SC-003 in a scratch copy.

### Test Plan

`test/package.test.cjs`:

1. Listing test, changed (red until README changes; Phase 1 lands README, patch and test together): asserts the two owner-report sentences, the absence of the two old phrases, and (gate open) "verify the actual request in SE09 or SE10"; keeps `git apply --check`.
2. "the guides agree with the recorded owner report" (red at `HEAD`: `USER-GUIDE.md` contains "not yet on a real system", `SAP-UAT-GUIDE.md` "No live request or modification performed", `PUBLISHING.md` "no run on a real system is documented", `MARKETPLACE-CHECKLIST.md` "covered only by unit tests and read-only probes"; `TEST-RESULTS.md` lacks the quoted sentence). Its R8 part (FR-010) passes at `HEAD` and guards against a regression. The `MARKETPLACE-CHECKLIST.md` and FR-010 parts were added in the source audit and have not been run.
3. Closed state (manual, scratch copy, SC-003): `git apply` the patch; `test/package.test.cjs` and `test/sap.test.cjs` pass. Not committed.
