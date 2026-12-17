# Feature Specification: An identical generated preload is not uploaded again

**Feature Branch**: `030-skip-unchanged-preload`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4 (finding R6, job 036-A): "The exact first comparison correctly queues nothing. Adding an SAP-only extra, having both sides converge, or changing only the build fingerprint each queued an identical preload." `src/core.ts:plan` queues `Component-preload.js` in Incremental mode when the build fingerprint differs from the baseline's, when any file was added or modified locally since the baseline, or when a baseline entry is missing locally, even when SAP already holds exactly the preload just built. The test "no baseline, SAP equals the project: nothing to upload, the preload included" in `test/core.test.cjs` and `TEST-RESULTS.md` ("a recorded build change still regenerates the preload") pin the old rule on purpose, so the change needs a superseding ADR.

## Problem Statement

Every Incremental deployment writes `Component-preload.js` whenever something about the project moved since the baseline, whether or not the bundle changed. Each such write is a real change on SAP: a conditional PUT, a readback, a transport request chosen or created for it in a transportable package, and an application index recalculation. Developers see "Deploy 2 files" for a comment-only edit (the UI5 build strips comments, so the bundle is byte-identical), "Deploy 1 file" after a colleague deployed the same change (converged), and "Deploy 1 file" after changing `ui5.yaml` metadata that does not alter the bundle. Each redundant upload adds a transport entry and a window in which SAP holds a half-written application.

The planner already compares every other file with SAP's digest. The preload is the one file whose upload is decided by indirect signals instead of by its content.

## Goals & Non-Goals

**Goals**

- In Incremental mode (and a retry, which plans as Incremental), queue `Component-preload.js` only when SAP's digest of it differs from the digest of the preload built for this run, or SAP has none.
- Keep building the preload on every preview and deployment (DECISION-LOG: "Build every preview for deterministic inspection of the actual preload").
- Keep explicit Full uploading every file, the preload included and last.
- Keep the preload conflict rules of `docs/adr/2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md` unchanged: a preload changed on SAP is a conflict, replaced only under that ADR's conditions.
- A run that uploads nothing makes zero writes, chooses or creates no transport request and does not recalculate the application index.
- A plan that cannot run (conflicts, or no baseline without Full) is never labelled "Up to date".
- An Incremental run whose plan uploads nothing, while the stored baseline differs from what SAP and the project now agree on, records the new baseline (workspace state only), so Changes to Deploy stops listing converged files.

**Non-Goals**

- Other generated files. In build-files mode (`dist`) every output file, `-dbg.js` copies included, is already compared by digest like a source; only `Component-preload.js` has a special rule. This spec adds a guard test for that and changes nothing there.
- Changing the build fingerprint (spec 027 owns its inputs).
- Retry approval semantics (spec 025) and preload replacement with remote-only modules (spec 029).
- Recording a History entry for a run that uploads nothing.

## User Scenarios & Testing

### User Story 1 - A comment-only edit uploads only the edited file (Priority: P1)

A developer adds a comment to `Component.js` and deploys Incremental. The built preload is byte-identical to the one on SAP.

**Why this priority**: The most common daily edit. Today it writes two files.

**Independent Test**: The live mock test "live $TMP: Full creates ZAPP, then an edit deploys one file" asserts only `PUT Component.js`.

**Acceptance Scenarios**:

1. **Given** a verified deployment and a comment appended to `Component.js`, **When** Incremental runs, **Then** SAP receives exactly one PUT, for `Component.js`, and the run ends Verified.
2. **Given** a code change to `Component.js` that changes the bundle, **When** Incremental runs, **Then** SAP receives `PUT Component.js` then `PUT Component-preload.js`, preload last.

### User Story 2 - Nothing to upload means nothing written (Priority: P1)

**Acceptance Scenarios**:

1. **Given** SAP holds an extra file that the baseline also lists but the project does not (an import or a direct comparison), and every project file equals SAP's, **When** Incremental runs, **Then** "ZAPP is up to date with your local files." is shown, no confirmation is asked, SAP receives no PUT or POST of a file, no transport request is created, and no application index request is sent.
2. **Given** a colleague deployed exactly the local edit (local and SAP converged, the baseline older), **When** Incremental runs, **Then** nothing is uploaded, the baseline becomes the plan's `next` (`{ index, build }`), the log says the baseline was updated, and a following local edit is compared with the new baseline.
3. **Given** only the build fingerprint changed (for example `ui5.yaml` metadata) and the built preload equals SAP's, **Then** the plan uploads nothing.

### User Story 3 - A different or missing preload is still uploaded (Priority: P1)

**Acceptance Scenarios**:

1. **Given** SAP's preload differs from the built one and the baseline equals SAP's (not a conflict), **Then** the preload is uploaded, last.
2. **Given** SAP has no preload and the baseline has none, **Then** the preload is uploaded, last.
3. **Given** an unbundled asset (`img/logo.png`) changed and the preload is identical, **Then** only the asset is uploaded.
4. **Given** Full, **Then** every file, the preload included and last, is uploaded.

### User Story 4 - A blocked plan is never "Up to date" (Priority: P2)

