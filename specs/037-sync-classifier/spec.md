# Feature Specification: Separate observed changes from proposed actions

**Feature Branch**: `037-sync-classifier`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4, roadmap release 0.5.0, job 050-A: "A remote-only edit to a tracked file still appears as a conflict, and SAP-only additions share a list with local removals." Add a pure three-way classifier in a new `src/sync.ts`, with the states Unknown, Unchanged, First comparison, Local change, Remote change and Conflict, used by the planner; `src/core.ts` stays responsible for execution.

## User Scenarios & Testing

### User Story 1 - A teammate's edit is shown as a remote change, not as a conflict (Priority: P1)

A developer deployed `ZAPP` from this workspace. A teammate then changed `i18n/i18n_de.properties` and `img/logo.png` on SAP; the developer did not touch either file. Today Preview lists both under **Conflicts** ("changed on SAP since your last deployment") and blocks the Incremental deployment of the developer's own edit to `Main.controller.js`. After this feature, Preview lists both under **Remote changes** with Compare and Pull, lists `Main.controller.js` under **Upload**, and a real conflict (a file changed both here and on SAP) is still listed under **Conflicts** and still blocks.

**Why this priority**: The mislabel makes every teammate edit look like a clash, so developers learn to press Full, the one choice that overwrites a teammate's work.

**Independent Test**: In Simulation, deploy, then change one file's simulated SAP digest and nothing locally; Preview. Assert the row is under "Remote changes", not "Conflicts", and the next row says what to do.

**Acceptance Scenarios**:

1. **Given** a baseline B, local L = B and SAP R ≠ B for a file, **When** Preview runs, **Then** the file is under "Remote changes" with the note "changed on SAP, not here" and offers Compare with SAP and Pull File from SAP.
2. **Given** L ≠ B and R ≠ B and L ≠ R, **When** Preview runs, **Then** the file is under "Conflicts" with a note that names the kind: "changed here and on SAP", "deleted here, changed on SAP", "changed here, deleted on SAP" or "added here and on SAP".
3. **Given** L = R (whatever B is), **When** Preview runs, **Then** the file is never a conflict and never an upload in Incremental mode.
4. **Given** a file removed locally and unchanged on SAP since B, **When** Preview runs, **Then** it is under "Kept on SAP" with "not in your project, never deleted"; a file added on SAP since B (absent locally and in B) is under "Remote changes" with "added on SAP", not under "Kept on SAP".

---

### User Story 2 - Without a common baseline the plan says so (Priority: P1)

A developer runs the first Incremental deployment from a new workspace to an existing BSP (the direct comparison of the ADR of 2026-12-15). Today the plan lists differing files under Upload with "differs from SAP" and says nothing about the risk. After this feature every plan, preview and confirmation made without a common baseline against a BSP that already has files carries the sentence "No common baseline. Concurrent edits cannot be identified." The direct comparison itself, and its overwrite after confirmation, stay as the ADR decides.

**Why this priority**: Without B a teammate's edit and the developer's own pending change look the same. The user must be told before the overwrite is confirmed.

**Independent Test**: The existing command test "Deploy from the Command Palette still compares directly and says it overwrites" (`test/commands.test.cjs`) keeps passing and additionally finds the sentence in the confirmation detail and as a row in Changes to Deploy.

**Acceptance Scenarios**:

1. **Given** no baseline for the target and a BSP with files, **When** Preview, Incremental, Retry or Full plans, **Then** Changes to Deploy shows a row "No common baseline" with the description "concurrent edits cannot be identified", and the confirmation detail contains "No common baseline. Concurrent edits cannot be identified."
2. **Given** no baseline and a new, empty BSP, **Then** no such row or sentence appears (there is nothing to overwrite).
3. **Given** no baseline, **Then** no text produced by the plan says that there are no conflicts.

---

### User Story 3 - A remote change to a file that is not bundled does not block the developer's own deployment (Priority: P2)

With User Story 1 in place, the developer's Incremental deployment of `Main.controller.js` proceeds when the only remote changes are to files that do not go into `Component-preload.js` (for example `img/logo.png`). The remote version stays on SAP, is never overwritten and never recreated, and stays listed as a remote change after the deployment. A remote change to a file that is bundled into the preload (`*.js`, `*.xml`, `*.json`, `*.properties`) still blocks, because the preload built here would carry the old version: the next row says "pull it first".

**Why this priority**: It turns the separation into time saved, but changes what a deployment writes; it is behind Open Decision D1.

**Independent Test**: Simulation: deploy, change `img/logo.png` on simulated SAP and `Main.controller.js` locally, Incremental. Assert one upload (`Main.controller.js`) plus the preload, `img/logo.png` untouched on SAP, result Verified, and the next Preview still lists `img/logo.png` under Remote changes.

**Acceptance Scenarios**:

1. **Given** a remote change to a non-bundled file and a local edit elsewhere, **When** Incremental runs, **Then** only the local edit and the preload are written, the final verification passes, and the baseline keeps B for the remote-changed file.
2. **Given** a remote change to a bundled file, **When** Incremental runs, **Then** nothing is written and the notification says "1 file changed on SAP that goes into Component-preload.js. Pull it first, or deploy Full to overwrite it."
3. **Given** a remote removal of a non-bundled file (L = B, R absent), **When** Incremental runs, **Then** the file is not recreated on SAP.
4. **Given** Full, **Then** behaviour is unchanged: every local file is uploaded after the existing confirmation.

### Edge Cases

