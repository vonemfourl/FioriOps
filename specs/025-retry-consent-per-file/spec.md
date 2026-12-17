# Feature Specification: A retry overwrites only what the user approved

**Feature Branch**: `025-retry-consent-per-file`

**Created**: 2026-12-17

**Status**: Draft (review round 1 resolved on 2026-12-17: `review/goldfish_review_report.md`)

**Input**: Review of 0.3.4 (finding R3, job 035-C): "The common version was B. SAP held X when the user approved overwrite with L. After cancellation, a colleague restored B. Retry queued L with zero conflicts."

## Problem Statement

When a deployment would overwrite files that changed on SAP, the user confirms it ("Overwrite 2 files that changed on SAP?"). If that run is cancelled or interrupted, a retry reuses these approvals for the files still to upload. The history entry stores, per approved file, only the digest SAP held then (`Entry.overwrites`). On a retry, `planStage()` keeps only the approvals that SAP still matches (`src/core.ts:unchangedSince`) and overlays them on the baseline (`src/core.ts:confirmed`). Every other approved file is compared with the old baseline again.

The retry has four gaps:

1. **A colleague restores the baseline value.** The approval no longer matches (SAP holds B, not X), so it is dropped. The baseline says B and SAP says B, so `plan()` sees no change on SAP and uploads L over the colleague's B without a conflict. The question then reads "Deploy N files …?", or "Overwrite N files …" only when other approved files remain; the restored file is not counted.
2. **A local change after the approval.** The approval does not record what was to be written. A project file changed after the approval (L to L2) is uploaded under the old approval.
3. **The preload rule.** The same overlay feeds the preload rule of `plan()` (Glossary). A run's own completed uploads make its condition "SAP holds another source equal to the project's that differs from the baseline" true, so a preload that a colleague changed again after the approval is put under `replaced` instead of blocking.
4. **Approvals are lost after one retry.** A cancelled run does not move the baseline (only a verified run does, `src/deployment.ts:deployed`). The entry of a retry keeps only the approvals SAP still matched, so an approved file that the cancelled run already wrote, or that the user deleted locally, is forgotten. A later retry compares it with the old baseline: gap 1 again, one retry later.

### Glossary