**Acceptance Scenarios**:

1. **Given** a plan with conflicts, or without a baseline and not Full, and an identical preload, **Then** Changes to Deploy does not show "Up to date" and the plan without a baseline still lists the preload for upload (it can only run as Full).

### Edge Cases

- **Line endings**: the decision compares `digest()` values (CRLF-insensitive for text), as for every other file; SAP stores text with CRLF and its inventory is read with the same `digest()`. A preload that differs only in line endings is identical on SAP and is not uploaded. This is the established comparison, not a local-integrity check, so `hash()` is not used.
- **Non-deterministic builds**: a build that embeds a timestamp produces a different preload each time and is uploaded each time, as today.
- **Cancelled or interrupted run before the preload**: SAP's preload is the old one, so the retry uploads it (it differs), as today.
- **A local file removed** that was bundled: the rebuilt preload differs and is uploaded. An unbundled file removed: nothing is uploaded, the file stays on SAP and is listed under Kept on SAP.
- **Preview** never records a baseline; a preview that shows "Up to date" while the stored baseline is older leaves the stored baseline as it is. The next Incremental run records it. Spec 026 (status model) may revisit this.
- **Teammate's preload replaced** (ADR 2026-12-16): SAP's preload differs from the built one, so it is uploaded, as today.

## Requirements

### Functional Requirements

- **FR-001**: `plan()` MUST queue `Component-preload.js` when `full` is true, when there is no baseline, or when SAP's digest of it (`remote[preload]`, absent counts as different) differs from the digest of the built preload; otherwise it MUST NOT queue it. The build fingerprint, local additions, modifications and baseline entries missing locally MUST NOT queue it.
- **FR-002**: The preload stays the last entry of `upload` whenever it is queued.
- **FR-003**: The preload conflict and replaced rules (ADR 2026-12-16) and the early return for a preload conflict stay unchanged.
- **FR-004**: An Incremental or retry run whose plan is not blocked and uploads nothing MUST NOT choose or create a transport request, write a file or request the application index; it MUST show the existing "… is up to date with your …" notification.
- **FR-005**: In the run of FR-004, when the stored baseline exists or the run compared directly with SAP, and `matches(remoteIndex, p.next)` holds, and the stored baseline differs from `p.next` (index or build), the baseline MUST be set to `p.next` and `"src" + k` to the run's source, and one log line MUST say so. Preview MUST NOT store a baseline.
- **FR-006**: The first row of Changes to Deploy MUST NOT read "Up to date" for a blocked plan.
- **FR-007**: The plan log MUST NOT contain an empty line when nothing is uploaded.
- **FR-008**: A superseding ADR MUST record the new preload rule, naming the superseded rule ("a recorded build change still regenerates the preload", `TEST-RESULTS.md`) and stating that the ADR of 2026-12-16 is unchanged.

### Key Entities

- **Plan** (`ReturnType<typeof plan>`): unchanged shape. `upload` may now be empty while `modified`/`added` are not.
- **Baseline** (`Base`, workspace state key `key(target, root)`): written by FR-005 without a History entry.

## Success Criteria

- **SC-001**: The failing-first cases of the Test Plan fail at the current `HEAD` (verified for the planner cases on a scratch build of `e1d65b9`) and pass after the change.
- **SC-002**: `bash factory/checks.sh` passes; the 16 golden traces listed in the file boundary change only as listed in Phase 3.
- **SC-003**: Zero file writes, zero transport creations and zero application-index requests in the zero-upload tests.

## Assumptions

- The UI5 build is deterministic for an unchanged project (spec 025 relies on this too). Verified locally: two builds of `test/freestyle` give the same preload digest; a comment appended to `Component.js` gives the same digest; a code change gives a different one.
- The roadmap orders 036-A after specs 024–029. Steps that touch `plan()` must be re-verified after spec 025 (which adds a sixth `plan()` argument and an approved-preload rule) and spec 029 (which changes the replaced rule). The rule here is independent of both: it only replaces the final `if (...) upload.push(preload)` condition.

## Proposed Architecture

1. **Planner** (`src/core.ts:plan`): the final condition becomes `full || !base || current.get(preload) !== index[preload]`. The conflict computation, the replaced rule and its early return stay above it unchanged. `!base` keeps a plan without a baseline non-empty, so it is still `needsFull` with something to show.
2. **Zero-upload run** (`src/deployment.ts`): the branch `if (!p.upload.length) { ui.notify("info", upToDate); return; }` in `run()` calls a new helper `upToDateRun(y)`. It writes the baseline when FR-005 applies, then notifies. No repository write method is reached because `upload()` (which calls `chooseWriter()`, the only place a request is chosen) is not called.
3. **Rows and log** (`src/flow.ts`): `nextRow()` checks `!x.blocked` before "Up to date"; its "First deployment to an existing BSP" branch no longer requires `mode === "Preview"`. `planLog()` writes each upload line with its own leading newline, so no line is left when there is none.
4. **ADR** `docs/adr/2026-12-17-an-identical-preload-is-not-uploaded-again.md`.