- **Both absent** (in B only, gone locally and on SAP): Unchanged, kind "gone". It is not listed at all, as today (`planRows` lists a file only when it is local or on SAP).
- **Unknown remote** (inventory missing): Unknown. Today `FilestoreRepository.inventory()` rejects when a listing is incomplete, so a plan never receives a partial index; the classifier still defines the state so a later partial inventory cannot be read as absence.
- **Generated file** (`Component-preload.js`): classified like any path, but flagged `generated` and never placed in Local/Remote/Conflict groups by the classifier; the existing preload rules of `plan()` keep deciding (they are changed by specs 029 and 030).
- **Retry with confirmed overwrites**: the classifier receives the same overlaid baseline as `plan()` (`confirmed()` in `src/core.ts`, or the `approved` record of spec 025); a consent that still holds reads as Local change, and every transition spec 025 blocks stays a conflict (FR-011). Re-verify after spec 025.
- **Bundled file added on SAP** (`remote/add`, for example `New.controller.js` with SAP's preload changed): the path is a remote change, and spec 029's preload guard, which reads `current` and `old` rather than the `deleted` list, still keeps `Component-preload.js` blocked.
- **Line endings**: all three sides are `digest()` values (CRLF-insensitive for text), exactly as `plan()` compares today. The classifier compares strings only.
- **Build files (`dist`)**: L is the staged build output, so the same rules apply; Pull stays unavailable for `dist` (`canPull`).
- **Remote change and Full**: Full overwrites it after the confirmation, as today; the confirmation's overwrite list includes remote changes.

## Requirements

### Functional Requirements

- **FR-001**: `src/sync.ts` MUST export a pure function `classify(b, l, r)` that returns exactly one primary state per path from: `unknown`, `unchanged`, `first`, `local`, `remote`, `conflict`, plus a `kind`. It imports nothing but types and never touches the file system, the network or `vscode`.
- **FR-002**: Each side MUST be one of: a digest string; `null` meaning proven absent (absent from a complete local snapshot, a complete SAP inventory, or a baseline that exists); `undefined` meaning not known (no common history for B; a failed or incomplete read for L or R).
- **FR-003**: The rules MUST be applied in this order: (1) L or R unknown → `unknown`; (2) L = R → `unchanged`; (3) B unknown → `first`; (4) R = B → `local`; (5) L = B → `remote`; (6) otherwise `conflict`.
- **FR-004**: `classifyAll()` MUST classify the union of local, remote and baseline paths, and mark `Component-preload.js` as `generated`.
- **FR-005**: `plan()` MUST return the classification of every path (`states`) without changing any of its existing lists until FR-008 applies.
- **FR-006**: Changes to Deploy MUST list remote changes in a "Remote changes" group, conflicts with a note naming their kind, and local removals and first-comparison SAP-only files under "Kept on SAP".
- **FR-007**: Every plan without a common baseline against a non-empty BSP MUST show the row and sentence of User Story 2; nothing may state that there are no conflicts in that case.
- **FR-008** (Open Decision D1, recommended default): In Incremental and Retry, a `remote` path that is not bundle-eligible MUST be neither uploaded nor a conflict; a `remote` path that is bundle-eligible and of kind `modify` or `remove` MUST stay in `conflicts`. Final verification MUST check remote-changed paths against the planned remote digest, and the baseline MUST keep B for them.
- **FR-009**: Full, the review check (`reviewMismatch`), the pre-write inventory check, conditional writes, readback and the journal MUST be unchanged.
- **FR-010**: No engine file imports `vscode`; no new runtime dependency.
- **FR-011**: On Retry, spec 025's consent evaluation MUST outrank the classifier. The classifier receives the baseline as overlaid by `confirmed()` (every approved `before`). Every path in the consent's `changed` list (local `L → L2` after the confirmation), and every path of a legacy `overwrites` record, is a `conflict` (kind `edit-edit`) whenever L ≠ R. So `X → B`, `X → Y`, `X → absent`, `absent → Y` and `L → L2` stay conflicts that block the retry, and `X → L` is unchanged. No verdict may turn a path that spec 025 blocks into `local` or `remote`.
- **FR-012**: When any path has the verdict `unknown`, deployment (Incremental, Retry and Full) MUST be blocked before `chooseWriter()`. The plan shows the notice row "SAP's file list could not be read completely" with "preview again to retry", and the message names the number of paths. Today `inventory()` rejects first, so this guards later partial inventories.
- **FR-013**: When nothing is to be uploaded but at least one path has a `remote` verdict (including `remote/add`, which is not a conflict even without D1), the next row and the summary MUST name the remote changes and MUST NOT say "Up to date". This holds whichever option of D1 is chosen.
- **FR-014**: `classify()` MUST give L = R with a known B that differs from them the kind `converged` (state `unchanged`, zero writes). The tree lists these paths under Unchanged with the note "same here and on SAP". A path absent on both sides leaves the baseline after the next verified deployment, because the new baseline is the local index (`p.next.index`); this retires it after reconciliation.
- **FR-015**: Remote-change rows of kind `remove` MUST offer Compare with SAP only, never Pull (there is nothing on SAP to pull). Their note says "deleted on SAP, not here · not recreated unless you deploy Full".

### Key Entities

- **Seen**: `string | null | undefined`: digest, proven absent, unknown.
- **Verdict**: `{ state, kind, generated }`; `kind` is one of `same`, `converged`, `gone`, `local-only`, `sap-only`, `different`, `add`, `modify`, `remove`, `add-add`, `edit-edit`, `edit-delete`, `delete-edit`, `none` (for `unknown`).

## Success Criteria

- **SC-001**: The cross-product test covers every combination of B, L, R over {unknown, absent, d1, d2, d3} (125 cases) and each yields exactly one state that matches an independent oracle written in the test.
- **SC-002**: With D1 applied, a Simulation run with a non-bundled remote change and one local edit writes exactly 2 files (the edit and the preload) and 0 bytes to the remote-changed path.
- **SC-003**: Every golden trace that changes does so only by the rows and sentences this spec names (reviewed line by line; none regenerated blindly).
- **SC-004**: `bash factory/checks.sh` passes after every phase.

## Assumptions

- Local snapshots are complete or `prepare()` throws, so L is never unknown in practice; R is unknown only when the inventory fails, which today stops the run before planning.
- The overlaid baseline passed to `plan()` (direct mode, `confirmed()`, spec 025's `approved`) is the best available B; the classifier does not second-guess it.
- Specs 029 and 030 change only the preload rules inside `plan()`; the classifier leaves those rules to them.

## Problem Statement

`plan()` in `src/core.ts` decides "conflict" with one expression: `actual !== before && actual !== digest`. It cannot tell a file only SAP changed (L = B) from a file both sides changed. Its `deleted` list mixes two different facts: files the developer removed locally (kept on SAP by rule) and files a teammate added on SAP. The tree in `planRows()` (`src/flow.ts`) inherits both confusions, and every teammate edit blocks Incremental. When no baseline exists the plan compares directly and silently overwrites differing files after confirmation (ADR 2026-12-15); the user is not told that a teammate's change cannot be told apart from their own.

## Goals & Non-Goals

**Goals**: one pure, exhaustively tested definition of the six states; the planner and the tree use it; the no-baseline risk is stated; remote changes to non-bundled files stop blocking (D1).

**Non-Goals**:

- Changing the direct-comparison ADR. Superseding it needs its own ADR (roadmap 050-A keeps it).
- History rows, restore and journal schema (roadmap 070-A/070-B).
- The live review surface, stale-row protection and multi-select (spec 038).
- Merge (spec 039) and partial selection (spec 040).
- The unified sidebar status and its counts (spec 026); this spec only adds remote changes to the count `showPlan()` already sets.
- Preload replacement and skip rules (specs 029, 030).

## Proposed Architecture

```text
planStage (deployment.ts) ──> plan(files, build, remote, base, full, direct)   core.ts
                                  │  index = digests(files); common = direct||!base ? undefined : base.index
                                  ├─ classifyAll({ local: index, remote, common })   sync.ts (pure)
                                  └─ returns lists (unchanged semantics) + states + remoteChanged (D1)
showPlan (deployment.ts) ──> planRows(... plan.states ...)                     flow.ts
                         ──> planSummary(... noCommon ...)                     flow.ts
deploy (core.ts) final check: remoteChanged paths compared with p.remote
```

`src/sync.ts` holds the state table and nothing else. `plan()` keeps the execution lists (`upload`, `conflicts`, `deleted`, `replaced`, ...) because `deploy()`, `reviewOf()`, `unfit()`, pull and the traces depend on them; it derives the D1 change from the verdicts. The classifier therefore runs inside `plan()`, side by side with the current rules in phase 2 and as their source for remote changes in phase 4.

## Alternatives Considered

1. **Rewrite `plan()` as a pure function of the verdicts in one step.** Rejected: `plan()` also carries the preload rules that specs 029 and 030 change in 0.3.5 and 0.3.6; replacing it wholesale would conflict with both and change every golden trace at once, with no phase where the output can be compared with the old one.
2. **Classify in `planRows()` only (presentation change).** Rejected: the tree would say "Remote change" while the deployment still blocked on it as a conflict, so text and behaviour would disagree; and Retry, Pull and the counts would keep the old meaning.
3. **Treat every remote change as non-blocking, bundled or not.** Rejected: the locally built `Component-preload.js` contains the old module, so uploading it silently reverts the teammate's edit at runtime.
4. **Keep every remote change blocking (labels only).** Kept as the fallback of Open Decision D1: no behaviour change, but the stated problem (a teammate edit blocks unrelated work) stays for non-bundled files.
5. **Store the remote index seen by a cancelled run as B for retries.** Rejected here for the reason the 2026-12-15 ADR gives (an index of every remote file in workspace history); it belongs to the journal work of 070-A.

## Risks & Mitigations

- **Silent drift kept on SAP (D1).** A non-bundled remote change stays on SAP after the deployment. Mitigation: it stays listed as Remote change after the run, the baseline keeps B, and the final verification requires SAP to still hold the planned remote digest, so a further change during the run fails verification.
- **Bundle-eligibility misjudged.** A non-standard file that the UI5 build bundles (custom `builder.componentPreload` paths) would be treated as non-bundled. Mitigation: the rule is by extension, wider than the default UI5 preload set; when spec 027's `layout(root)` (`src/ui5project.ts`) reports custom tasks, `plan()` runs in strict mode, in which every remote change blocks (phase 4, `strict` parameter; re-verify after spec 027).
- **Golden trace churn.** The no-baseline row appears in every trace planned against an existing BSP without baseline. Mitigation: phase 3 lists the expected change per trace; any other difference is a defect.
- **Function-length gate.** `planStage` is 150/150 and `planRows` 130/150. Mitigation: phase 0 extracts first.

## Open Decisions

- **D1. Do remote changes to non-bundled files stop blocking Incremental?** Options: (a) yes, as FR-008 (recommended; the developer's own work is not held up by an edit that the deployment does not touch, and nothing on SAP is overwritten); (b) no, labels only (Alternative 4). The plan below implements (a) in phase 4; with (b) phase 4 is skipped and the spec ends after phase 3.
- **D2. Wording of the no-baseline sentence.** Recommended: exactly "No common baseline. Concurrent edits cannot be identified." (from the roadmap). Alternative: append "Files that differ are overwritten." when the mode overwrites; the existing direct-mode sentence of `planSummary()` already says that, so the recommended default does not repeat it.
- **D3. Review each file before the first overwrite without a common baseline** (roadmap 050-A: "propose an explicit diff review before first overwrite"). Proposal only, not built here, because it changes the direct-comparison ADR's flow. Recommended: a later spec adds, to the confirmation of a first-comparison overwrite, a "Review differences…" button that opens Compare with SAP for each differing existing file before Continue is enabled. The owner decides in an ADR that supersedes or extends the 2026-12-15 ADR.

## Source Traceability

Sources: **Review** = the 0.3.4 code review and development plan to 1.0 (job 050-A with its state table, milestone 0.5.0, "How to measure a 10/10 product", engineering rules, verification table); **Plan** = the zero-rework execution plan (§1 guardrails and length budget, §2 job 035-C, §4 module map for 0.5.0); **Scripts** = the additional review test scripts (Scripts 2, 5 and 7). Status: Covered, Fixed (added or completed in this revision), Departs (with the reason), N/A.

| Source                            | Item                                                                                                                                                                                  | Spec ref                                            | Status  | Note                                                                                                                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review 050-A                      | A remote-only edit to a tracked file appears as a conflict; SAP-only additions share a list with local removals                                                                       | US1, FR-006                                         | Covered |                                                                                                                                                                                                                       |
| Review 050-A, Plan §4             | Headless classifier in `src/sync.ts`; `core.ts` keeps execution                                                                                                                       | FR-001, Proposed Architecture                       | Covered |                                                                                                                                                                                                                       |
| Review 050-A                      | Used by Preview, Deploy, Retry and Simulation                                                                                                                                         | FR-005, Phase 2 (`plan()` serves all four)          | Covered |                                                                                                                                                                                                                       |
| Review 050-A                      | Used by Pull                                                                                                                                                                          | Phase 3 (`pullRows()` accepts remote-change rows)   | Covered |                                                                                                                                                                                                                       |
| Review 050-A                      | Used by History                                                                                                                                                                       | Non-Goals                                           | Departs | `src/extension.ts:showRows()` builds History rows from `Entry` (result, planned, completed), which stores no per-path B, L or R; classifying a past run needs the journal schema of roadmap 070-A (specs 043 and 044) |
| Review 050-A                      | Union of known paths; B proven common, L staged local, R current SAP; proven absence, unknown history and failed read kept apart; absence comparable only with complete evidence      | FR-002, FR-003, FR-004                              | Covered |                                                                                                                                                                                                                       |
| Review 050-A table                | Unknown: block deployment and explain how to retry                                                                                                                                    | FR-012, phase 2 and 3 tests                         | Fixed   | Draft defined the state but no blocking or text                                                                                                                                                                       |
| Review 050-A table                | L = R: zero writes; both absent: retire the path after reconciliation                                                                                                                 | US1 scenario 3, FR-014                              | Fixed   | Converged kind added; retirement through `p.next.index` stated                                                                                                                                                        |
| Review 050-A table                | First comparison: local-only, SAP-only or different; keep SAP-only paths; explain overwrite risk                                                                                      | US2, FR-006, FR-007                                 | Covered |                                                                                                                                                                                                                       |
| Review 050-A table                | Local change: add or modify; removed locally shows Kept on SAP                                                                                                                        | US1 scenario 4, FR-006                              | Covered |                                                                                                                                                                                                                       |
| Review 050-A table                | Remote change: compare and eligible pull; flag remote removal; never recreate automatically                                                                                           | US1, US3 scenario 3, FR-015                         | Fixed   | Removal rows offered Pull with nothing to pull                                                                                                                                                                        |
| Review 050-A table                | Conflict blocks normal deployment, including add/add, edit/delete, delete/edit                                                                                                        | US1 scenario 2, FR-003                              | Covered |                                                                                                                                                                                                                       |
| Review 050-A                      | Cross-product of absence and three digests plus unknown history and errors; one primary state per path                                                                                | SC-001, Phase 1 test                                | Covered | 125 cases against an oracle table                                                                                                                                                                                     |
| Review 050-A                      | Generated files marked separately                                                                                                                                                     | FR-004, edge case                                   | Covered |                                                                                                                                                                                                                       |
| Review 050-A                      | Surface drift even when the upload list is empty                                                                                                                                      | FR-013, phase 3 test                                | Fixed   | Was only in phase 4 (D1 = a)                                                                                                                                                                                          |
| Review 050-A                      | Keep the direct-comparison ADR until superseded; first Incremental or Retry without baseline may overwrite after explicit review                                                      | Non-Goals, US2                                      | Covered |                                                                                                                                                                                                                       |
| Review 050-A, Plan §4             | Show "No common baseline. Concurrent edits cannot be identified."; never "No conflicts"                                                                                               | US2, FR-007                                         | Covered |                                                                                                                                                                                                                       |
| Review 050-A                      | Keep Full explicit and outside the shortcut                                                                                                                                           | FR-009                                              | Covered | The shortcut is spec 042                                                                                                                                                                                              |
| Review 050-A, Plan §2 (035-C)     | Reuse the before and intended digests of R3 in the classifier; `X → B` and `L → L2` stay conflicts                                                                                    | FR-011, phase 2 test                                | Fixed   | Draft read a held consent as Local change without the blocked transitions                                                                                                                                             |
| Review 050-A                      | Preserve and test the disclosure of palette commands without a review ID (`test/commands.test.cjs`, "Deploy from the Command Palette still compares directly and says it overwrites") | US2 Independent Test, phase 3                       | Covered | The test is at `test/commands.test.cjs:190` at HEAD                                                                                                                                                                   |
| Review 050-A                      | Propose an explicit diff review before the first overwrite without a common baseline                                                                                                  | D3                                                  | Fixed   | A proposal for the owner, as the roadmap asks; not built here                                                                                                                                                         |
| Plan §1.1                         | `planStage()` 150/150: extract before touching                                                                                                                                        | Phase 0                                             | Covered |                                                                                                                                                                                                                       |
| Plan §1.1                         | `planRows()` 130/150: move new sync row builders into `src/sync.ts`                                                                                                                   | Phase 0, phase 3 (`syncRows()` in `src/flow.ts`)    | Departs | `src/sync.ts` stays pure and imports only types (FR-001) so the 125-case test needs no rows. The builders go into a new `src/flow.ts` helper, which keeps `planRows()` under 120 lines                                |
| Review verification table         | Planner: state cross-product and mutation counts                                                                                                                                      | SC-001, SC-002                                      | Covered |                                                                                                                                                                                                                       |
| Review 10/10 table                | Unchanged incremental writes 0; unreported overwrites 0                                                                                                                               | US1 scenario 3, US2, FR-007                         | Covered |                                                                                                                                                                                                                       |
| Review engineering rules          | Build, diff and snapshot logic agree on what was compared                                                                                                                             | Edge case "Line endings"                            | Covered | All three sides are `digest()` values, as in `plan()`                                                                                                                                                                 |
| Plan §1.2 rule 7                  | Golden traces reviewed line by line, never regenerated blindly                                                                                                                        | SC-003, phase 3 list                                | Covered |                                                                                                                                                                                                                       |
| Review 10/10 table                | Actionable failures: every refusal names what happened and the next action                                                                                                            | US3 scenario 2, FR-012, phase 3 texts               | Covered | Remote-change, conflict and unknown texts each end with the action (pull, compare, preview again)                                                                                                                     |
| Plan §1, Review engineering rules | Every-job rules                                                                                                                                                                       | Detailed Implementation Plan › Every-job guardrails | Fixed   |                                                                                                                                                                                                                       |
| Scripts, Script 7                 | `review-zero-rework-gate.cjs --assert` passes                                                                                                                                         | Every-job guardrails                                | Fixed   | `planStage` must leave the hotspot list after phase 0                                                                                                                                                                 |
| Scripts, Scripts 2 and 5          | `review-retry-pinning.cjs --assert` and `review-cts-and-preload.cjs --assert` still pass after the `plan()` changes                                                                   | Every-job guardrails                                | Fixed   | Both pass once specs 024, 025 and 028 to 030 are merged; this job must not regress the 035-C, 035-G and 036-A checks (`plan()` gains parameters with defaults only)                                                   |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `src/sync.ts`
- `test/sync.test.cjs`

Modified:

- `src/core.ts` (`plan()`, `deploy()`)
- `src/deployment.ts` (`resolveBundle()`/`computePlan()` extraction when spec 025 has not done it, the `direct` argument, `showPlan()`, `run()` blocked text, `Preview` type)
- `src/flow.ts` (`planRows()`, new `fileRow()`, `nextRow()`, `planSummary()`)
- `src/pull.ts` (`Pullable`, `pullRows()`)
- `test/core.test.cjs`, `test/flow.test.cjs`, `test/pull.test.cjs`, `test/commands.test.cjs`
- `test/traces/*.json` (only those named in phase 3 and 4, regenerated with `UPDATE_TRACES=1` after line-by-line review)
- `ARCHITECTURE.md` (module table: `sync.ts`), `USER-GUIDE.md` (Changes to Deploy groups), `CHANGELOG.md` (Unreleased)

Not touched: `src/extension.ts`, `package.json`, `README.md`, `specs/020-reliability-0.3.3/close-transport-gate.patch`.

### Phase 0 · Behaviour-preserving extractions

Spec 025 (phase 1) extracts `resolveBundle(x, review)` and `computePlan(x, { base, mode, last, bundle, remoteIndex })` from `planStage()`. When spec 025 is merged, skip step 1 and make the phase 2 change inside `computePlan()`. When it is not:

1. `src/deployment.ts`: do spec 025's phase 1 extraction exactly as that spec defines it (same names and signatures: `resolveBundle()` from `const kept = review && x.c.built?.get(canon);` through the end of the `const bundle = ...` statement; `computePlan()` from `const direct = ...` through the `plan(...)` call), so both specs converge on one shape.
2. `src/flow.ts`: move the inner `file()` builder of `planRows()` into a top-level `function fileRow(ctx: { root; source; files; remote; pulls; open }, n, note, icon, diff = false, pull = false): Row` with the identical body; `planRows()` calls it through a one-line closure.
3. Run `bash factory/checks.sh`; golden traces must be byte-identical. Commit "Planner: bundle and file row in helpers of their own".

### Phase 1 · The pure classifier (no wiring)

`src/sync.ts`:

```ts
export type Seen = string | null | undefined;
export type State =
  "unknown" | "unchanged" | "first" | "local" | "remote" | "conflict";
export type Kind =
  | "none"
  | "same"
  | "converged"
  | "gone"
  | "local-only"
  | "sap-only"
  | "different"
  | "add"
  | "modify"
  | "remove"
  | "add-add"
  | "edit-edit"
  | "edit-delete"
  | "delete-edit";
export type Verdict = { state: State; kind: Kind; generated: boolean };
export function classify(b: Seen, l: Seen, r: Seen, generated = false): Verdict;
export function classifyAll(x: {
  local: Index;
  remote: Index | undefined;
  common: Index | undefined;
  generated?: (n: string) => boolean;
  /** Paths whose remote read failed: classified with r = undefined (FR-012). */
  unread?: string[];
}): Map<string, Verdict>;
export const BUNDLED = /\.(js|xml|json|properties)$/i;
export const bundleEligible = (n: string) => n !== preload && BUNDLED.test(n);
```

`classify` rules, in order:

1. `l === undefined || r === undefined` → `{ unknown, none }`.
2. `l === r` → `unchanged`, kind `gone` when `l === null`, `converged` when `b !== undefined && b !== l`, else `same`.
3. `b === undefined` → `first`, kind `sap-only` when `l === null`, `local-only` when `r === null`, else `different`.
4. `r === b` → `local`, kind `add` when `b === null`, `remove` when `l === null`, else `modify`.
5. `l === b` → `remote`, kind `add` when `b === null`, `remove` when `r === null`, else `modify`.
6. otherwise `conflict`, kind `add-add` when `b === null`, `delete-edit` when `l === null`, `edit-delete` when `r === null`, else `edit-edit`.

`classifyAll`: path set = keys of `local` ∪ `remote ?? {}` ∪ `common ?? {}`; for each path `l = local[n] ?? null`; `r = remote ? remote[n] ?? null : undefined`; `b = common ? common[n] ?? null : undefined`; `generated` default `(n) => n === preload`. Use `Object.hasOwn` for every lookup (no prototype keys). Import `preload` from `./build` and `Index` from `./core` as types/constants only.

`test/sync.test.cjs` (failing first: the module does not exist):

- "classify: the full cross-product of unknown, absent and three digests has one state each" — loops b, l, r over `[undefined, null, "d1", "d2", "d3"]`, compares with an oracle written as a lookup table in the test (not by calling the rules in the same order), asserts 125 verdicts and that every state occurs.
- "classify: kinds of add/add, edit/delete, delete/edit and remote removal" — six named cases.
- "classify: L = R with another known B is unchanged/converged; with B equal it is unchanged/same".
- "classifyAll: the union of paths; a path only in the baseline and gone on both sides is unchanged/gone" .
- "classifyAll: no remote index makes every path unknown; no common index makes differing paths first" .
- "classifyAll: Component-preload.js is marked generated; a key named **proto** is classified, not inherited" .
- "bundleEligible: js, xml, json, properties yes; png, preload, css no".

Checkpoint: gate green; no other file changed.

### Phase 2 · `plan()` returns the verdicts (no behaviour change)

`src/core.ts` `plan()`:

- Parameter order: spec 025 adds the consent `c` as the sixth parameter of `plan()`. This spec adds one seventh parameter, an options object `o: { direct?: boolean; strict?: boolean; unread?: string[] } = {}`, instead of further positional parameters. Every existing caller, the review probes included (`plan(files, build, remote, base, full)`), keeps working. When spec 025 is not merged yet, this spec adds `c` with its default `NO_CONSENT` in the sixth place, exactly as spec 025 defines it, so both specs converge.
- `o.direct` (default `false`): the direct comparison of `computePlan()`.
- After `const index = digests(files)`: `const states = classifyAll({ local: index, remote, common: o.direct || !base ? undefined : base.index, unread: o.unread });`
- Consent outranks the classifier (FR-011). Right after `classifyAll()`, every path in `c.changed`, and every path of a legacy `overwrites` record (spec 025 passes both in `c.changed`), whose local digest differs from `remote[n]` gets `states.set(n, { state: "conflict", kind: "edit-edit", generated: n === preload })`. The conflict rule of spec 025 already puts these paths in `conflicts`, so the verdicts and the lists agree. For every other approved path the overlay (`confirmed()`) has set B to the approved `before`, and the classifier yields a conflict for `X → B`, `X → Y`, `X → absent` and `absent → Y` by itself.
- Unknown paths (FR-012): `result()` adds `unknown: string[]` (paths with state `unknown`, sorted). `deploy()` gains, before `repo.validate(t)`, `ensure(!p.unknown.length, "SAP's file list could not be read completely. Preview again.")`. `src/deployment.ts` stops the run in the same place a conflict stops it, before `chooseWriter()`, with that message and the count, and `nextRow()` shows the notice row of FR-012 instead of a Deploy row.
- `result()` adds `states` (a `Map`) and `noCommon: (o.direct || !base) && Object.keys(remote).length > 0`.

`src/deployment.ts` `computePlan()` (or `planStage()` before spec 025): pass `{ direct }` as the seventh argument of `plan(...)`.

Tests, `test/core.test.cjs` (failing first):

- "plan (Incremental): every conflict has state conflict or remote, every upload state local or first; under Full every local file is in upload whatever its state" over the existing fixtures of the file.
- "plan: direct mode classifies differing files as first comparison and sets noCommon".
- "plan: a new BSP (empty remote) without baseline does not set noCommon".
- "plan (Retry): spec 025's consent outranks the classifier" — `X → B`, `X → Y`, `X → absent`, `absent → Y` and `L → L2` are conflicts in both `conflicts` and `states`, and `X → L` is unchanged (FR-011; run with spec 025's `confirmed()` overlay and consent argument).
- "plan: an unknown verdict blocks deployment and names the paths" (FR-012; `classifyAll()` gains `unread?: string[]`, paths whose remote read failed, classified with `r = undefined`; `plan()` passes `o.unread` through, empty in every caller today; the test passes one path and asserts `p.unknown`, the refusal of `deploy()` and no write).
- "plan: a bundled file added on SAP is a remote change and spec 029's guard still keeps the preload blocked".

Checkpoint: gate green, traces byte-identical (no rows changed yet).

### Phase 3 · Rows and texts from the verdicts

`src/flow.ts`:

- `planRows()` input gains nothing new (it reads `p.states`, `p.noCommon`). Build groups in this order after `next`: an info row when `p.noCommon` — `{ label: "No common baseline", description: "concurrent edits cannot be identified", icon: "info" }`; Conflicts; **Remote changes** (`p.states` entries with state `remote` whose path is not in `p.conflicts` under D1 phase 4, and in phase 3 the `remote` entries that are in `p.conflicts` are listed under Remote changes instead of Conflicts); Upload; Kept on SAP (only `local/remove` and `first/sap-only` verdicts of `p.deleted`); Unchanged.
- Conflict note by kind: `edit-edit` "changed here and on SAP", `delete-edit` "deleted here, changed on SAP", `edit-delete` "changed here, deleted on SAP", `add-add` "added here and on SAP".
- Remote change note by kind: `modify` "changed on SAP, not here", `remove` "deleted on SAP, not here", `add` "added on SAP". Rows offer `pull` context when `canPull`, `fdm.diff` for text, exactly as conflict rows do today (`fileRow(..., true, true)`); group `context` "conflicts" stays only on the Conflicts group.
- `nextRow()`: when the plan is blocked only by remote-kind entries, label `plural(n, "file") + " changed on SAP"`, description "compare or pull them, then deploy"; when blocked by conflict-kind entries keep today's text. When nothing is to be uploaded, nothing blocks and at least one verdict is `remote` (FR-013), the row is `{ label: plural(n, "file") + " changed on SAP", description: "nothing to upload · compare or pull them", icon: "info" }`, never "Up to date"; phase 4 reuses this row for `remoteChanged`.
- Unchanged group: `converged` paths carry the note "same here and on SAP" (FR-014).
- Remote-change rows of kind `remove`: `fileRow(..., true, false)` (Compare, no Pull) with the FR-015 note.
- New group rows (Remote changes, the notice rows of FR-007 and FR-012) are built by a new top-level helper `syncRows(p, ctx)` in `src/flow.ts`, so `planRows()` stays under 120 lines after phase 0.
- `src/deployment.ts` `showPlan()`: when nothing is to be uploaded and at least one verdict is `remote` (FR-013), the `upToDate` text becomes `"Nothing to upload to " + bsp + ": " + plural(n, "file") + " changed on SAP are listed under Remote changes."`, used unchanged by `run()` and `previewEnd()`; phase 4 reuses it for `remoteChanged`.
- `src/deployment.ts` `previewEnd()` and `run()` blocked notifications: when every blocking entry has a remote verdict, the text is `plural(n, "file") + " changed on SAP, not here. Compare or pull them in Changes to Deploy."` (preview) and the User Story 3 wording (deploy); otherwise unchanged.
- `planSummary()`: when `noCommon`, add the sentence "No common baseline. Concurrent edits cannot be identified." directly before the existing direct-mode sentence.

`src/pull.ts`: `Pullable` gains an optional `remote?: string[]` (existing fixtures in `test/pull.test.cjs` and `test/names.test.cjs` stay valid without it); `pullRows()` accepts a single `file` that is in `conflicts`, `kept` or `remote ?? []`; `all` stays conflicts only. Test (failing first), `test/pull.test.cjs`: "pullRows: a remote-change row can be pulled; all still means conflicts only".
`src/flow.ts` `planRows()` returns `pulls.remote` = names listed under Remote changes. `src/deployment.ts` `Preview` gains `remote: string[]` (spread from `pulls` in `showPlan()`, no new line).

Tests (failing first), `test/flow.test.cjs`:

- "planRows: a file only SAP changed is under Remote changes with Pull, not under Conflicts".
- "planRows: conflict notes name add/add, edit/delete and delete/edit".
- "planRows: a file added on SAP is under Remote changes, a local removal under Kept on SAP".
- "planRows: no common baseline against an existing BSP adds the notice row; against an empty BSP it does not".
- "planSummary: no common baseline states the sentence and never says there are no conflicts".
- "planRows: a file added on SAP and nothing to upload is never Up to date" (FR-013, independent of D1).
- "planRows: a converged file is under Unchanged with its note; a remote removal offers Compare and no Pull" (FR-014, FR-015).
- "planRows: an unknown verdict shows the retry notice and no Deploy row" (FR-012).
  `test/commands.test.cjs`: extend "Deploy from the Command Palette still compares directly and says it overwrites" to assert the sentence in `confirm.detail` and the row label in `ed.views[2]` rows.

Golden traces: regenerate with `UPDATE_TRACES=1 npm test`, then review `git diff test/traces/` file by file. Expected changes, and no others:

- `sim-import-conflict.json`, `sim-import-kept.json`: `Component.js` (teammate edit after an import, L = B, R ≠ B) moves from "Conflicts (1)" to "Remote changes (1)" with the note "changed on SAP, not here"; the next row's description becomes "compare or pull them, then deploy · source files"; the warning notification becomes the remote wording.
- `flow-pull.json`: the warning notification line becomes the remote wording.
- Every trace whose run plans against a BSP that already has files and no baseline (the `setup()` fixture of `test/commands.test.cjs` with the existing simulated `ZREVIEW`, and any live trace planned before its first baseline): one added row "No common baseline · concurrent edits cannot be identified" after the next-step row, and the sentence in the log heading and confirmation detail. Record the list of these files in the job's review notes.
  Any other changed line is a defect to fix, not to accept.

### Phase 4 · Remote changes to non-bundled files do not block (D1 = a)

`src/core.ts` `plan()`:

- `o.strict` (default `false`). `computePlan()` passes `strict: true` when spec 027's `layout(root)` reports custom tasks or any other rebuild reason (the layout is already read by `prepare()`; spec 027 returns it on the bundle); before spec 027 it passes `false`.
- In the loop over `index`, before `if (conflict) conflicts.push(name)`: `const v = states.get(name)!; const soft = !full && !strict && v.state === "remote" && !(bundleEligible(name) && v.kind !== "add");` When `soft`: push to a new list `remoteChanged`, `continue` before the upload/unchanged branch and do not push to `conflicts`.
- In the loop over `old` (local removals): unchanged.
- In the loop over `current` keys not local and not in `old`: when `common` is defined these are `remote/add`: push to `remoteChanged` instead of `deleted`; when `common` is undefined keep `deleted` (first/sap-only, Kept on SAP).
- `result()` adds `remoteChanged`.

`src/core.ts` `deploy()`: final check becomes `Object.entries(p.next.index).every(([n, h]) => end[n] === (p.remoteChanged.includes(n) ? p.remote[n] : h))`. The baseline (`p.next`) is unchanged, so it keeps L (= B) for those paths.

`src/flow.ts` `nextRow()`: when `p.upload` is empty, `p.conflicts` is empty and `p.remoteChanged` is not, the row is `{ label: plural(n, "file") + " changed on SAP", description: "nothing to upload · compare or pull them", icon: "info" }`, never "Up to date". `src/deployment.ts` `showPlan()`'s `upToDate` text becomes, in that case, `"Nothing to upload to " + bsp + ": " + plural(n, "file") + " changed on SAP are listed under Remote changes."` (used by `run()` and `previewEnd()` unchanged).
`src/deployment.ts` `run()`: the blocked notification uses the remote wording of User Story 3 when every entry of `p.conflicts` has verdict `remote`; `showPlan()` count becomes `p.upload.length + (p.full ? 0 : p.conflicts.length + p.remoteChanged.length)` (re-verify after spec 026, which owns the count).

Tests (failing first), `test/core.test.cjs`:

- "plan: a remote change to a png is neither upload nor conflict; a local edit elsewhere still uploads with the preload".
- "plan: a remote change to a controller stays a conflict".
- "plan: a remote removal of a png is not recreated; a remote addition is a remote change, not kept".
- "plan: Full uploads remote-changed files as before".
- "plan: in strict mode a remote change to a png stays a conflict".
- `test/flow.test.cjs` "planRows: only remote changes and nothing to upload is never Up to date".
- "deploy: final verification accepts SAP's planned digest for remote-changed paths and fails when it changed during the run".
  `test/commands.test.cjs`:
- "a teammate's png edit does not block an Incremental of another file; SAP keeps the png" — Simulation, asserts 2 writes, simulated index of the png unchanged, history result Verified, a following Preview lists it under Remote changes.

Docs: `USER-GUIDE.md` section on Changes to Deploy (the groups and what each offers), `ARCHITECTURE.md` module table row `sync.ts | The three-way state of each path (B, L, R) and its kind; pure`, `CHANGELOG.md` Unreleased entries for phase 3 and 4.

### Every-job guardrails and acceptance commands

These apply to every phase of this job (execution plan §1, review "Engineering rules for every job" and "Verification and handoff").

- **Failing first**: each new test is run against the code before its phase and fails there for the stated reason; the red run is recorded in `factory/jobs/<job>/`.
- **Function length**: a function at 120 lines or more is not extended without a behaviour-preserving extraction commit first (golden traces byte-identical); the handoff lists `node factory/lengths.cjs 120`.
- **Boundaries**: only `src/extension.ts` imports `vscode`; editor state goes through `src/ui.ts`; nothing from the project's workspace (`js-yaml`, `@ui5/*`) is loaded into the extension host.
- **Digests**: local-file guards, build reuse and stored content compare raw SHA-256 plus byte length (`hash()`); `digest()` (CRLF-normalised) only for comparisons with SAP.
- **Messages**: reviewed user text through `ensure()`/`Shown`; SAP text through `plain()`; no raw server output, no credentials in fixtures, no telemetry.
- **Tests**: secrets from `crypto.randomUUID()` (never `"pw"`), canonical paths with `fs.realpathSync.native`, `--sync=off` kept in `test/run.cjs`.
- **Coupled files**: `CHANGELOG.md` (Unreleased) and, where affected, `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md`. After a change to `README.md`, `package.json`, `src/cts.ts` or `test/sap.test.cjs`, run `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` and refresh the patch in the same commit. Protected files (`factory/checks.sh`, `factory/config.json`, `.specify/memory/constitution.md`) are not edited; nothing is pushed, published or merged to `main`.
- **Traces**: never `UPDATE_TRACES=1` to silence a difference; `git diff test/traces/` is reviewed line by line and every changed line is justified.
- **SAP**: preview, compare, baseline adoption and health checks cause zero mutations, counted by operation (HTTP methods do not identify side effects); every mutation has explicit consent, a real `If-Match`, `corrNr` where required and a readback; never delete on SAP or release a request.
- **Evidence**: owner-reported live, loopback mock, Simulation and editor-host results stay separately labelled; a missing host or system is recorded as pending, never as passed.
- **Acceptance commands** (the review probes are kept outside the checkout, in `$PROBES`):

  ```sh
  npm run build && node --test test/sync.test.cjs test/core.test.cjs test/flow.test.cjs test/pull.test.cjs test/commands.test.cjs
  bash factory/checks.sh
  node "$PROBES/review-zero-rework-gate.cjs" --assert
  node "$PROBES/review-retry-pinning.cjs" --assert
  node "$PROBES/review-cts-and-preload.cjs" --assert
  ```

  The zero-rework gate must report 0 failures and no new hotspot warning for a function this job touched.

- **Handoff**: the roadmap's seven-part report (job and commit; outcome; files and decisions; criteria → tests → results; SAP mutations and local data; skipped checks and evidence still needed; risks and next job).

### Test Plan summary

| File                     | Test                                                                                                                                                                                     | Asserts                                        |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `test/sync.test.cjs`     | cross-product                                                                                                                                                                            | 125 combinations, one state each, oracle table |
| `test/sync.test.cjs`     | kinds, union, unknown, generated, bundleEligible                                                                                                                                         | as named in phase 1                            |
| `test/core.test.cjs`     | states agree with lists; direct and empty BSP `noCommon`; consent outranks the classifier on Retry; unknown blocks; bundled remote add keeps spec 029's guard                            | phase 2, FR-011, FR-012                        |
| `test/core.test.cjs`     | non-bundled remote change, bundled remote change, remote removal/addition, Full, final verification                                                                                      | phase 4                                        |
| `test/flow.test.cjs`     | Remote changes group, conflict notes, Kept on SAP split, notice row, summary sentence, never Up to date with remote changes, converged note, remote removal without Pull, unknown notice | phase 3, FR-012 to FR-015                      |
| `test/commands.test.cjs` | palette deploy carries the sentence; teammate png edit does not block                                                                                                                    | phases 3, 4                                    |

Every new test is run against the code before its phase and must fail there for the stated reason; record the red run in `factory/jobs/037-sync-classifier/`.