- **Base commit**: `caf4d05`, the commit this spec was reviewed and verified against. Every "at the base commit" below means it; the failing-first reasons were also observed at `59b0790`.
- **Approval**: the user's yes to overwrite one file that changed on SAP, given in the confirmation of a run. The history entry stores it per file: `Entry.approved` from 0.3.5, `Entry.overwrites` before.
- **Retry**: **Continue Deployment** or **Retry Interrupted Deployment** (command `fdm.retry`). It continues the newest cancelled or interrupted run of the target (after spec 024, the run its button names). A retry always plans as Incremental (`src/flow.ts:fixedMode`).
- **Baseline**: the digests of the last verified deployment from this workspace (`Base` in workspace state).
- **Direct mode**: a retry or a first Incremental without a baseline compares the project directly with SAP (`docs/adr/2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md`).
- **Inventory**: SAP's digest of every file of the BSP, read during planning (`remoteIndex`).
- **`digest()` and `hash()`** (`src/build.ts`): `digest()` is the SHA-256 of text with line ends normalized, the form of SAP's inventory; `hash()` is the SHA-256 of the raw bytes.
- **Plan lists** (`src/core.ts:plan`): `conflicts` (changed on SAP since the baseline, and not to the project's content), `upload`, `deleted` (on SAP but not in the project: kept on SAP), `replaced` (a generated preload that changed on SAP and is overwritten by the one built here, named in the question), `needsFull` (no baseline and not Full).
- **Preload rule**: in a run that is not Full, a `Component-preload.js` that is the only conflict moves to `replaced` when SAP holds another source equal to the project's that differs from the baseline, or when the last conflicting source was just pulled (`docs/adr/2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md`).
- **Blocked**: a plan with `needsFull`, or with a conflict in a run that is not Full (`src/deployment.ts:showPlan`). `run()` then shows a warning and returns before `chooseWriter()`: no transport request is chosen or created and nothing is written.
- **Loopback tests**: `test/live.test.cjs` runs the commands against the fake SAP of `test/fake-sap.cjs` on a loopback HTTPS server; `test/commands.test.cjs` runs them against Simulation. Neither is evidence about a real SAP system.
- **Probe**: the owner's review test scripts `review-retry-pinning.cjs` (Script 2) and `review-zero-rework-gate.cjs` (Script 7). They are kept outside the repository; `<probes>` below is the folder the owner keeps them in.
- R3, R5 and R6 are findings of the owner's review of 0.3.4; 035-B, 035-C and 050-A are jobs of the owner's execution plan.

## Goals & Non-Goals

### Goals

- Store, per approved file, the SAP digest the user saw (`before`, `null` when absent) and the digest that was to be written (`intended`, `null` when the file is not in the project).
- On a retry, plan every approved file against its `before` value, or against the project's current digest once the project's file is no longer `intended`. With `plan()`'s existing conflict rule this gives, per approved file, with SAP's digest `r` and the project's digest `l`:
  1. `r` equals `l`: nothing to write and no block, also when `l` changed after the approval.
  2. `l` is `intended` and `r` is `before`: the approval holds. The file is uploaded and counted in "Overwrite N files …".
  3. The file is not in the project and `r` is `before`: nothing is written, the file stays on SAP, no block.
  4. Anything else is a conflict, so the retry is blocked before any transport request, write or app index request: SAP changed since the approval (to the baseline value, to a third value, deleted or created), or the project changed and SAP does not hold the new content.
- An approved `Component-preload.js` is never moved to `replaced`.
- The entry of a retry keeps every approval of the run it continues, unchanged, plus the ones it adds.
- Entries written by 0.3.4 and earlier (`overwrites` only) are read as approvals with `intended: null`: such a file in the project blocks unless SAP already holds the project's file.
- A blocked retry says that approved files changed since the approval, on SAP or in the project.

### Non-Goals

- Which run a retry continues: spec 024.
- Skipping an identical generated preload (R6, spec 030) and preload replacement with modules only on SAP (R5, spec 029). The existing case where an unapproved preload conflict is moved to `replaced` because of the run's own uploads is R5's; this spec exempts only approved preloads.
- Changing Full: Full asks its own question and stores new approvals.
- A per-file "approve again" dialog on retry. A blocked retry sends the user to Preview and Full, as a conflict does today (OD-2 records an alternative).

## User Scenarios & Testing

### User Story 1 - A colleague's reversion blocks the retry (Priority: P1)

**Why this priority**: it is the reported defect R3: a colleague's change on SAP is overwritten without a question.

**Independent Test**: engine matrix rows 1–6 and the loopback test "live: a colleague's reversion after a confirmed overwrite blocks Continue Deployment".

**Acceptance Scenarios** (baseline B; the user approved overwriting SAP's X with L; the project holds L unless stated; **When** the run is continued):

1. **Given** SAP now holds B, **Then** nothing is uploaded, no transport request is chosen or created, and the warning reads "1 file you confirmed to overwrite changed since that confirmation, on SAP or in your project. Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite it."
2. **Given** SAP holds Y, **Then** the retry is blocked with the warning of scenario 1.
3. **Given** the file was deleted on SAP, **Then** the retry is blocked with the warning of scenario 1.
4. **Given** the approval recorded the file as absent on SAP and SAP now holds any version, **Then** the retry is blocked with the warning of scenario 1.
5. **Given** SAP still holds X, **Then** L is uploaded after "Overwrite 1 file that changed on SAP?".
6. **Given** SAP already holds L (the cancelled run wrote it), **Then** the file is neither uploaded nor counted in the question.
7. **Given** the first retry found the file already written (scenario 6) and was cancelled too, and SAP then changed the file again, **When** the run is continued a second time, **Then** the retry is blocked with the warning of scenario 1.
8. **Given** one approved file changed on SAP since the approval and two files that were never approved changed on SAP since the baseline, **Then** the warning reads "1 file you confirmed to overwrite changed since that confirmation, on SAP or in your project, and 2 other files changed on SAP since your last deployment. Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite them."
9. **Given** the cancelled run wrote L, and a colleague then restored SAP's file to X (the value the approval recorded), **Then** L is uploaded again after "Overwrite 1 file that changed on SAP?", without a block. This follows Goals rule 2 by design: SAP holds what the user confirmed to overwrite, and the question names the file.

### User Story 2 - A local change after the approval blocks the retry (Priority: P1)

**Why this priority**: it is the second half of R3's fix: a retry may overwrite only while both the prior state and the intended content still match.

**Independent Test**: engine matrix rows 7–8 and the loopback test "live: a local change of a confirmed file blocks Continue Deployment".

**Acceptance Scenarios** (set-up of Story 1; **When** the run is continued):

1. **Given** SAP still holds X and the project's file is now L2, **Then** the retry is blocked with the warning of Story 1.
2. **Given** SAP holds L2 because a colleague deployed exactly the user's new content, **Then** nothing is written for that file and it does not block (nothing would be overwritten).
3. **Given** a project file that was not approved changed, **Then** it is uploaded as in any retry (no new block).
4. **Given** the change of scenario 3 alters the generated `Component-preload.js` and the preload was approved, **Then** the preload's digest is no longer `intended` and the retry is blocked.

### User Story 3 - A generated preload changed again on SAP stays a conflict (Priority: P2)

**Why this priority**: it needs an approved preload and a colleague's second deployment between the cancel and the retry; the effect is that of Story 1 for one generated file.

**Independent Test**: engine matrix row 15.

**Acceptance Scenarios**:

1. **Given** a cancelled Full that approved overwriting SAP's preload PX and uploaded a source file before the cancel, **When** a colleague deploys again (SAP preload PY) and the run is continued, **Then** the preload is a conflict, not `replaced`, and nothing is uploaded.

### User Story 4 - Older history entries return to review (Priority: P2)

**Why this priority**: it affects only runs cancelled with 0.3.4 and continued after the update.

**Independent Test**: engine matrix rows 13–14 and the Simulation test "an entry from 0.3.4 with only overwrites blocks Continue Deployment".

**Acceptance Scenarios**:

1. **Given** a cancelled entry written by 0.3.4 (`overwrites` only), **When** it is continued, **Then** each approved file in the project that SAP does not already hold as the project has it blocks with the warning of Story 1; a file SAP already holds as the project has it is skipped; an approved file not in the project blocks only when SAP changed it since the approval.

### User Story 5 - A retry without a baseline keeps to the approvals too (Priority: P2)

**Why this priority**: it is this spec's extension of the owner's fix to direct mode (OD-1 (a)); a Full without a baseline turns every file that differs on SAP into an approval.

**Independent Test**: the Simulation tests "a Continue Deployment without a baseline is blocked when SAP changed a confirmed file again" and "a Continue Deployment without a baseline asks again to overwrite a confirmed file SAP still holds".

**Acceptance Scenarios** (no baseline; a Full approved overwriting SAP's `Component.js` C and `manifest.json` M and was cancelled after `Component.js`; **When** the run is continued):

1. **Given** SAP's `manifest.json` is now M2, **Then** the retry is blocked with the warning of Story 1.
2. **Given** SAP still holds M, **Then** the question reads "Overwrite 1 file that changed on simulated SAP?" (0.3.4 asked "Run the simulated deployment?"), and `manifest.json` and the preload are uploaded.

### Edge Cases

- **Files not in the project.**
  - A Full also approves files that were deleted locally and changed on SAP. They are conflicts there and are kept on SAP (deployments never delete). Their approval is recorded with `intended: null`. A retry plans them against `before`: no block while SAP still holds the approved version, a conflict once SAP changed it since.
  - An approved file that the user deleted locally after the approval is handled the same way: nothing is written for it, and it blocks only when SAP changed it since.
  - A file with `intended: null` that is back in the project is a local change (Goals rule 4, unless SAP holds it).
- **Retry without a baseline** (direct mode): the approvals apply (OD-1 (a)). Files without an approval keep the direct comparison.
- **Line endings.** `before` and `intended` are `digest()` values, because they are compared with SAP's inventory, which `src/core.ts:deploy` also reads back with `digest()`. A change of line endings only is therefore not a local change here: SAP stores the same text (`docs/adr/2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md`). A raw `hash()` is not comparable with SAP's digests.
- **Several retries.** A retry that is cancelled again records every approval of the run it continues, unchanged, plus one per file of its own `conflicts ∪ replaced`. Approvals therefore last for the chain of retries. A Full, Incremental or Preview reads none (`modeOf()` sets `last` only for a retry), and a verified run moves the baseline.
- **Preview after a retry's source switch.** A preview asks nothing and applies no approval (as today).
- **A malformed approval.** A `before` or `intended` that is neither a string nor `null` is read as `null`. The file then blocks unless SAP holds the project's file, or nothing is written for it.

## Requirements

### Functional Requirements

- **FR-001**: A new history entry MUST record `approved: { [path]: { before: string | null; intended: string | null } }`: every approval of the continued run as `approvals()` reads it (FR-002), unchanged, plus, for each path in its plan's `conflicts ∪ replaced`, `before` = SAP's digest at planning (`null`: absent) and `intended` = the project's digest (`null`: not in the project). It MUST NOT write `overwrites` any more.
- **FR-002**: A retry that is not a preview MUST read the continued entry's approvals with `approvals()`: `approved` when present, else each `overwrites` entry `n: h` as `{ before: h, intended: null }`. A field that is neither a string nor `null` is read as `null`.
- **FR-003**: A retry MUST plan every approved path against the value `consent()` gives it: the project's digest when the path is in the project and that digest differs from `intended`, else `before` (`null`: absent). `confirmed()` overlays these values on the baseline, or in direct mode on SAP's inventory, whether or not SAP still holds `before`.
- **FR-004**: `plan()` MUST NOT move an approved `Component-preload.js` from `conflicts` to `replaced`.
- **FR-005**: A blocked retry MUST end before `chooseWriter()`: no transport request question, no second transport check, no request creation, no write and no app index request.
  - Note: the read-only transport check of planning stays. `planStage()` calls `repo.validate()` on a read-only `FilestoreRepository`, which sends one `POST /sap/bc/adt/cts/transportchecks` before the plan exists (`src/sap.ts:validate`). It changes nothing on SAP.
- **FR-006**: When a blocked plan has at least one conflict that is an approved path, the warning MUST be: `plural(N, "file")` + " you confirmed to overwrite changed since that confirmation, on SAP or in your project" + (when M > 0: ", and " + `plural(M, "other file")` + " changed on SAP since your last deployment") + ". Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite " + ("it." when N + M is 1, else "them."), with N the approved conflicts and M the other conflicts. Otherwise the warnings of the base commit stay as they are.
- **FR-007**: The question's overwrite count MUST be the number of distinct paths in `conflicts ∪ replaced ∪ approvedUploads(p, approved)`, where `approvedUploads()` lists the approved paths in `upload` whose SAP digest equals their `before`.
- **FR-008**: Retries of entries without approvals, Full, Incremental, Preview and Use SAP Version as Baseline plan exactly as before.

### Key Entities

- **Approved** (`src/core.ts`, new): `Record<string, { before: string | null; intended: string | null }>`, digests in `digest()` form.
- **Overwrites** (`src/core.ts`, existing): `Record<string, string | null>`, a digest per path, `null` for absent. It is the type of 0.3.4's `Entry.overwrites` and of the overlay that `consent()` returns.
- **Entry** (`src/deployment.ts`): gains `approved?: Approved`; `overwrites?: Overwrites` stays readable for older entries.

## Success Criteria

- **SC-001**: Each failing-first test of the Test Plan fails at the base commit for the reason recorded for it, and passes after Phase 4.
- **SC-002**: The engine matrix rows 1–7 repeat the probe's checks `035-C.1`–`035-C.7` case for case (mapping in Source Traceability) and pass. The probe's `035-B` lines still print `PASS` (spec 024). The probe's `035-C` part and the `--assert` exit code of Script 2 are not criteria (OD-3).
- **SC-003**: Existing tests pass. Two change, as listed under "Existing tests whose expectation changes"; their intent is unchanged.
- **SC-004**: `bash factory/checks.sh` passes. `node factory/lengths.cjs 115` (it lists functions longer than 115 lines) lists none of `planStage`, `resolveBundle`, `computePlan`, `run`, `chooseWriter`, `newJournal`, `plan`, `approvals`, `consent`, `approvedUploads` and `blockedText`. The owner's `review-zero-rework-gate.cjs --assert` reports 0 failures and no longer lists `planStage` within 15 lines of the 150-line cap.

## Assumptions

- The UI5 build of an unchanged project produces the same `Component-preload.js` bytes. The existing loopback test of a continued Full relies on it, and two builds of `test/freestyle` gave the same digest on 2026-12-17. For user projects this is not known (OD-4).
- Spec 024 has landed: a retry continues one pinned entry, available in `modeOf()` as `last`. Steps that read `last` are marked "re-verify after spec 024". They read only `last` (an `Entry` or `undefined`), so they also work with today's `modeOf()`.
- Spec 026 replaces the **Continue Deployment** row of Changes to Deploy and its text "continues with your current files"; both specs are planned for v0.3.5.

## Proposed Architecture

1. **Read** (pure, `src/core.ts:approvals`). The continued entry's `approved`, or its legacy `overwrites` as `{ before: h, intended: null }`, with malformed fields read as `null`.
2. **Overlay** (pure, `src/core.ts:consent`).
   ```text
   for each approved path n, with a = approved[n] and l = local[n] (null when absent):
     overlay[n] = (l !== null && l !== a.intended) ? l : a.before
   ```
3. **Plan.** `confirmed(ref, overlay)` sets each overlay value in the reference index, or deletes the path when the value is `null`. `ref` is the baseline, or in direct mode `{ index: remoteIndex, build: "" }`. `plan()`'s existing rule `conflict = actual !== before && actual !== digest` then gives the Goals' rules: against `before`, any change on SAP since the approval is a conflict unless SAP now holds the project's file; against `l` (the project changed), the rule becomes `actual !== l`, a conflict unless SAP already holds the new content; a path not in the project goes through `plan()`'s deleted-file rule (`current.get(n) !== h`), a conflict only when SAP changed it since.
4. **Preload guard.** `plan()` gets the approved paths as a new sixth parameter, `approved: readonly string[] = []`, used only by FR-004. Spec 029 appends its own parameter `inBundle` after this one and passes `undefined` for it in its tests; the default keeps that working.
5. **Record and count.** `newJournal()` writes `approved` (FR-001). `chooseWriter()` counts `approvedUploads()` (FR-007): a path in `upload` is either a held approval (SAP holds `before`) or a re-upload of content SAP already holds (a generated preload); only the first is an overwrite.
6. **Stop.** `run()` already returns before `chooseWriter()` when the plan is blocked; the warning comes from a new pure `blockedText()` in `src/flow.ts` (FR-006).

```mermaid
flowchart TD
  J["Entry.approved, or legacy Entry.overwrites"] --> A["approvals(entry)"]
  A --> C["consent(approved, local digests)"]
  C --> O["confirmed(baseline or SAP's inventory, overlay)"]
  O --> P["plan(files, build, remote, overlaid base, full, approved paths)"]
  A -->|approved paths| P
  P -->|blocked, an approved path among the conflicts| B["blockedText(): files you confirmed changed; nothing uploaded"]
  P -->|blocked, no approved path among the conflicts| B0["blockedText(): the warnings of the base commit"]
  P -->|not blocked| W["chooseWriter(): Overwrite N = conflicts ∪ replaced ∪ approvedUploads"]
  W --> NJ["newJournal(): approved = continued run's approvals ∪ this plan's conflicts and replaced"]
```

## Alternatives Considered

1. **Keep `unchangedSince()` and add a special case for "SAP equals the baseline".** Rejected: it fixes X→B only. X→absent with a baseline that also lacked the file, and absent→B, need their own cases; the overlay of the approved value covers all of them with the rule `plan()` already has.
2. **Force every approved file whose SAP digest changed into `conflicts` after `plan()`.** Rejected: `plan()` has already applied the preload rule and built the upload list by then; patching its result duplicates its rules.
3. **Store the raw `hash()` of the bytes as `intended`.** Rejected: `intended` is compared with SAP's inventory and with what `deploy()` reads back, both in `digest()` form. A raw hash would block a retry after a line-ending-only change that SAP stores identically.
4. **Ask a new per-file question on retry instead of blocking.** Rejected for this release: a question about a change on SAP needs a dialog listing what changed on which side, and Preview plus Full already review changes. Blocking sends the user there with nothing written. A count-only question for project-side changes is OD-2 (c).
5. **Ignore legacy `overwrites` (treat them as no approval).** Rejected: the files would then compare with the old baseline, which is the R3 defect itself for entries written by 0.3.4.
6. **Leave retries without a baseline as the ADR says.** Offered as OD-1 (b). Rejected as default: a Full without a baseline turns every file that differs on SAP into an approval, and its retry would keep overwriting a file a colleague changed after the approval.
7. **A second conflict rule in `plan()` for files whose project content changed (`actual !== digest`), with a `Consent` record of `before`, `changed` and `held`** (the first draft). Rejected: the overlay value `l` gives the same rule with `plan()` unchanged. Both were run against the compiled planner for every matrix row with the same results.
8. **Carry forward only the approvals that still hold, or re-anchor a written file as `{ before: intended, intended }`.** Rejected: the first loses the approvals of files the cancelled run wrote or the user deleted (gap 4); the second needs a rule per case. Carrying the original approval unchanged gives the intended result in every matrix row and in Story 1 scenarios 7 and 9 (scenario 9 asks again instead of blocking, by Goals rule 2).

## Risks & Mitigations

| Risk                                                                                                                                                                                                          | Mitigation                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A cancelled Full that approved the preload is blocked by any later local source edit, because the preload's digest changes. Users who cancel, fix a typo and continue must preview and run Full again.        | The warning says what to do; Full is one command and lists the files. OD-2 records the alternatives.                                                                                                                                                                                                                                                                                                                                                                            |
| A user build that is not byte-deterministic (a timestamp in a custom task, another tooling version) blocks every retry that approved the preload.                                                             | Not mitigated for user projects: the loopback tests detect it only for this repository's fixtures. Full remains the way out, and TROUBLESHOOTING names the symptom. OD-4 records the alternatives.                                                                                                                                                                                                                                                                              |
| Approvals act as consent to overwrite files on SAP without a new question (security).                                                                                                                         | An approval applies only within the retry chain of the run that asked it: Full, Incremental and Preview read none, and a verified run moves the baseline. The overlay fails closed: everything outside Goals rules 1–3 is a conflict, and malformed fields are read as `null`. `deploy()` reads the inventory again and refuses when it differs from the plan's (`src/core.ts:deploy`, `sameIndex(before, p.remote)`); every write carries an `If-Match` ETag. Neither changes. |
| Entries of a Full without a baseline cancelled with 0.3.4: after the update almost every approved file not yet written blocks (FR-002 with OD-1 (a)).                                                         | The CHANGELOG says so; one Full run ends it.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Conflict rows in Changes to Deploy say "changed on SAP since your last deployment" also for a project-side change.                                                                                            | The warning names both sides. 050-A's classifier takes `Approved` as an input (Source Traceability, row "Review, 050-A"), so the row can name the side there.                                                                                                                                                                                                                                                                                                                   |
| After a block, Preview and Full compare with the baseline again: a file a colleague restored to the baseline value is no longer marked as a conflict there, and Full overwrites it after "Deploy N files …?". | The blocked retry's own Changes to Deploy lists it as a conflict (`showPlan()` runs before the block), and the warning gives the count. Naming the files in the warning was not added: the rows already show them.                                                                                                                                                                                                                                                              |
| A colleague restores a file the cancelled run wrote to the exact value the approval recorded (Story 1 scenario 9): the retry overwrites it again without a block.                                             | It is not silent: the retry asks "Overwrite N files that changed on SAP?" and Changes to Deploy lists the file. A block would need a rule per written file (Alternative 8).                                                                                                                                                                                                                                                                                                     |
| The **Continue Deployment** row says "continues with your current files" although a local edit of an approved file now blocks.                                                                                | Spec 026 replaces that row in the same release (Assumptions); the USER-GUIDE states the rule.                                                                                                                                                                                                                                                                                                                                                                                   |
| `planStage` has no headroom (150/150).                                                                                                                                                                        | Phase 1 extracts `resolveBundle()` and `computePlan()` first, behaviour-preserving, before any change.                                                                                                                                                                                                                                                                                                                                                                          |
| History entries grow by two digests per approved file, and approvals accumulate over a chain of retries.                                                                                                      | At most the files of one BSP per entry; History keeps 100 entries. No file content is stored.                                                                                                                                                                                                                                                                                                                                                                                   |

## Open Decisions

- **OD-1: retries without a baseline.** (a) Apply the approvals to approved files of a direct-mode retry (amends `docs/adr/2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md` for approved files only). (b) Keep direct-mode retries as they are; only retries with a baseline use the approvals. Recommended: (a). Default (a) applied on 2026-12-17, owner may revisit; implemented by this spec.
- **OD-2: a preload or source file that changed only in the project.** (a) Block (matches "a changed local result must return to review"). (b) Treat a generated preload as held when SAP still holds its `before` and every source that changed is itself uploaded in this retry. (c) When SAP still holds `before` and only the project changed, ask again with the existing count question, extended by a clause such as "Overwrite 2 files that changed on SAP? 1 of them changed in your project since you confirmed." instead of blocking. Recommended: (a); (b) can follow with 029/030, (c) departs from the owner's "block all other changes". Default (a) applied on 2026-12-17, owner may revisit; implemented by this spec.
- **OD-3: the owner's probe `review-retry-pinning.cjs` as a gate.** The probe plans with `confirmed(base, unchangedSince(asked, remote), remote)`: it applies the filter that causes R3 before planning, and its approvals hold no intended digest. At the base commit its `035-C` part prints `PASS` for `035-C.1`, `.3`, `.4`, `.5` and `FAIL` for `.2`, `.6`, `.7`, and those three cannot pass as written. This spec deletes `unchangedSince` (its only callers, `confirmed()` and `planStage()`, are rewritten here; `test/` does not call it), so the probe's `035-C` part stops with `TypeError: unchangedSince is not a function`. Options: (a) the engine matrix rows 1–7 repeat `035-C.1`–`035-C.7` with the new API and are the gate; the probe is judged on its `035-B` lines only. (b) Keep `unchangedSince` exported for the probe: `.1`, `.3`, `.4`, `.5` keep printing `PASS` while `.2`, `.6`, `.7` still fail, and the filter that is the defect stays in the API. (c) The owner updates the probe's `035-C` part to call `approvals()`, `consent()` and the new `confirmed()` and `plan()` as the Test Plan does. Recommended: (a), with (c) whenever the owner wants the script itself green. Default (a) applied on 2026-12-17, owner may revisit.
- **OD-4: user builds that are not byte-deterministic.** (a) Keep `intended` as the digest of the built preload; document the symptom (Risks row 2, TROUBLESHOOTING). (b) For a generated preload, record a fingerprint of its inputs (the build-input fingerprint of `src/build.ts`, extended by spec 027) instead of its output digest. (c) Keep the cancelled run's built files and continue with those bytes when the sources are unchanged. Recommended: (a); (b) adds a second digest form next to `digest()` and must track the build's real inputs, (c) adds stored build state with its own invalidation. Revisit with specs 027 and 030. Default (a) applied on 2026-12-17, owner may revisit.

OD-1, OD-2 and OD-4 are recorded in the new ADR `docs/adr/2026-12-17-retry-consent-per-file.md`, where the owner can reverse them. OD-3's outcome is recorded in the Phase 6 handoff report.

## Source Traceability

Sources: **Review** = the owner's review of 0.3.4 (`FioriOps.md`); **Exec plan** = the zero-rework execution plan; **Test scripts** = the additional review test scripts. Counts: 29 covered, 1 partly covered and fixed, 5 missing and added, 9 deliberate departures (seven of them the probe's `035-C` checks, repeated case for case by repository tests; OD-3), 1 not this spec (spec 024); 45 rows.

| Source (doc + section)                        | Item                                                                                                                                                                                                                                                                                                        | Spec ref                                                                                                                                                                         | Status               | Note                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review, 035-C Observed                        | Common B, SAP X at approval, user approved L; after cancel a colleague restored B; retry queued L with zero conflicts; Y blocked                                                                                                                                                                            | Problem Statement gap 1; Story 1 scenarios 1–2; loopback test "live: a colleague's reversion …"                                                                                  | Covered              | Reproduced at the base commit with the set-up of that loopback test: the retry asks "Overwrite 1 file that changed on SAP?" and would upload L.                                                                                                                                                                                     |
| Review, 035-C Observed                        | "A generic confirmation still appears"                                                                                                                                                                                                                                                                      | FR-006 (Story 1 warning), FR-007 (count only approvals SAP still holds as approved)                                                                                              | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Review, 035-C Fix                             | Store the approved prior digest or absence and the intended digest per path                                                                                                                                                                                                                                 | FR-001; Key Entities `Approved`                                                                                                                                                  | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Review, 035-C Fix                             | Before baseline substitution, skip and verify already-intended bytes                                                                                                                                                                                                                                        | Goals rule 1; FR-003; matrix row 4                                                                                                                                               | Covered              | The check is SAP's inventory digest read by this run's planning; the run's own final inventory and readback are unchanged.                                                                                                                                                                                                          |
| Review, 035-C Fix                             | Allow a retry only when prior state and intent still match                                                                                                                                                                                                                                                  | Goals rule 2; FR-003, FR-007                                                                                                                                                     | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Review, 035-C Fix                             | Block all other changes                                                                                                                                                                                                                                                                                     | Goals rule 4; FR-001, FR-003, FR-005; Story 1 scenario 7 (approvals kept across retries)                                                                                         | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Review, 035-C Fix                             | Apply before the preload exception                                                                                                                                                                                                                                                                          | FR-004; Story 3; matrix row 15                                                                                                                                                   | Covered              | Run against the compiled planner at the base commit: without the guard the approved preload lands in `replaced`.                                                                                                                                                                                                                    |
| Review, 035-C Fix                             | Cover X→B, X→Y, X→L, deletion, recreation and a changed local result                                                                                                                                                                                                                                        | Matrix rows 2–12                                                                                                                                                                 | Covered              | "Recreation" = approved absent, now present (row 6).                                                                                                                                                                                                                                                                                |
| Review, 035-C Fix                             | Older journals without sufficient evidence return to review                                                                                                                                                                                                                                                 | Story 4; FR-002; matrix rows 13–14; Simulation test "an entry from 0.3.4 …"                                                                                                      | Covered              | A legacy file that SAP already holds as the project has it is skipped: nothing would be overwritten.                                                                                                                                                                                                                                |
| Review, 035-C Fix                             | No request creation on a blocked retry                                                                                                                                                                                                                                                                      | FR-005; loopback test "live transport: a blocked Continue Deployment …"; Simulation test "a blocked Continue Deployment in Simulation …"                                         | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Review, 050-A                                 | Reuse R3's before/intended digests in the classifier                                                                                                                                                                                                                                                        | `Approved` and `approvals()` exported from `src/core.ts`; Risks row "Conflict rows"                                                                                              | Covered              | Forward compatibility only; 050-A is not this spec.                                                                                                                                                                                                                                                                                 |
| Review, Engineering rules                     | No raw server text; every mutation explicitly consented; real ETags, `corrNr`, readback unchanged                                                                                                                                                                                                           | FR-005, FR-006 (fixed texts, counts only), FR-008; no protocol change                                                                                                            | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Review, Engineering rules                     | An ADT transport check uses a read-only POST                                                                                                                                                                                                                                                                | FR-005 note (planning check stays, the writer stops before its own)                                                                                                              | Partly → fixed       | The first draft said "no transport check"; at the base commit `planStage()` → `repo.validate()` sends one read-only check before any plan (`src/sap.ts:validate`). Corrected to "exactly one planning check, no creation, no PUT"; checked at the base commit with the loopback set-up (two checks there, the second the writer's). |
| Review, Verification and handoff              | Focused test, full gate, handoff report                                                                                                                                                                                                                                                                     | Phase 6                                                                                                                                                                          | Missing → added      |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, 035-C trap                         | `unchangedSince()` drops X when SAP holds B; `plan()` then sees B = B, 0 conflicts                                                                                                                                                                                                                          | Problem Statement gap 1; Alternative 1; FR-003                                                                                                                                   | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, 035-C fix                          | `Entry.approved?: Record<string, { before: string \| null; intended: string }>`                                                                                                                                                                                                                             | FR-001; Key Entities                                                                                                                                                             | Deliberately departs | `intended` is `string \| null`: a Full also approves conflicts deleted locally (kept on SAP), which 0.3.4 recorded in `overwrites` too (`newJournal` maps `p.conflicts ∪ p.replaced`). `null` records them without forcing review while SAP holds the approved value (Edge Cases "Files not in the project").                       |
| Exec plan, 035-C fix                          | Keep reading legacy `overwrites`, forcing legacy entries back to review                                                                                                                                                                                                                                     | FR-002; Story 4                                                                                                                                                                  | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, 035-C fix                          | Evaluate every approved path before baseline substitution and before the preload exception (`core.ts:91-103`)                                                                                                                                                                                               | FR-003, FR-004                                                                                                                                                                   | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, 035-C rule 1                       | Remote = intended and local = intended → no upload                                                                                                                                                                                                                                                          | Goals rule 1                                                                                                                                                                     | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, 035-C rule 2                       | Remote = before and local = intended → eligible, counted in "Overwrite N files…"                                                                                                                                                                                                                            | Goals rule 2; FR-007                                                                                                                                                             | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, 035-C rule 3                       | Every other transition unconditionally a conflict, blocking before transport creation or writes                                                                                                                                                                                                             | Goals rules 1, 3, 4; FR-003, FR-005                                                                                                                                              | Deliberately departs | One case: local L→L2 while SAP already holds L2 does not block (Story 2 scenario 2; matrix row 8). SAP already has exactly what would be written, so nothing is overwritten and no approval is needed. Every other transition blocks.                                                                                               |
| Exec plan, 035-C tests                        | X→B, X→Y, X→L, X→null, null→X, L→L2, legacy journal, zero CTS creation on a blocked retry                                                                                                                                                                                                                   | Engine matrix; loopback and Simulation tests                                                                                                                                     | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, §1.1 budget                        | `planStage()` 150/150: extract `resolveBundle()` / `computePlan()` first                                                                                                                                                                                                                                    | Phase 1; SC-004                                                                                                                                                                  | Covered              | Checked at the base commit: `planStage` is 150 lines (`node factory/lengths.cjs 115`).                                                                                                                                                                                                                                              |
| Exec plan, §2 job header                      | Factory surfaces: `code`, `security`                                                                                                                                                                                                                                                                        | Phase 6; Risks row "Approvals as consent"                                                                                                                                        | Missing → added      | Phase 6 routes the security review (consent to overwrite on SAP).                                                                                                                                                                                                                                                                   |
| Exec plan, §1.2 rule 1                        | Process and module boundary: only `extension.ts` imports `vscode`; editor state through `Ui`; never load workspace packages in the extension host                                                                                                                                                           | All logic in `src/core.ts` (`approvals`, `consent`, `approvedUploads`, `plan`), `src/flow.ts` and `src/deployment.ts`; no `vscode`, no workspace module                          | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, §1.2 rule 2                        | Raw SHA-256 vs CRLF-normalized digests                                                                                                                                                                                                                                                                      | Edge Cases "Line endings"; Alternative 3                                                                                                                                         | Covered              | `before`/`intended` are `digest()` values on purpose: they are compared with SAP's inventory, which is in `digest()` form; rule 2 names local file guards, build reuse and snapshots, not approvals.                                                                                                                                |
| Exec plan, §1.2 rule 3                        | Coupled docs (CHANGELOG under Unreleased, README, USER-GUIDE, TROUBLESHOOTING, SECURITY, ARCHITECTURE, PUBLISHING) and `close-transport-gate.patch`                                                                                                                                                         | Phase 5 (ADRs, CHANGELOG, USER-GUIDE, TROUBLESHOOTING, CLAUDE.md, AGENTS.md, specs/README.md); `README.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md` unaffected         | Covered              | `README.md`, `package.json`, `src/cts.ts` and `test/sap.test.cjs` are not changed, so the patch is not affected; `git apply --check` runs in the gate (`test/package.test.cjs`).                                                                                                                                                    |
| Exec plan, §1.2 rule 4                        | Protected files (`factory/checks.sh`, `factory/config.json`, constitution) untouched; one job at a time; never push, publish or merge to `main`                                                                                                                                                             | Target Scope                                                                                                                                                                     | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, §1.2 rule 5                        | Typed user errors (`Shown`/`ensure()` only for reviewed text; `plain()`/`printable()`); no raw server text                                                                                                                                                                                                  | FR-006: the warning is a fixed text from `blockedText()`; counts only, no names from SAP                                                                                         | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, §1.2 rule 6                        | Collision-proof tests: `crypto.randomUUID()` passwords, `fs.realpathSync.native`, `--sync=off` kept in `test/run.cjs`                                                                                                                                                                                       | Test Plan, "Fixture rules"                                                                                                                                                       | Missing → added      | `test/run.cjs` is not touched.                                                                                                                                                                                                                                                                                                      |
| Exec plan, §1.2 rule 7                        | Failing-first test recorded red; golden traces inspected line by line, no blind `UPDATE_TRACES=1`                                                                                                                                                                                                           | Phase 2; no trace changes (Target Scope)                                                                                                                                         | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, §1.2 rule 8                        | Evidence honesty (mock, Simulation, owner-reported and public evidence kept apart)                                                                                                                                                                                                                          | Glossary "Loopback tests"; Phase 5 ADR and CHANGELOG ("Tested with SAP service mocks and Simulation")                                                                            | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, §1.1 and master prompt rule 1      | 150-line gate: extract first when touching a function of 120 lines or more                                                                                                                                                                                                                                  | Phase 1 (`planStage`, 150 lines: `resolveBundle()` and `computePlan()` first, traces byte-identical); `run` 98, `chooseWriter` 96, `plan` 87, `newJournal` 36 at the base commit | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, master prompt §1                   | Mandatory context read (AGENTS.md, constitution, ARCHITECTURE, SECURITY, specs 020–022, ADRs, factory README/config); `node factory/lengths.cjs 115` before editing `src/`                                                                                                                                  | Phase 1 step 4 (lengths check); Phase 6 handoff                                                                                                                                  | Covered              | The spec's Assumptions and Open Decisions name the ADRs it touches; the implementer reads the rest at intake.                                                                                                                                                                                                                       |
| Exec plan, master prompt rule 8               | Fresh-context self-review of the diff against the 8 rules before finishing                                                                                                                                                                                                                                  | Phase 6 (handoff report; EGM review by the factory)                                                                                                                              | Covered              |                                                                                                                                                                                                                                                                                                                                     |
| Exec plan, master prompt §4                   | Return list: job, spec and base commit; outcome; files with `node factory/lengths.cjs 120`; criteria → failing-first test → gate; SAP mutations and local state; docs/patch/trace audit; risks and next job. No live SAP, no publisher change, no version bump in `package.json`, no push, publish or merge | Phase 6                                                                                                                                                                          | Missing → added      | Phase 6 names the report; the Target Scope leaves `package.json` untouched.                                                                                                                                                                                                                                                         |
| Test scripts, Script 2 check 035-C.1          | Remote stayed X → allowed                                                                                                                                                                                                                                                                                   | Matrix row 1                                                                                                                                                                     | Deliberately departs | Base `PASS`. Repeated by the repository row (OD-3).                                                                                                                                                                                                                                                                                 |
| Test scripts, Script 2 check 035-C.2          | Remote reverted X → B must conflict                                                                                                                                                                                                                                                                         | Matrix row 2; loopback test "live: a colleague's reversion …"                                                                                                                    | Deliberately departs | Base `FAIL`; cannot pass as written (OD-3).                                                                                                                                                                                                                                                                                         |
| Test scripts, Script 2 check 035-C.3          | X → Y conflicts                                                                                                                                                                                                                                                                                             | Matrix row 3                                                                                                                                                                     | Deliberately departs | Base `PASS`. Repeated by the repository row (OD-3).                                                                                                                                                                                                                                                                                 |
| Test scripts, Script 2 check 035-C.4          | X → L converged: no conflict, no re-upload                                                                                                                                                                                                                                                                  | Matrix row 4                                                                                                                                                                     | Deliberately departs | Base `PASS`. Repeated by the repository row (OD-3).                                                                                                                                                                                                                                                                                 |
| Test scripts, Script 2 check 035-C.5          | X → deleted must conflict                                                                                                                                                                                                                                                                                   | Matrix row 5                                                                                                                                                                     | Deliberately departs | Base `PASS`. Repeated by the repository row (OD-3).                                                                                                                                                                                                                                                                                 |
| Test scripts, Script 2 check 035-C.6          | Approved absent, now present must conflict                                                                                                                                                                                                                                                                  | Matrix row 6                                                                                                                                                                     | Deliberately departs | Base `FAIL`; cannot pass as written (OD-3).                                                                                                                                                                                                                                                                                         |
| Test scripts, Script 2 check 035-C.7          | Local L → L2 after approval must block                                                                                                                                                                                                                                                                      | Matrix row 7; loopback test "live: a local change of a confirmed file …"                                                                                                         | Deliberately departs | Base `FAIL`; cannot pass as written (OD-3).                                                                                                                                                                                                                                                                                         |
| Test scripts, Script 2 checks 035-B.1–035-B.3 | Retry pinning                                                                                                                                                                                                                                                                                               | Spec 024, SC-002                                                                                                                                                                 | Not this spec        | Must still print `PASS` after this spec (Phase 6).                                                                                                                                                                                                                                                                                  |
| Test scripts, Script 7                        | `review-zero-rework-gate.cjs --assert` on every job                                                                                                                                                                                                                                                         | SC-004; Phase 6                                                                                                                                                                  | Missing → added      |                                                                                                                                                                                                                                                                                                                                     |

## Detailed Implementation Plan

### Target Scope & File Boundary

Modified:

- `src/core.ts` (new `Approved`, `approvals()`, `consent()`, `approvedUploads()`; `confirmed()` loses its third parameter and its filter; `unchangedSince` deleted; `plan()` sixth parameter)
- `src/deployment.ts` (`Entry`; Phase 1 extractions `resolveBundle`, `computePlan`; `planStage`; `newJournal`; `chooseWriter`; `run`; the `UploadIn`, `WriterIn` and `JournalIn` types; imports)
- `src/flow.ts` (new `blockedText()`)
- `test/core.test.cjs` (engine matrix, whose rows 1, 4 and 16 assert `approvedUploads()`, and the `approvals()` case; the existing `confirmed()` test: third argument dropped, title changed)
- `test/live.test.cjs` (three new tests; one changed assertion)
- `test/commands.test.cjs` (five new tests)
- `test/flow.test.cjs` (`blockedText` case)
- `CHANGELOG.md` (Unreleased)
- `USER-GUIDE.md` (the bullet "After a cancelled or interrupted deployment, **Continue Deployment** stays first …", line 59 at the base commit; the paragraph "To finish, choose **Continue Deployment** …", line 153, and the paragraph after it)
- `TROUBLESHOOTING.md` (section "## Deployment": two new rows)
- `CLAUDE.md` and `AGENTS.md` (Decisions list: the new ADR)
- `specs/README.md` (row 025)
- `docs/adr/2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md` and `docs/adr/2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md` (one "Amended by" line each)

Created:

- `docs/adr/2026-12-17-retry-consent-per-file.md`
- `factory/jobs/025-retry-consent-per-file/` (Phase 2 and Phase 6 records)

Not touched: `src/extension.ts`, `src/local.ts` (its row text is spec 026's), `package.json`, `README.md`, `SECURITY.md`, `ARCHITECTURE.md` (no module added; the deploy steps it lists are unchanged), `specs/020-reliability-0.3.3/close-transport-gate.patch`, `test/fake-sap.cjs`, `test/vscode-fake.cjs`, `test/run.cjs`, `test/traces/*` (no traced flow continues a run with approvals: `grep -l "overwrites\|approved" test/traces/*` is empty at the base commit), `factory/checks.sh`, `factory/config.json`, `.specify/memory/constitution.md`, `specs/024-retry-pinned-to-journal/`.

### Phase 1 – Behaviour-preserving extraction from `planStage` (traces byte-identical)

1. `src/deployment.ts`: new function directly above `planStage`:
   ```ts
   /** The preview's built files when its Deploy button deploys them unchanged, else a fresh build. */
   async function resolveBundle(
     x: Pick<PlanIn, "c" | "canon" | "root" | "source">,
     review: Review | undefined,
   ): Promise<Bundle>;
   ```
   Body: first line `const { ui } = x.c; const { canon, root, source } = x;`, then the statements of `planStage` from `const kept = review && x.c.built?.get(canon);` through the end of the `const bundle = reused ?? (await ui.progress(…));` statement, unchanged, then `return bundle;`.
2. New function directly below it:
   ```ts
   /** Direct comparison or baseline, the approvals of a continued run, and the plan. */
   function computePlan(
     x: Pick<PlanIn, "fresh">,
     s: {
       base: Base | undefined;
       mode: string;
       last: Entry | undefined;
       bundle: Bundle;
       remoteIndex: Index;
     },
   );
   ```
   Body: first line `const { fresh } = x; const { base, mode, last, bundle, remoteIndex } = s;`, then the statements of `planStage` from the comment `// Like Eclipse's team provider:` through the end of the `const p = plan(…);` statement, unchanged; then `return { direct, overwrites, p };`.
3. `planStage`: replace the moved statements with `const bundle = await resolveBundle(x, review);` and `const { direct, overwrites, p } = computePlan(x, { base, mode, last, bundle, remoteIndex });` at their places. Remove `root` from `planStage`'s destructuring of `x`: its only read moved into `resolveBundle` (`noUnusedLocals`). `canon`, `source` and `fresh` stay (read by `reviewOf`). The returned object is unchanged. Measured on a copy of the base commit with this phase applied (`node factory/lengths.cjs 115`): `planStage` 107 lines, `resolveBundle` 38, `computePlan` 34; after Phase 4, `computePlan` 29 and `planStage` 107.
4. Check: `node factory/lengths.cjs 115` does not list `planStage`; `npm test` passes; no file in `test/traces/` changes.

### Phase 2 – Failing-first tests (recorded red)

Add every test of the Test Plan and make the two changes under "Existing tests whose expectation changes". Run `npm test` and record the output in `factory/jobs/025-retry-consent-per-file/`. Expected: the engine matrix and the `approvals()` case fail with `TypeError: consent is not a function` (or `approvals`, `approvedUploads`); the existing `confirmed()` test fails because the base `confirmed()` filters with an undefined `remote`; the flow and end-to-end tests fail for the reasons given with each.

### Phase 3 – Core, additive (the build stays green)

1. `src/core.ts`, directly after `Overwrites`:
   ```ts
   /** Per file the user confirmed to overwrite: SAP's digest then (null: absent) and the one to write (null: not in the project). */
   export type Approved = Record<
     string,
     { before: string | null; intended: string | null }
   >;
   /** The approvals of a history entry; one written before 0.3.5 holds SAP's digests only. */
   export function approvals(e: {
     approved?: Approved;
     overwrites?: Overwrites;
   }): Approved;
   /** What a retry plans each approved file against: SAP's version at the approval, or the project's file once it changed. */
   export function consent(approved: Approved, local: Index): Overwrites;
   /** The approved files this plan uploads over the version SAP held at the approval. */
   export function approvedUploads(
     p: { upload: readonly string[]; remote: Index },
     approved: Approved,
   ): string[];
   ```
   Rules:
   - `approvals`: the source is `e.approved` when present, else `e.overwrites` (default `{}`) with each `n: h` as `{ before: h, intended: null }`. Each `before` and `intended` passes through `(v) => (typeof v === "string" ? v : null)`.
   - `consent`: for each `[n, a]` of `approved`, `l = Object.hasOwn(local, n) ? local[n] : null`; the result's `n` is `l !== null && l !== a.intended ? l : a.before`.
   - `approvedUploads`: the `n` of `approved` with `p.upload.includes(n)` and `(Object.hasOwn(p.remote, n) ? p.remote[n] : null) === approved[n].before`, in the order of `approved`.
2. `plan()`: add the parameter `approved: readonly string[] = []` after `full`, with the comment "Files confirmed to overwrite: an approved preload is never replaced. Spec 029 appends its parameter after this one." In the condition of the preload rule add `!approved.includes(preload) &&` directly after `!full &&`.
3. `confirmed()`: new signature `confirmed(base: Base, asked: Overwrites): Base`. The loop becomes `for (const [n, h] of Object.entries(asked))`: a `null` value deletes `n` from the index, any other value sets it, for every path, whether or not SAP still holds it. Doc comment: "The baseline for continuing a deployment whose overwriting was confirmed: every confirmed file is compared with the value given for it, so any change since is a conflict." In the same step, `computePlan` in `src/deployment.ts` calls `confirmed(base, overwrites)` with two arguments. Its `overwrites` is still `unchangedSince(…)` there, which holds only the files SAP still has as approved, so the plan is the same as at the base commit. `unchangedSince` stays until Phase 4.
4. Check: `npm test`: the engine matrix, the `approvals()` and `approvedUploads()` cases and the existing `confirmed()` test pass; the flow and end-to-end tests of Phase 2 still fail; `npm run lint` passes.

### Phase 4 – Deploy flow (re-verify after spec 024: `last` is the pinned entry)

Precondition: the steps read only `last` (an `Entry` or `undefined`) from `modeOf()`. Before spec 024 that is today's `history(x.c).find(…)`; after it, the pinned entry. Both work unchanged.

1. `src/deployment.ts`, `Entry`: add `/** Files the user confirmed to overwrite: SAP's digest then and the one to write. */ approved?: Approved;` and change the comment of `overwrites` to "Written before 0.3.5: SAP's digests only. Read, never written."
2. `computePlan`: replace its body with
   ```ts
   const { fresh } = x;
   const { base, mode, last, bundle, remoteIndex } = s;
   const direct = !base && !fresh && mode !== "Full";
   // A continued deployment plans each file the user confirmed to overwrite
   // against SAP's version then, or against the project's file once that
   // changed. A preview applies no approval.
   const approved = last && mode !== "Preview" ? approvals(last) : {};
   const ref = direct ? { index: remoteIndex, build: "" } : base;
   const p = plan(
     bundle.files,
     bundle.build,
     remoteIndex,
     ref && confirmed(ref, consent(approved, digests(bundle.files))),
     // A new BSP is empty on SAP: every file is an upload, nothing to compare.
     mode === "Full" || (fresh && !base),
     Object.keys(approved),
   );
   return { direct, approved, p };
   ```
   Imports: add `approvals`, `consent`, `approvedUploads` and `Approved` from `./core` and `digests` from `./build`; remove `unchangedSince`; keep `Overwrites` (the type of `Entry.overwrites`).
3. `src/core.ts`: delete `unchangedSince`. `grep -rn unchangedSince src test` is then empty.
4. `planStage`: destructure `{ direct, approved, p }` from `computePlan(…)` and return `approved` in place of `overwrites`.
5. Types: in `UploadIn`, `WriterIn` and `JournalIn` replace `"overwrites"` with `"approved"`.
6. `chooseWriter`: the line `...Object.keys(x.overwrites).filter((n) => p.upload.includes(n)),` becomes `...approvedUploads(p, x.approved),`.
7. `newJournal`: replace the `overwrites: {…}` property with
   ```ts
   approved: {
     ...x.approved,
     ...Object.fromEntries(
       [...p.conflicts, ...p.replaced].map((n) => [
         n,
         {
           before: Object.hasOwn(x.remoteIndex, n) ? x.remoteIndex[n] : null,
           intended: Object.hasOwn(p.next.index, n) ? p.next.index[n] : null,
         },
       ]),
     ),
   },
   ```
8. `src/flow.ts`: new export after `plural`, with the signature
   ```ts
   /** Why a blocked run uploads nothing; files confirmed to overwrite first. */
   export function blockedText(
     p: Plan,
     approved: readonly string[],
     bsp: string,
   ): string;
   ```
   Rules: `again` = the number of `p.conflicts` in `approved`, `other` = `p.conflicts.length - again`. When `again > 0`, the text of FR-006. Otherwise the two texts of `run()` at the base commit, unchanged: when `p.conflicts.length && !p.needsFull`, `plural(p.conflicts.length, "file") + " changed on SAP since your last deployment. Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite them."`, else `"Nothing was uploaded: " + bsp + " has no deployment record here. Choose Full, or Use SAP Version as Baseline."`.
9. `src/deployment.ts:run`: in the `if (blocked) { … }` block, the `ui.notify("warn", …)` call becomes `ui.notify("warn", blockedText(p, Object.keys(y.approved), bsp));`. `y` is the plan `run()` already holds; no new name is destructured. Import `blockedText` from `./flow`. `previewEnd()` keeps its own texts: a preview applies no approval, and its texts carry buttons.
10. Check: `node factory/lengths.cjs 115` lists none of the functions named in SC-004; `npm test` passes.

### Phase 5 – Documents

- `docs/adr/2026-12-17-retry-consent-per-file.md`: "Decision" (record `before` and `intended` per approved file; retry rules 1–4 of the Goals; an approved preload is never replaced; a retry's entry keeps every approval of the run it continues; legacy approvals return to review; applies to retries without a baseline for approved files, OD-1 (a); a preload or source that changed only in the project blocks, OD-2 (a); the preload's output digest is kept, OD-4 (a)), "Why" (R3: a reversion to the baseline value passed as unchanged; local changes after the approval went up unasked; approvals were lost after one retry), "Rejected" (alternatives 1–8 of this spec, with their reasons), "Amends" `2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md` ("Continue a confirmed overwrite") and `2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md` (approved files only). States: tested with SAP service mocks and Simulation only.
- The two amended ADRs: append to the bullet "Continue a confirmed overwrite" of the 2026-12-16 ADR, and to the bullet "A retry with a baseline is unchanged …" of the 2026-12-15 ADR, " (amended by `2026-12-17-retry-consent-per-file.md`)".
- `CLAUDE.md` and `AGENTS.md`, Decisions list, after the 2026-12-16 preload line: "- A retry overwrites a file only while SAP and the project still hold what was approved; anything else blocks: `docs/adr/2026-12-17-retry-consent-per-file.md`".
- `CHANGELOG.md`, under "## Unreleased": "**Continue Deployment keeps to what you confirmed.** For each file you confirmed to overwrite, the history now records SAP's version then and the version to be written, and keeps them for every later Continue Deployment of that run. Continuing uploads such a file only while both are unchanged. If a colleague changed it on SAP again (even back to the version it had before) or you changed it in your project, and SAP does not already hold your version, nothing is uploaded and the message says so. A generated `Component-preload.js` you confirmed to overwrite is never replaced automatically if it changed on SAP again. A deployment cancelled with 0.3.4 after you confirmed overwrites returns to review for those files, unless SAP already holds your version; this also applies without an earlier deployment record, so run Full once. Tested with SAP service mocks and Simulation."
- `USER-GUIDE.md`, line 153 paragraph: replace "If you had confirmed to overwrite files that changed on SAP, it continues with them, unless one was changed on SAP again: that file is then a conflict." with "If you had confirmed to overwrite files that changed on SAP, it continues with them only while SAP still holds the version you saw and your file is still the one you confirmed. If either changed (even back to the version it had before) and SAP does not already hold your file, nothing is uploaded: preview and choose **Full** to confirm again." In the paragraph after it, append "Files you confirmed to overwrite are checked as above."
- `USER-GUIDE.md`, line 59 bullet "After a cancelled or interrupted deployment, **Continue Deployment** stays first; it continues with your current files.": append " Files you confirmed to overwrite must still be as you confirmed them, on SAP and in your project."
- `TROUBLESHOOTING.md`, section "## Deployment", two rows after "Conflict":
  - "N files you confirmed to overwrite changed since that confirmation" → "SAP or your project changed one of them after you confirmed. Open Changes to Deploy, compare, then choose **Full** to confirm again."
  - "Continue Deployment is blocked after every local edit, although the sources are the same" → "Your UI5 build may not produce the same `Component-preload.js` twice (for example a timestamp in a custom task). Choose **Full** to deploy and confirm again."
- `specs/README.md`: row `| 025 | [A retry overwrites only what the user approved](025-retry-consent-per-file/spec.md) | Review of 0.3.4, R3 (035-C) | v0.3.5 | B | 024 |`, after row 024 (added by spec 024), or after row 023 when row 024 is not there.

### Phase 6 – Gate

`npx prettier --write` on the changed files; `bash factory/checks.sh`; then, from the repository root, `node <probes>/review-zero-rework-gate.cjs --assert` (0 failures) and `node <probes>/review-retry-pinning.cjs` (the `035-B` lines still `PASS`; the `035-C` part stops as OD-3 says). Record in `factory/jobs/025-retry-consent-per-file/`: the red run of Phase 2, the gate, the probe output, OD-3's outcome and the handoff report of the review ("Verification and handoff for every job": job and commit, outcome, files with `node factory/lengths.cjs 120`, criteria → tests → results, SAP mutations and local state, skipped checks, risks, next job). Route the security review (approvals as consent to overwrite on SAP) as the job's `security` surface. No live SAP, no change to the publisher, no version bump in `package.json`, no push, publish or merge.

### Test Plan

#### Engine matrix (`test/core.test.cjs`)

One `test()` per row, named "retry consent: " + the row's name. Shared fixture (`preload` and `plan` as the file already imports them; `approvals`, `consent`, `confirmed`, `approvedUploads` from `../out/core`; `digest`, `digests` from `../out/build`):

```js
const h = (s) => digest(Buffer.from(s));
const files = new Map([
  ["A.js", Buffer.from("L")],
  [preload, Buffer.from("PL")],
]);
const base = { index: { "A.js": h("B"), [preload]: h("P0") }, build: "b1" };
const approved = { "A.js": { before: h("X"), intended: h("L") } };
const run = (remote, a = approved, f = files, b = base) =>
  plan(
    f,
    "b1",
    remote,
    confirmed(b, consent(a, digests(f))),
    false,
    Object.keys(a),
  );
```

`remote` always holds `[preload]: h("P0")` unless the row says otherwise. Rows 1–7 are the probe's checks `035-C.1`–`035-C.7`.

| #   | Name                                                                 | Remote `A.js` / project / changes to the fixture                                                                                                                                               | Asserts                                                                                             |
| --- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 1   | SAP still holds X → uploaded                                         | X / L                                                                                                                                                                                          | `conflicts` `[]`; `upload` includes `A.js`; `approvedUploads(p, approved)` is `["A.js"]`            |
| 2   | colleague reverted X → B blocks                                      | B / L                                                                                                                                                                                          | `conflicts` `["A.js"]`; `A.js` not in `upload`                                                      |
| 3   | X → Y blocks                                                         | Y / L                                                                                                                                                                                          | `conflicts` `["A.js"]`                                                                              |
| 4   | X → L already written                                                | L / L                                                                                                                                                                                          | `conflicts` `[]`; `A.js` not in `upload`; `approvedUploads` `[]`                                    |
| 5   | deleted on SAP blocks                                                | absent / L                                                                                                                                                                                     | `conflicts` `["A.js"]`                                                                              |
| 6   | approved absent, now present blocks                                  | B / L; approval `{ before: null, intended: h("L") }`; `base.index` without `A.js`                                                                                                              | `conflicts` `["A.js"]`                                                                              |
| 7   | local change after approval blocks                                   | X / L2 (`files` with `A.js` = "L2")                                                                                                                                                            | `conflicts` `["A.js"]`                                                                              |
| 8   | local change that SAP already holds does not block                   | L2 / L2                                                                                                                                                                                        | `conflicts` `[]`; `A.js` not in `upload`                                                            |
| 9   | approved file removed locally stays on SAP while SAP holds X         | X / no `A.js` (`files` = the preload only)                                                                                                                                                     | `consent(approved, digests(files))` is `{ "A.js": h("X") }`; `conflicts` `[]`; `deleted` `["A.js"]` |
| 10  | approved file removed locally, changed on SAP since, blocks          | Y / no `A.js`                                                                                                                                                                                  | `conflicts` `["A.js"]`                                                                              |
| 11  | a confirmed deleted-locally file (intended null) does not block      | B / L; approved is only `{ "D.js": { before: h("X"), intended: null } }`; `base.index` adds `"D.js": h("B")`; remote adds `"D.js": h("X")`                                                     | `conflicts` `[]`; `deleted` `["D.js"]`; `A.js` in `upload`                                          |
| 12  | a confirmed deleted-locally file changed on SAP again blocks         | as row 11, remote `"D.js": h("Y")`                                                                                                                                                             | `conflicts` `["D.js"]`                                                                              |
| 13  | legacy overwrites block                                              | X / L; approved is `approvals({ overwrites: { "A.js": h("X") } })`                                                                                                                             | `conflicts` `["A.js"]`                                                                              |
| 14  | legacy file that SAP already holds as the project has it is skipped  | L / L; approved as row 13                                                                                                                                                                      | `conflicts` `[]`; `A.js` not in `upload`                                                            |
| 15  | an approved preload changed again is never replaced                  | L / L; approved adds `[preload]: { before: h("PX"), intended: h("PL") }`; remote `[preload]: h("PY")`                                                                                          | `conflicts` `[preload]`; `replaced` `[]`                                                            |
| 16  | an approved preload SAP already holds is not counted as an overwrite | `files` add `C.js` = "C2"; `base.index` adds `"C.js": h("C1")`; approved is only `{ [preload]: { before: h("PX"), intended: h("PL") } }`; remote `A.js` B, `C.js` h("C1"), `[preload]` h("PL") | `upload` includes `A.js`, `C.js` and the preload; `approvedUploads(p, approved)` is `[]`            |

At the base commit every row fails with `TypeError: consent is not a function`; record that red run. For reference, the base planner (`confirmed(base, unchangedSince(asked, remote), remote)`) gives no conflict for rows 2, 6 and 7, and puts the preload of row 15 in `replaced`.

Two more cases in `test/core.test.cjs`:

- "approvals(): legacy overwrites, malformed fields, approved first": `approvals({ overwrites: { a: "x", b: null } })` deep-equals `{ a: { before: "x", intended: null }, b: { before: null, intended: null } }`; `approvals({ approved: { a: { before: 1, intended: "y" } } })` deep-equals `{ a: { before: null, intended: "y" } }`; with both `approved` and `overwrites`, only `approved` is read; `approvals({})` is `{}`.
- "plan(): without approved paths the preload rule is unchanged": the existing preload cases of the file pass unchanged (no new assertion; listed so the default `[]` is checked).

#### Flow test (`test/flow.test.cjs`)

"blockedText: confirmed files, other conflicts, no record". With `p = { conflicts, needsFull }`:

- `conflicts ["a"]`, approved `["a"]`: "1 file you confirmed to overwrite changed since that confirmation, on SAP or in your project. Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite it."
- `conflicts ["a", "b"]`, approved `["a", "b"]`: "2 files you confirmed … to overwrite them."
- `conflicts ["a", "b", "c"]`, approved `["a"]`: "1 file you confirmed to overwrite changed since that confirmation, on SAP or in your project, and 2 other files changed on SAP since your last deployment. Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite them."
- `conflicts ["b", "c"]`, approved `[]`, `needsFull: false`: "2 files changed on SAP since your last deployment. Nothing was uploaded. Review Changes to Deploy, then choose Full to overwrite them."
- `conflicts []`, `needsFull: true`, bsp `"ZAPP"`: "Nothing was uploaded: ZAPP has no deployment record here. Choose Full, or Use SAP Version as Baseline."

Fails at base because `blockedText` does not exist.

#### Flow and end-to-end tests

Helpers: in `test/live.test.cjs`, `setup(t, pkg)`, `first(ed, root)` (a verified Full to ZAPP in `$TMP`), `history(ed)`, `puts(sap)` (the `PUT` lines of `sap.log`), `webapp(root, …)`; `sap.external(path, bytes)` puts a file on the fake SAP of an existing BSP; `seen` lists every request sent; `created` lists the transport requests created. In `test/commands.test.cjs`, `setup()` (Simulation BSP ZREVIEW in `$TMP`, no baseline; SAP holds the local files except `Component.js` = `"teammate-1"`), `st` (workspace state), `remoteKey` (SAP's simulated inventory of ZREVIEW). In both, `ed.cancel.after = 2` presses Cancel after the first uploaded file, `ed.answers` queues the answers, `ed.asked` records every question title and `ed.messages` every message. "Continue the run" is always `await ed.run("fdm.retry", { label: "", root })`, the arguments of the **Continue Deployment** row of the cancel rows; after spec 024 that call continues the only open run without a question: once retry 1 of a chain is cancelled, its entry is the newest entry that is not Verified, so it is the only open run (spec 024 FR-006). The texts "the Story 1 warning (1 file)" and "(2 files)" are FR-006's text with N = 1 ("… overwrite it.") and N = 2 ("… overwrite them."), M = 0.

In `test/live.test.cjs`, the local versions of `manifest.json` keep `sap.app.id`:

```js
const B = fs.readFileSync("test/freestyle/webapp/manifest.json");
const mine = (n) =>
  JSON.stringify({ ...JSON.parse(B), mine: n }, null, 2) + "\n";
```

The fixture's UI5 build bundles `manifest.json` into `Component-preload.js`, so a change of `manifest.json` also changes the preload's digest (checked by building `test/freestyle` on 2026-12-17). A Full uploads `Component.js`, `manifest.json` and then the preload, so `ed.cancel.after = 2` leaves `completed` `["Component.js"]`.

##### `test/live.test.cjs`: "live: a colleague's reversion after a confirmed overwrite blocks Continue Deployment"

- **Set-up**: `setup(t)`; `first(ed, root)` (B = the fixture's `manifest.json`). Write `mine(1)` (L) to `webapp(root, "manifest.json")`. `sap.external("manifest.json", Buffer.from('{"theirs":1}'))` (X) and `sap.external("Component-preload.js", Buffer.from("// their preload\n"))` (PX).
- **Steps**: `ed.cancel.after = 2`; answer `"Continue"`; `fdm.full` with `{ label: "", root }`; `ed.cancel.after = undefined`. `sap.external("manifest.json", B)` (back to B). Clear `sap.log`, `ed.messages`, `ed.asked`; continue the run with no answers queued.
- **Asserts**: after the cancel, `history(ed)[0].result` is "Cancelled", `completed` is `["Component.js"]`, and `Object.keys(history(ed)[0].approved).sort()` is `["Component-preload.js", "manifest.json"]`. After the retry: `puts(sap)` is `[]`; `ed.asked` is `[]`; `ed.messages` holds the Story 1 warning (1 file). The preload's approval still holds: SAP and the build are unchanged.
- **Fails at base because** `manifest.json` falls back to baseline B, equals SAP and is no conflict: the retry asks "Overwrite 1 file that changed on SAP?" (observed at the base commit).

##### `test/live.test.cjs`: "live: a local change of a confirmed file blocks Continue Deployment"

- **Set-up and cancel**: as the previous test, without the reversion. After the cancel, write `mine(2)` (L2) to `webapp(root, "manifest.json")`.
- **Steps**: clear `sap.log`, `ed.messages`, `ed.asked`; continue the run with no answers queued.
- **Asserts**: `puts(sap)` is `[]`; `ed.asked` is `[]`; `ed.messages` holds the Story 1 warning (2 files): `manifest.json` and the rebuilt preload.
- **Fails at base because** both approvals hold by SAP's digest alone: the retry asks "Overwrite 2 files that changed on SAP?" (observed at the base commit).

##### `test/live.test.cjs`: "live transport: a blocked Continue Deployment creates and asks no transport request"

- **Set-up**: `setup(t, "ZDEMO")`. Answers `"DEV 100", 0, "ZAPP", "$(edit) Enter package name…", "ZDEMO", "Test app", "$(add) Create new transport request…", "ZAPP: test", "Continue", "Continue"`; `fdm.full` with `{ label: "", root }` → Verified, `created` is `["D01K900100"]` (the answers of "live transport: a lock taken after the request was chosen …"). Delete the baseline, so that the retry runs without one (OD-1 (a)): `await ed.ctx.workspaceState.update(key(history(ed)[0].target, root), undefined)`, with `key` from `../out/core`. Write `mine(1)`; `sap.external("manifest.json", Buffer.from('{"theirs":1}'))` and `sap.external("Component-preload.js", Buffer.from("// their preload\n"))`.
- **Steps**: `ed.cancel.after = 2`; answer `"Continue"` only (the request is reused without a question); `fdm.full` → Cancelled with `completed` `["Component.js"]`; `ed.cancel.after = undefined`. `sap.external("manifest.json", Buffer.from('{"theirs":2}'))`. Clear `seen`, `sap.log`, `ed.asked`, `ed.messages`; continue the run with no answers queued.
- **Asserts**: `ed.asked` is `[]` (no transport request question, no confirmation); `seen.filter((x) => !x.startsWith("GET "))` is exactly `["POST /sap/bc/adt/cts/transportchecks"]` (the read-only planning check of FR-005: no writer check, no `POST /sap/bc/adt/cts/transports`, no `PUT`); `created` is still `["D01K900100"]`; `ed.messages` holds the Story 1 warning (1 file).
- **Fails at base because** the direct comparison plans an upload: the writer's transport check runs (two checks) and "Deploy 2 files to ZAPP?" is asked (observed at the base commit).

##### `test/commands.test.cjs`: "a Continue Deployment without a baseline is blocked when SAP changed a confirmed file again"

- **Set-up**: `setup()`; `await st.update(remoteKey, { ...st.get(remoteKey), "manifest.json": "teammate-m" })`.
- **Steps**: `ed.cancel.after = 2`; answers `"Simulation", 0, "$TMP", BSP, "Full", "Continue"`; `fdm.deploy` with `{ label: "", root }`; `ed.cancel.after = undefined`. Set SAP's `manifest.json` to `"teammate-m2"` the same way. Clear `ed.messages` and `ed.asked`; continue the run with no answers queued.
- **Asserts**: after the cancel, `st.get("history")[0]` has `result` "Cancelled", `completed` `["Component.js"]`, and `approved["manifest.json"].before === "teammate-m"`. After the retry: `ed.asked` is `[]`; `st.get(remoteKey)["manifest.json"]` is still `"teammate-m2"`; `ed.messages` holds the Story 1 warning (1 file). Covers OD-1 (a) and Story 5 scenario 1.
- **Fails at base because** the retry compares directly and asks "Run the simulated deployment?" (observed at the base commit).

##### `test/commands.test.cjs`: "a Continue Deployment without a baseline asks again to overwrite a confirmed file SAP still holds"

- **Set-up and cancel**: as the previous test, without the second change.
- **Steps**: clear `ed.messages` and `ed.asked`; answer `"Continue"`; continue the run.
- **Asserts**: `ed.answers.length === 0`; `ed.messages` holds "Overwrite 1 file that changed on simulated SAP?"; `st.get("history")[0]` has `result` "Verified" and `completed` `["manifest.json", "Component-preload.js"]` (`Component.js` was written before the cancel). Covers Story 5 scenario 2.
- **Fails at base because** the question is "Run the simulated deployment?" (observed at the base commit).

##### `test/commands.test.cjs`: "a blocked Continue Deployment in Simulation creates no simulated request"

- **Set-up**: `setup()`; then, before the first command, `await st.update("catalog", [{ label: "ZTR", description: "Transport app", pkg: "ZFIORI" }])` and `await st.update("remote" + key({ system: "SIM", client: "000", bsp: "ZTR" }), r)`, where `r` maps every file of `(await prepare(root, "webapp")).files` to its `digest()`, with `"manifest.json": "teammate-m"`.
- **Steps**: `ed.cancel.after = 2`; answers `"Simulation", 0, "ZFIORI", "ZTR", "Full", "Create simulated request", "Demo", "Continue", "Continue"`; `fdm.deploy` with `{ label: "", root }` → Cancelled; `ed.cancel.after = undefined`. Set ZTR's simulated `manifest.json` to `"teammate-m2"`. Clear `ed.messages` and `ed.asked`; continue the run with no answers queued.
- **Asserts**: `st.get("requests").length === 1` before and after the retry; `ed.asked` is `[]` after the retry (no "Simulation • Workbench transport" question); `ed.messages` holds the Story 1 warning (1 file).
- **Fails at base because** the retry asks "Simulation • Workbench transport" (observed at the base commit).

##### `test/commands.test.cjs`: "an entry from 0.3.4 with only overwrites blocks Continue Deployment"

- **Set-up**: `setup()`; `ed.cancel.after = 2`; answers `"Simulation", 0, "$TMP", BSP, "Full", "Continue"`; `fdm.deploy` with `{ label: "", root }` → Cancelled with `completed` `["Component.js"]`; `ed.cancel.after = undefined`. Rewrite the entry as 0.3.4 would have written it: `const [h, ...rest] = st.get("history"); const { approved, ...e } = h; await st.update("history", [{ ...e, overwrites: { "manifest.json": "teammate-m" } }, ...rest]);`. Set SAP's `manifest.json` to `"teammate-m"` (the recorded digest; the local `manifest.json` differs from it).
- **Steps**: clear `ed.messages` and `ed.asked`; continue the run with no answers queued.
- **Asserts**: `ed.asked` is `[]`; `st.get(remoteKey)["manifest.json"]` is still `"teammate-m"`; `ed.messages` holds the Story 1 warning (1 file). `Component.js` is no longer approved and was written before the cancel, so it is no conflict.
- **Fails at base because** a retry without a baseline ignores `overwrites` and asks "Run the simulated deployment?" (observed at the base commit).

##### `test/commands.test.cjs`: "a second retry keeps the approvals of the run it continues"

- **Set-up**: as "a Continue Deployment without a baseline is blocked …", up to the cancel (both `Component.js` and `manifest.json` approved; `Component.js` written).
- **Steps**: retry 1: `ed.cancel.after = 2`; answer `"Continue"`; continue the run → Cancelled with `completed` `["manifest.json"]`; `ed.cancel.after = undefined`. Set SAP's `Component.js` to `"teammate-3"` (changed since the approval; the cancelled run had written it). Clear `ed.messages` and `ed.asked`; retry 2: continue the run with no answers queued.
- **Asserts**: after retry 1, `st.get("history")[0].approved` deep-equals `st.get("history")[1].approved` (carried unchanged, `Component.js` included). After retry 2: `ed.asked` is `[]`; `ed.messages` holds the Story 1 warning (1 file). Covers Story 1 scenario 7.
- **Second variant, same test file**: "a second retry asks again for a file restored to the approved value". The same steps, but SAP's `Component.js` is set to `"teammate-1"` (the value the approval recorded) and the answer `"Continue"` is queued for retry 2. **Asserts**: the queued answer is used; `ed.messages` holds "Overwrite 1 file that changed on simulated SAP?"; `st.get("history")[0].result` is "Verified". Covers Story 1 scenario 9. **Fails at base because** retry 2 asks "Run the simulated deployment?" and uploads both files without counting `Component.js` as an overwrite (observed at `caf4d05` and at `59b0790`).
- **Fails at base because** retry 1's entry keeps no approval for `Component.js` (`overwrites` is `{}`), and retry 2 asks "Run the simulated deployment?".

Fixture rules (owner's execution plan, rule 6): passwords of new fixtures are `crypto.randomUUID()`, never short strings (the shared `setup()` helpers keep theirs); a canonical root computed in a test uses `fs.realpathSync.native`.

#### Existing tests whose expectation changes

Checked by grep of `test/*.cjs` for `overwrites`, `confirmed(`, `changed on SAP since your last` and `Overwrite [0-9]` at the base commit:

- `test/live.test.cjs`, "live: a cancelled Full that overwrites conflicts can be continued; a newer change on SAP blocks", branch `again`: the assertion `/1 file changed on SAP/` becomes `/^1 file you confirmed to overwrite changed since that confirmation/`. `manifest.json` is an approved path that SAP changed again, so FR-006 shows the Story 1 warning. The test's intent (blocked, `sap.log` empty) is unchanged; its continued branch is unchanged ("Overwrite 2 files that changed …": `manifest.json` and the preload both held). Record the diff of this one line in the review.
- `test/core.test.cjs`, "confirmed(): only what is still on SAP as it was confirmed leaves the conflicts": renamed "confirmed(): every confirmed file is planned against the value given for it"; the call `confirmed(base, asked, remote)` becomes `confirmed(base, asked)`. The assertions stay as they are and pass under the new overlay (`same` has no conflicts, `again` has `a` and `b`; checked against the compiled planner).

Guards: the whole existing suite passed against a copy of the base commit patched with this design, except the one assertion above (292 of 293 tests, 2026-12-17). Then Phases 1, 3 and 4 were applied as written to a copy of the base commit, with every test of this Test Plan (the 16 matrix rows, the `approvals()` case, the `blockedText()` case, the loopback and Simulation tests including both two-retry variants) and the two changed tests above: `tsc` clean, prettier clean, `node --test test/*.test.cjs` 321 pass, 0 fail (2026-12-17). That copy is scratch work, not a commit; the implementer runs the gate again. `approvedUploads()` has no separate case: matrix rows 1, 4 and 16 assert the count it returns.