```mermaid
flowchart TD
  B[build preload] --> P{plan: full or no baseline\nor SAP preload differs?}
  P -- yes --> U[preload queued last]
  P -- no --> S[preload not queued]
  U --> R{upload empty?}
  S --> R
  R -- no --> W["upload(): request, writes, readback, index"]
  R -- yes, Preview --> N[notify up to date]
  R -- yes, Incremental/retry --> A[baseline := next if it differs\nnotify up to date]
```

## Alternatives Considered

1. **Keep queuing on fingerprint change, skip only on converged and extra-file cases.** Rejected: the fingerprint case is the same waste (identical bytes written), and three special cases keep the indirect-signal design the finding criticises.
2. **Queue the preload when any bundled source is uploaded, else compare digests.** Rejected: a comment-only edit uploads a source whose bundle is identical; the digest is the only reliable evidence and is already computed.
3. **Upload the preload when identical but skip its readback.** Rejected: still a write, a transport entry and an index recalculation.
4. **Leave the baseline untouched on a zero-upload run.** Rejected: after a converged change, Changes to Deploy would list the file as changed since the deployment forever, while the preview says "Up to date" (the R9 contradiction, spec 026).
5. **Record the baseline on a zero-upload Preview as well.** Rejected: a preview is a look; recording a baseline there would make Preview change state that drives conflict detection. Incremental is an explicit request to bring SAP and the record in line.
6. **Ask "Use the files on SAP as the baseline?" as `adopt()` does.** Rejected: the user already asked to deploy; the evidence (the inventory read in this run equals every local file) is the same that `deployed()` relies on after a write. Reconcile keeps its question because there the user chooses SAP's files without a plan.

## Risks & Mitigations

| Risk                                                                                                          | Mitigation                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| A build whose preload misses a module but has the same bytes as SAP's (impossible: same bytes, same content). | None needed: equality of content is the criterion.                                                                                               |
| A colleague's preload equals ours but their sources differ from ours.                                         | Their sources are conflicts or uploads by the existing per-file rules; the preload is the same file either way.                                  |
| The baseline written by FR-005 hides a later SAP change.                                                      | It is written from the inventory read in this run, after `matches()`; a change after that is detected at the next run like after any deployment. |
| 16 golden traces change.                                                                                      | Phase 3 lists every expected diff; any other diff stops the job. Never run `UPDATE_TRACES=1` without inspecting `git diff test/traces/`.         |
| Specs 025/029 edit the same lines in `plan()`.                                                                | Marked "re-verify after spec 025/029"; this spec changes only the final condition.                                                               |
| Users read "1 file" where they expected 2.                                                                    | CHANGELOG and README say the preload is uploaded only when its content changed.                                                                  |

## Open Decisions

1. **Baseline on a zero-upload Incremental (FR-005).** Options: (a) record `p.next` silently with a log line (recommended); (b) leave the baseline; (c) ask first. Default (a), see Alternatives 4–6. Note that (a) also covers a run that compared directly with SAP (no baseline yet, not Full): such a run then records a first baseline without the question "Use the files on … as the baseline?" that **Use SAP Version as Baseline** asks. The evidence is the same `matches(remoteIndex, p.next)` that `adopt()` checks; the difference is only that the user asked to deploy rather than to adopt. If the owner wants the question there, the plan changes in one place: `upToDateRun()` requires `base` instead of `base || direct`.
2. **Listing the new ADR in `CLAUDE.md` "Decisions".** Left to the owner, as for the other 2026-12-17 ADRs.

## Source Traceability

Sources: (1) the owner's review "FioriOps 0.3.4", section "036-A · R6"; (2) the owner's zero-rework execution plan, section 3 table row `036-A` and the rules of sections 1 and 5; (3) the owner's review test scripts, Script 5 `review-cts-and-preload.cjs` (checks 036-A.1, 036-A.2) and Script 7 `review-zero-rework-gate.cjs`. Tests added during this audit are marked "added in audit, not run" in the Test Plan.

| Source | Item                                                                                                                                                                                                                                                                           | Spec ref                                                                                                                                                             | Status               | Note                                                                                                                                                                                                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | Observed: exact first comparison queues nothing                                                                                                                                                                                                                                | Existing test "no baseline, SAP equals the project: nothing to upload, the preload included" (`test/core.test.cjs:627`, kept per Phase 3.1); test 1 with `build: ""` | Covered              | Probe 036-A.1 case 1 passes at `d1bd9d5`. Without any baseline the plan still lists the preload and needs Full (test 8).                                                                                                                             |
| 1, 2   | SAP-only extra file queues an identical preload                                                                                                                                                                                                                                | FR-001; tests 1, 13, 18(b)                                                                                                                                           | Covered              | Test 1 now also covers `.Ui5RepositoryIgnore` (probe 036-A.1 case 2).                                                                                                                                                                                |
| 1, 2   | Both sides converged queues an identical preload                                                                                                                                                                                                                               | FR-001, FR-005; tests 2, 14, 16                                                                                                                                      | Covered              |                                                                                                                                                                                                                                                      |
| 1, 2   | Build-fingerprint-only change queues an identical preload (intentional in the existing test)                                                                                                                                                                                   | FR-001; tests 3, 18(a); Phase 3.1                                                                                                                                    | Covered              | Pinning test and `TEST-RESULTS.md:54` sentence changed in Phases 3 and 4.                                                                                                                                                                            |
| 1, 2   | Keep rebuilding when inputs change                                                                                                                                                                                                                                             | Goals 2; Proposed Architecture 1                                                                                                                                     | Covered              | Only the queue condition changes; `prepare()` is untouched.                                                                                                                                                                                          |
| 1, 2   | Compare every generated output with the remote digest                                                                                                                                                                                                                          | FR-001; Non-Goals 1; test 10                                                                                                                                         | Deliberately departs | Only `Component-preload.js` has a special rule (`src/core.ts:plan`, `if (name === preload) continue`); build-files outputs, `-dbg.js` included, already go through the per-file digest loop of `plan()`. Test 10 guards that.                        |
| 1, 2   | Preserve explicit Full                                                                                                                                                                                                                                                         | FR-001, Goals 3; test 9                                                                                                                                              | Covered              |                                                                                                                                                                                                                                                      |
| 1, 2   | Preserve conflict protection                                                                                                                                                                                                                                                   | FR-003; Phase 2.1 keeps the early return                                                                                                                             | Covered              |                                                                                                                                                                                                                                                      |
| 1, 2   | Preserve generated (preload-last) ordering                                                                                                                                                                                                                                     | FR-002; tests 6, 15                                                                                                                                                  | Covered              |                                                                                                                                                                                                                                                      |
| 1, 2   | Record the change in a superseding ADR, written first                                                                                                                                                                                                                          | FR-008; Phase 0                                                                                                                                                      | Covered              | Phase 0 added in audit: the plan says "first".                                                                                                                                                                                                       |
| 1, 2   | Unbundled asset change uploads the asset only                                                                                                                                                                                                                                  | US3.3; test 4                                                                                                                                                        | Covered              |                                                                                                                                                                                                                                                      |
| 1, 2   | Genuinely changed or missing preload is uploaded                                                                                                                                                                                                                               | US3.1, US3.2; tests 6, 7                                                                                                                                             | Covered              |                                                                                                                                                                                                                                                      |
| 1, 2   | Zero CTS, index and file mutations when nothing is uploaded                                                                                                                                                                                                                    | FR-004, SC-003; tests 13, 16, 18                                                                                                                                     | Covered              | "0 CTS calls" = no `POST …/cts/transports`; the read-only `transportchecks` POST of planning may occur (test 16 note). Tests 16 and 18 assert the index request is absent.                                                                           |
| 1, 2   | Never label a blocked plan "Up to date"                                                                                                                                                                                                                                        | FR-006; tests 11, US4                                                                                                                                                | Covered              |                                                                                                                                                                                                                                                      |
| 3      | 036-A.1 (four `plan()` cases: post-import empty fingerprint, post-import + kept housekeeping file, converged, fingerprint drift)                                                                                                                                               | Tests 1–3                                                                                                                                                            | Covered              | Case 1 passes at `HEAD` already.                                                                                                                                                                                                                     |
| 3      | 036-A.2 (loopback preview after import with a kept SAP file shows "Up to date")                                                                                                                                                                                                | Test 17                                                                                                                                                              | Missing → added      | Promoted from the probe as a `node:test` case.                                                                                                                                                                                                       |
| 3      | Probe run with `--assert`                                                                                                                                                                                                                                                      | SC-001                                                                                                                                                               | Partly               | At `d1bd9d5`: 036-A.1 case 1 PASS, cases 2–4 FAIL, 036-A.2 FAIL; 035-F.1/F.2 and 035-G.1/G.2 FAIL, 035-G.3 PASS. After this spec 036-A.1 and 036-A.2 must pass. The whole script passes `--assert` only after specs 028 (035-F) and 029 (035-G) too. |
| 2      | Trap: `src/core.ts` final `upload.push(preload)` condition                                                                                                                                                                                                                     | Input, Phase 2.1                                                                                                                                                     | Covered              | Checked at `d1bd9d5`: lines 106–117 as quoted.                                                                                                                                                                                                       |
| 2      | Budget: `planStage()` 150/150 not touched                                                                                                                                                                                                                                      | File boundary                                                                                                                                                        | Covered              | `run()` gains one line; `upToDateRun()` is new.                                                                                                                                                                                                      |
| 2      | Generic factory rules (failing-first, `vscode` only in `extension.ts`, raw vs normalized digest, typed errors, `randomUUID` secrets and `realpathSync.native`, coupled docs and patch check, golden traces inspected line by line, evidence honesty, protected files, no push) | Phases 1–5; Edge Cases (line endings); tests 16–18 secret note                                                                                                       | Covered              | `digest()` is the right comparison here (SAP comparison, not a local-integrity guard). README line 39 is outside the patch hunks (lines 4–10 and 150–156).                                                                                           |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `docs/adr/2026-12-17-an-identical-preload-is-not-uploaded-again.md`

Modified:

- `src/core.ts` (`plan`)
- `src/deployment.ts` (`run`, new `upToDateRun`, new type `UpToDateIn`)
- `src/flow.ts` (`nextRow`, `planLog`)
- `test/core.test.cjs`
- `test/commands.test.cjs`
- `test/live.test.cjs`
- `test/dist.test.cjs`
- `test/flow.test.cjs`
- `test/traces/flow-pull.json`, `test/traces/sim-compare.json`, `test/traces/sim-import-conflict.json`, `test/traces/sim-import-kept.json`, `test/traces/sim-palette-deploy.json`, `test/traces/sim-reconcile.json`, `test/traces/sim-review-once.json`, `test/traces/sim-stale-added.json`, `test/traces/sim-stale-deleted.json`, `test/traces/sim-stale-local.json`, `test/traces/sim-stale-notification.json`, `test/traces/sim-stale-old-notification.json`, `test/traces/sim-stale-source.json`, `test/traces/sim-stale-target.json`, `test/traces/sim-stale-tree.json`, `test/traces/live-tmp-incremental.json`
- `CHANGELOG.md`, `README.md`, `USER-GUIDE.md`, `TEST-RESULTS.md`

Not touched: `planStage()` (150/150 lines), `factory/`, the constitution, `close-transport-gate.patch` (README line 39 is outside its hunks).

### Phase 0 - ADR first

Before any test or `src/` change, write and commit `docs/adr/2026-12-17-an-identical-preload-is-not-uploaded-again.md` with the text of Phase 4.1 (the owner's execution plan: "Write a superseding ADR in `docs/adr/` first").

### Phase 1 - Failing-first tests (recorded red, no `src/` change)

Add the tests of the Test Plan marked "red". Run `npx tsc && node --test test/core.test.cjs test/commands.test.cjs test/live.test.cjs test/flow.test.cjs` and record in `factory/jobs/<job>/` which fail and why (expected: each fails on `upload` containing `Component-preload.js`, on the PUT list, or on the row label). Tests marked "guard" must pass already.

### Phase 2 - The rule (`src/core.ts`, `src/flow.ts`, `src/deployment.ts`)

1. `src/core.ts:plan` (re-verify after spec 025/029): replace the block

   ```ts
   if (
     full ||
     upload.length ||
     // A baseline without a build fingerprint ...
     (base?.build ? build !== base.build : !base) ||
     [...old.keys()].some((n) => !files.has(n)) ||
     current.get(preload) !== index[preload] ||
     added.length ||
     modified.length
   )
     upload.push(preload);
   ```

   with

   ```ts
   // The preload is generated: it goes up when SAP's differs from the one
   // built now (or SAP has none), never because of how it came about
   // (docs/adr/2026-12-17-an-identical-preload-is-not-uploaded-again.md).
   // Without a baseline the plan needs Full, which uploads everything.
   if (full || !base || current.get(preload) !== index[preload])
     upload.push(preload);
   ```

   The parameter `build` stays (it goes to `next`). The comment above `added`/`modified` ("drives the preload rule") becomes "What changed locally since the baseline: shown in the plan."

2. `src/flow.ts:nextRow`: change the second condition `mode === "Preview" && p.needsFull && !x.fresh` to `p.needsFull && !x.fresh`, and the "Up to date" condition `!p.upload.length` to `!p.upload.length && !x.blocked`. A blocked plan with no upload that reaches the last branch shows `{ label: mode, description: where, icon: "info" }` as today.

3. `src/flow.ts:planLog`: replace

   ```ts
   summary +
   "\n" +
   uploads
     .map((r) => "  upload  " + r.label + "  (" + r.description + ")")
     .join("\n") +
   ```

   with

   ```ts
   summary +
   uploads
     .map((r) => "\n  upload  " + r.label + "  (" + r.description + ")")
     .join("") +
   ```

4. `src/deployment.ts`:
   - Add after `type AdoptIn`:

     ```ts
     /** What a run with nothing to upload reads. */
     type UpToDateIn = Pick<
       Displayed,
       | "base"
       | "bsp"
       | "c"
       | "direct"
       | "k"
       | "mode"
       | "p"
       | "remoteIndex"
       | "source"
       | "upToDate"
     >;
     ```

   - In `run()`, replace `if (!p.upload.length) { ui.notify("info", upToDate); return; }` with `if (!p.upload.length) return upToDateRun(y);`, and remove `upToDate` from the destructuring `const { mode, p, blocked, bsp, upToDate, remoteIndex } = y;` (tsc reports it unused otherwise).
   - Add after `adopt()`:

     ```ts
     /**
      * Nothing to upload: SAP holds every local file. A baseline that differs
      * from what SAP and the project now agree on moves to it, as after a
      * deployment; a preview only reports.
      */
     async function upToDateRun(x: UpToDateIn) {
       const { ui, state } = x.c;
       const { base, direct, k, mode, p, remoteIndex, source, bsp } = x;
       if (
         mode !== "Preview" &&
         (base || direct) &&
         matches(remoteIndex, p.next) &&
         !(
           base &&
           sameIndex(base.index, p.next.index) &&
           base.build === p.next.build
         )
       ) {
         await state.update(k, p.next);
         await state.update("src" + k, source);
         ui.log(
           bsp +
             " already holds every local file: baseline updated, nothing was uploaded.",
         );
       }
       ui.notify("info", x.upToDate);
     }
     ```

     Add `sameIndex` to the import list from `"./core"`. `previewEnd()` keeps its own `!p.upload.length` branch (Preview never reaches `run()`'s branch). Run `npx prettier --write src/deployment.ts`. `run()` stays under 100 lines.

### Phase 3 - Existing tests and traces whose expectation changes

Change exactly these, and nothing else:

1. `test/core.test.cjs`:
   - "config-only change forces preload, unchanged file drift blocks execution": rename to "a config-only change with an identical preload uploads nothing; unchanged file drift still blocks execution"; `a.deepEqual(p.upload, [])`; the `deploy()` rejection with `/Remote changed/` stays (deploy validates and reads the inventory before the loop).
   - "the changes list: each file in one place, conflicts never as uploads or unchanged": `a.deepEqual(p.upload, ["local.js"])` (the fixture preload bytes are identical on SAP).
   - "no baseline, SAP equals the project: nothing to upload, the preload included": replace the last assertion block ("A recorded, different build still regenerates the preload") with `a.deepEqual(plan(small, "b2", remote, { index: remote, build: "b1" }).upload, [])` and the comment "A recorded, different build with an identical preload uploads nothing."
2. `test/dist.test.cjs` "switching the source for one target shows the differences and deletes nothing": remove `"Component-preload.js"` from the `toDist.upload` and the `toWeb.upload` expectations (both modes build the same bundle).
3. `test/live.test.cjs` "live $TMP: Full creates ZAPP, then an edit deploys one file": the comment-only edit now expects `["PUT Component.js"]`. After `golden("live-tmp-incremental", …)`, add a second step: replace `manifest: "json" },` with `manifest: "json" },\n    edited: true,` in `webapp/Component.js`, clear `sap.log`, push `"Continue"`, run `fdm.deploy` with `{ label: "", root }`, and assert `["PUT Component.js", "PUT Component-preload.js"]` and History result Verified.
4. Traces: run `UPDATE_TRACES=1 node --test test/commands.test.cjs test/flows.test.cjs test/live.test.cjs` once, then inspect `git diff test/traces/`. Allowed differences only:
   - the line `"  upload  Component-preload.js  (generated)"` removed;
   - the summary count and bytes lowered accordingly (for example `2 files to upload (603 B)` → `1 file to upload (158 B)`, `1 file to upload (445 B)` → `0 files to upload (0 B)`), in the log and inside confirmation texts;
   - "Deploy 2 files"/"Deployed 2 files"/"Ready to deploy 2 files"/"Deployed and verified 2 files" → the 1-file wording;
   - the `Component-preload.js` child and, when it was the only child, the whole `Upload (1)` group removed from trees;
   - in `live-tmp-incremental.json`: the question and message "Deploy 2 files to ZAPP?" → "Deploy 1 file to ZAPP?", "2 files to upload (612 B)" → "1 file to upload (167 B)", and in its `sap` list the three lines `GET …ZAPP%2FComponent-preload.js/content` (the digest check before the write), `PUT …ZAPP%2FComponent-preload.js/content` and the readback `GET` removed;
   - in `sim-reconcile.json`, the trailing empty log line after "0 files to upload (0 B) · 2 unchanged …" removed (FR-007).
     Any other difference is a defect: stop and report. (Verified on a scratch copy of `e1d65b9` with Phases 2 and 3 applied: exactly these 16 files change in exactly these ways, and the whole suite then passes, 293 tests.)

### Phase 4 - ADR and documents

1. `docs/adr/2026-12-17-an-identical-preload-is-not-uploaded-again.md` (written in Phase 0; here only checked against the final code): Date 2026-12-17; Decision (FR-001, FR-005); "This supersedes the planner rule recorded in `TEST-RESULTS.md` (0.3.x planner list) that a recorded build change, a local addition or modification, or a baseline entry missing locally regenerates and uploads the preload. The preload is still built for every preview and deployment (DECISION-LOG). `2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md` is unchanged."; Why (R6: redundant writes, transport entries, index recalculation); Rejected (Alternatives 1–6 in one line each).
2. `CHANGELOG.md` under `## Unreleased`: "**The preload is uploaded only when it changed.** An Incremental deployment uploads `Component-preload.js` only when SAP's differs from the one just built (or SAP has none). A comment-only edit, a change made on SAP and locally alike, or a changed `ui5.yaml` that leaves the bundle as it is no longer write it again. When nothing is to be uploaded, nothing is written and no transport request is used; the deployment record moves to the files SAP and the project now share. Full still uploads every file. Tested with Simulation, SAP service mocks and the engine tests."
3. `README.md` line 39: "Edit a file and deploy again. Only that file is uploaded, and the generated preload when its content changed."
4. `USER-GUIDE.md`: line 82 "It uploads the files one at a time and reads each one back. `Component-preload.js`, when it changed, is always last."; line 140 "… uploads the JavaScript file built from it, its `-dbg` copy and, when the bundle changed, `Component-preload.js`."; line 185 "`Component-preload.js` is listed for upload then when the bundle built from your updated files differs from SAP's."
5. `TEST-RESULTS.md`: in the planner line ("Planner: conflicts only under Conflicts, …"), replace "a recorded build change still regenerates the preload" with "an identical preload is not uploaded again (ADR 2026-12-17)". Add under a new heading "## 0.3.6 (spec 030)" the gate run and the red-then-green record of Phase 1 (observed values only).

### Phase 5 - Gate

`npx prettier --write` on every changed source and test file, then `bash factory/checks.sh`. Record the result in `TEST-RESULTS.md` (Phase 4.5) only as observed.

### Test Plan

All new tests use the existing fixtures; secrets in new live tests are `crypto.randomUUID()`.

`test/core.test.cjs`:

1. "an identical preload is not uploaded: a file SAP holds that the baseline lists and the project does not" (red): for each extra `x` of `"x.png"` and `".Ui5RepositoryIgnore"` (an import keeps SAP's housekeeping files; review probe 036-A.1 "post-import + kept/skipped remote file"), `r = { ...digests(small), [x]: "x" }`; for `build: ""` and for `build: "b1"`, `plan(small, "b1", r, { index: r, build })` has `upload` `[]`, `deleted` `[x]`, `conflicts` `[]`. The `.Ui5RepositoryIgnore` variant was added in the source audit and has not been run.
2. "an identical preload is not uploaded: local and SAP converged" (red): `files = new Map(small).set("a", Buffer.from("9"))`, `plan(files, "b1", digests(files), { index: digests(small), build: "b1" })` has `upload` `[]`, `modified` `["a"]`, `conflicts` `[]`.
3. "an identical preload is not uploaded: only the build fingerprint changed" (red): `plan(small, "b2", digests(small), { index: digests(small), build: "b1" }).upload` is `[]`.
4. "an unbundled asset change uploads the asset only" (red): files with `i.png` = `Buffer.from([1, 2])`, remote and base `{ ...digests(small), "i.png": "old" }`: `upload` `["i.png"]`.
5. "an unbundled file removed locally uploads nothing" (red): remote and base `{ ...digests(small), "i.png": "x" }`, files `small`: `upload` `[]`, `deleted` `["i.png"]`.
6. "a different preload on SAP is uploaded last" (guard): remote and base `{ ...digests(small), [preload]: "old" }`, files with `a` changed: `upload` `["a", preload]`.
7. "a preload missing on SAP is uploaded" (guard): remote and base `digests(small)` without the preload key: `upload` `[preload]`.
8. "without a baseline the preload stays listed and the plan needs Full" (guard): `plan(small, "b1", digests(small))`: `upload` `[preload]`, `needsFull` true.
9. "Full uploads every file, the preload last" (guard): `plan(small, "b1", digests(small), { index: digests(small), build: "b1" }, true).upload` is `["a", "b", preload]`.
10. Build files (red, `test/dist.test.cjs`): in the existing test "dist mode: first deployment, unchanged second run plans zero uploads, one edit uploads its files", after `const edit = await cycle();` add `a.ok(!sent.includes(preload), "a comment leaves the bundle as it is");`. Verified on a scratch build: passes with the new rule; at `HEAD` the preload is sent.

`test/flow.test.cjs`:

11. "planRows: a blocked plan is never Up to date" (red): `planRows` with `plan.needsFull` true, `upload` `[]`, `conflicts` `[]`, `mode` `"Incremental"`, `blocked` true, `fresh` false: first row label is "First deployment to an existing BSP", not "Up to date".
12. "planLog: no empty line without uploads" (red): `planLog("t", "s", [], p, [])` with `p.conflicts` `["a"]`, `p.deleted` `[]`: equals `"\nt  s\n  conflict  a"`.

`test/commands.test.cjs` (Simulation; the fixture `test/freestyle/webapp` holds `manifest.json` and `Component.js` only):

13. "Incremental with an identical preload and a file only on SAP writes nothing and records the baseline" (red; verified red at `HEAD` and green with the change on a scratch copy):

    ```js
    const { ed, root, st } = await setup();
    const { files, build } = await prepare(root, "webapp");
    const local = {};
    for (const [n, b] of files) local[n] = digest(b);
    const remote = { ...local, "extra.png": "e".repeat(64) };
    await st.update(remoteKey, remote);
    ed.answers.push("Simulation", 0, "$TMP", BSP);
    await ed.run("fdm.incremental", { label: "", root });
    a.equal(ed.answers.length, 0, "every scripted answer was asked");
    a.ok(!ed.asked.some((q) => /Run the simulated deployment/.test(q.title)));
    a.ok(
      ed.messages.some(
        (m) => m.text === "ZREVIEW is up to date with your local files.",
      ),
    );
    a.deepEqual(st.get(remoteKey), remote);
    a.deepEqual(st.get("requests", []), []);
    a.deepEqual(st.get("history", []), []);
    a.deepEqual(st.get(key(target, root)), { index: local, build });
    a.ok(
      ed.log.some((l) =>
        l.includes(
          "ZREVIEW already holds every local file: baseline updated, nothing was uploaded.",
        ),
      ),
    );
    ```

14. "a change already on SAP moves an older baseline; a reopened window compares with it" (red; verified): as 13 but `remoteKey` = `{ ...local }` and a stored older baseline `st.update(key(target, root), { index: { ...local, "Component.js": digest(Buffer.from("// older\n")) }, build })`; after `fdm.incremental` (same answers): no "Run the simulated deployment" question and `st.get(key(target, root))` deep-equals `{ index: local, build }`. Then open the workspace again as the existing test "after Use SAP Version as Baseline, an edit is compared with that baseline" does (`editor(path.dirname(root), ed.ctx.globalState)`, `workspaceState = new Memento(st.data)`, Test mode, `load`, `refresh`), append `"\n"` to `webapp/manifest.json`, `touch`, `settled(reopened)`; `labels(again)` deep-equals `["1 file changed since the baseline", "Changed locally (1)", "  manifest.json · changed"]`. (The reopened window has no preview, so this proves the stored baseline moved.)

`test/live.test.cjs` (loopback SAP, `serve(t, undefined, { password: crypto.randomUUID() })` for the new test):

15. "live $TMP: Full creates ZAPP, then an edit deploys one file" (red, changed per Phase 3.3).
16. "live transport: a change already on SAP is not written again: no write, no request, no index" (red; verified): `setup(t, "ZDEMO")`; Preview and Full with a new request exactly as the existing test "live transport: Preview creates nothing; Full creates a request …" (answers `"DEV 100", 0, "ZAPP", "$(edit) Enter package name…", "ZDEMO", "Test app"`, then `"$(add) Create new transport request…", "ZAPP: test", "Continue", "Continue"`); `created` is `["D01K900100"]`. Append `"\n// same on both sides\n"` to `webapp/Component.js` and `sap.external("Component.js", fs.readFileSync(<that file>))`. Clear `ed.asked`, `ed.messages`, `seen`, `sap.log`. Run `fdm.incremental` with `{ label: "", root }` and no queued answer. Assert: `ed.asked` is `[]` (no request picker, no confirmation); `sap.log` is `[]`; `created` is still `["D01K900100"]`; no `seen` entry matches `/APP_INDEX_CALCULATE|appindex/i`; a message matches `/is up to date with your local files/`; History length 1; no `seen` entry is `POST /sap/bc/adt/cts/transports` and none is a `PUT` or `POST` under `/sap/bc/adt/filestore/`. The read-only `POST …/cts/transportchecks` of planning may appear: it changes nothing on SAP (the owner's engineering rule: "An ADT transport check uses a read-only POST"), so "0 CTS calls" means no request creation and no `corrNr` write. At `HEAD` the run asks for a transport request (the local modification queues the preload). The `seen` assertions were added in the source audit and have not been run.

17. "live: a preview after an import with a file kept on SAP and an identical preload is Up to date" (red; promotes review probe 036-A.2; added in the source audit, not run): `setup(t)` with a `crypto.randomUUID()` password (see below); Full to `$TMP` as in test 15 (answers `"DEV 100", 0, "ZAPP", "$TMP", "Test app", "Continue"`). `sap.external("kept.png", PNG)` with `PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47])`; replace the stored baseline (the workspace-state value at `key(target, root)` that holds `index` and `build`) with `{ index: { ...index, "kept.png": digest(PNG) }, build: "" }`, which is what `importApp()` records for a BSP with a kept file. Clear `seen`, run `fdm.preview` with `{ label: "", root }`. Assert: the first `fdm2` row label starts with "Up to date"; a group "Kept on SAP (1)" exists; no group starts with "Upload"; every `seen` entry starts with `GET ` or ends with `/transportchecks`. At `HEAD` the rows are "Deploy 1 file", "Upload (1)", "Kept on SAP (1)", "Unchanged (2)" (observed with the probe at `d1bd9d5`).
18. "live transport: a changed build fingerprint and an SAP-only file listed in the baseline write nothing" (red; the owner's execution plan cases 1 and 3 at command level; added in the source audit, not run): as test 16 up to the Full with request `D01K900100`. (a) Add a top-level field `"description": "x"` to the workspace copy's `package.json` (a build-fingerprint input of `prepare()`, not bundled); clear `ed.asked`, `seen`, `sap.log`; run `fdm.incremental` with no queued answer. Assert `ed.asked` `[]`, `sap.log` `[]`, `created` still `["D01K900100"]`, no `seen` entry `POST /sap/bc/adt/cts/transports`, none matching `/APP_INDEX_CALCULATE|appindex/i`, and a message matching `/is up to date with your local files/`; the stored baseline's `build` now differs from before (FR-005). (b) `sap.external("extra.png", PNG)` and add `"extra.png": digest(PNG)` to the stored baseline's `index` (an import or direct comparison lists it); clear the same lists; run `fdm.incremental` again: the same assertions, and `extra.png` is listed under Kept on SAP in the log.

New live tests (16–18) give `setup()` an optional third parameter `pass = "secret"`, passed to `serve()` and `secrets.store()`, and call it with `crypto.randomUUID()` (owner's execution plan rule 6); existing callers are unchanged.
