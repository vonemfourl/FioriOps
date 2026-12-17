# Feature Specification: Continue Deployment continues exactly one run

**Feature Branch**: `024-retry-pinned-to-journal`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4 (finding R2, job 035-B): "Cancel Full on ZA, cancel Full on ZB, and click ZA's old notification. The next dialog named ZB." The **Continue Deployment** button of the cancel notification (`src/deployment.ts:stopped`), the **Continue Deployment** row of the cancel rows (`src/flow.ts:cancelRows`) and the **Continue Deployment** row after a local edit (`src/local.ts:localEdit`) pass only `{ label: "", root }`. `src/deployment.ts:modeOf` then continues the newest history entry of whatever target `sel<root>` names at that moment.

## Problem Statement

A cancelled or interrupted deployment leaves an application partly updated on SAP. The user is offered **Continue Deployment** in three places. None of the three says which run it continues. The retry rebuilds its target from the last remembered selection (`sel<root>` in workspace state), which any later run of the same folder overwrites, even a run the user cancels in the wizard. A stale button can therefore open the confirmation of another BSP, another client or another run. The confirmation still asks before anything is written, so nothing is deployed without consent. But the user is asked to confirm a deployment they did not choose, under a button that names a different one. A user who reads only the button and clicks **Continue** deploys to the wrong application.

Run from the Command Palette, **Retry Interrupted Deployment** asks the whole wizard (system, source, package, BSP), then reports "No interrupted or cancelled deployment for this target." when the user guessed the target wrong.

## Goals & Non-Goals

**Goals**

- Every **Continue Deployment** action carries the id of the history entry (journal) it continues, and a retry continues that entry or nothing.
- A stale action (an entry that is resolved, replaced by a later run, gone from History, of another application, or whose connection was removed or changed) is refused before any sign-in, SAP request or question, with a message that says why.
- The target of a pinned retry (connection, client, BSP, package, source, request) comes from the journal entry, never from `sel<root>`.
- **Retry Interrupted Deployment** from the Command Palette and from the Applications context menu asks which run to continue when the application has more than one, and asks nothing when it has none.

**Non-Goals**

- What a retry uploads and which conflicts block it: unchanged here. Per-file consent is spec 025 (R3).
- The status texts of the Applications and Changes to Deploy views: spec 026 (R9). This spec only adds the journal id to the rows that already exist, and keeps a pinned **Continue Deployment** row above the plan of a pinned retry (FR-009).
- A **Continue Deployment** button on the "Upload interrupted" error message. Interrupted runs are continued from the Command Palette, the Applications context menu or Changes to Deploy, as today.
- Marking a run resolved after **Use SAP Version as Baseline**: spec 026 adds that marker and extends the predicate defined here.

## User Scenarios & Testing

### User Story 1 - An old notification continues its own run or nothing (Priority: P1)

A developer cancels a Full deployment to ZA, then cancels a Full deployment to ZB from the same folder. They click **Continue Deployment** on ZA's notification, which is still open. The confirmation names ZA. Nothing about ZB is shown.

**Why this priority**: this is the reported defect. A confirmation for the wrong BSP is one click from a wrong deployment.

**Independent Test**: the Simulation case in `test/commands.test.cjs` named in the Test Plan.

**Acceptance Scenarios**:

1. **Given** a cancelled run on ZA and a later cancelled run on ZB of the same folder, **When** ZA's notification button is clicked, **Then** the confirmation's detail names `ZA on simulation` and never `ZB`.
2. **Given** a cancelled run 1 on ZA and a verified run 2 on ZA, **When** run 1's notification button is clicked, **Then** no question is asked, nothing is read from or written to SAP, and a warning says "A later deployment of ZA on simulation was completed. Nothing was sent."
3. **Given** a cancelled run 1 on ZA and a later cancelled run 2 on ZA, **When** run 1's button is clicked, **Then** nothing is asked or sent and the warning "A later deployment of ZA on simulation is the one to continue. Nothing was sent." offers **Continue Latest Deployment**, pinned to run 2.

### User Story 2 - The rows of Changes to Deploy are pinned too (Priority: P1)

The **Continue Deployment** rows after a cancel and after a local edit carry the journal id, so a row left on screen behaves like the notification.

**Acceptance Scenarios**:

1. **Given** a cancel, **Then** the first row's `args` are `[{ label: "", root, journal: <id of that run> }]`.
2. **Given** a cancel and then a local edit, **Then** the **Continue Deployment** row carries the id of the newest history entry of that folder.

### User Story 3 - A retry whose connection changed is refused (Priority: P2)

**Acceptance Scenarios**:

1. **Given** a cancelled live run, **When** its connection is deleted and the button is clicked, **Then** a warning says "The connection used by this deployment was removed or now points to another system or client. Nothing was sent." No sign-in is asked and no request reaches the mock SAP.
2. **Given** the same, **When** the connection's URL or client was edited instead, **Then** the same warning.
3. **Given** a pinned retry where SAP now reports another package for the BSP, **Then** the run stops with "ZAPP is now in package ZOTHER, not in ZDEMO as when the deployment started. Nothing was uploaded." before any transport request is chosen (SAP was read to learn the package; nothing was written).

### User Story 4 - Retry from the Command Palette asks which run (Priority: P2)

**Acceptance Scenarios**:

1. **Given** cancelled runs on ZA and ZB of one folder, **When** **Retry Interrupted Deployment** runs from the palette, **Then** after the application is chosen the only question before the confirmation is "Continue which deployment of freestyle?", listing ZB then ZA (newest first), each with system, client, mode, result and start time.
2. **Given** exactly one unresolved run, **Then** it is continued without that question.
3. **Given** no unresolved run, **Then** no question is asked after the application and the warning says "No interrupted or cancelled deployment for freestyle."
4. The Applications context menu **Retry Interrupted Deployment** behaves as the palette for its folder (its row carries no journal id in this spec).

### User Story 5 - A changed project file or a released request does not retarget a pinned retry (Priority: P3)

**Acceptance Scenarios**:

1. **Given** `fdm.config.json` changed to name another BSP after the cancel, **When** the run is continued, **Then** it continues on the journal's BSP and the summary names the file's deviation (as today: `docs/adr/2026-12-15-a-changed-project-file-outranks-the-remembered-target-once.md`).
2. **Given** the journal's transport request was released, **When** the run is continued, **Then** the request question "Transport request for ZAPP in ZDEMO" is asked; the released number is never used without asking.

### Edge Cases

- **Entry gone from History.** History keeps the newest 100 entries. A button whose entry has been dropped is refused: "This deployment is no longer in History. Nothing was sent."
- **Entry `In progress`.** After a crash of the editor the entry stays `In progress`. It counts as unresolved and can be continued.
- **Entry of another folder.** A row or button whose journal belongs to another application (by canonical root) is refused: "This deployment belongs to another application. Nothing was sent."
- **Journal without root.** Every action created here carries both. A command argument with a `journal` but no `root` is treated as a palette run (the root is asked) and the journal id is ignored. Reason: `src/extension.ts:activate` passes an argument on only when it has `root`; widening that would let a hand-made argument skip the application question.
- **Duplicate connections.** Two saved connections with the same URL and client and the same user, for a legacy entry that recorded no connection id: the user is asked "Which connection should continue ZA?" between them. An entry written after this change records the id and is matched by it.
- **Simulation entries** (`target.system === "SIM"`) need no connection.
- **Source.** A pinned retry uses the entry's source. When `fdm.config.json` sets another `source`, the existing rule holds: a retry whose source differs from the unfinished run shows a preview first and uploads nothing (`docs/adr/2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md`).
- **Description of a new BSP.** A new BSP whose first file was never uploaded does not exist on SAP yet. The entry records no description; the remembered one is used when `sel<root>` names the same BSP and connection, otherwise the description box is asked as for any new BSP.
- **`journal` on other commands.** Only `fdm.retry` reads `journal`. Preview, Deploy, Full, Incremental and Use SAP Version as Baseline ignore it.

## Requirements

### Functional Requirements

- **FR-001**: Every **Continue Deployment** action created by `stopped()`, `cancelRows()` and `localEdit()` MUST carry `journal: <Entry.id>` next to `root`.
- **FR-002**: A history entry written from now on MUST record the connection id (`profile`, `""` for Simulation) and the canonical root (`canon`) of its run.
- **FR-003**: `fdm.retry` with a `journal` MUST resolve that entry from History before reading `sel<root>`, signing in, reading SAP or asking anything, and MUST refuse with a warning and no further action when the entry is missing, belongs to another application, is resolved, is replaced by a later entry for the same application and target, or names a connection that no longer exists with the same URL and client.
- **FR-004**: A pinned retry MUST take connection, BSP, package, source and transport request from the entry. After the BSP is read, a BSP or package that differs from the entry MUST stop the run with a `Shown` error before any request question.
- **FR-005**: `fdm.retry` without a `journal` MUST list the application's continuable runs (FR-006); with none it warns and stops, with one it pins that one, with more it asks which.
- **FR-006**: A run is continuable when it is the newest entry for its application and target (`key(target)`) and its result is not `Verified`. The predicate lives in one headless function shared with spec 026.
- **FR-007**: The refusals of FR-003 and FR-005 are warnings (`ui.notify("warn", …)`), not errors; the package check of FR-004 is a `Shown` error because it comes after SAP was read. None names a host, user or path.
- **FR-008**: Nothing in this spec changes what a retry uploads, its conflicts or its confirmation text.
- **FR-009**: When the plan of a pinned retry is shown in Changes to Deploy (its confirmation dismissed, or the retry blocked), the rows MUST start with a **Continue Deployment** row pinned to the same entry (`journal`), above the plan rows. At the base commit a dismissed retry confirmation leaves only the plan rows ("Incremental", "Upload (n)", …), so the run's tree action is gone (probe check `035-B.3`). Spec 026 replaces this row's text with the incomplete status and extends it to previews of a target with an open run.

### Key Entities

- **Entry** (`src/deployment.ts`): gains `profile?: string` (connection id, `""` for Simulation) and `canon?: string` (real path of the root). Both optional: older entries lack them.
- **Row** (`src/flow.ts`): gains `journal?: string`, the `Entry.id` a **Continue Deployment** action continues.
- **Pin**: the result of resolving a journal id: the entry and its connection, or the reason it cannot be continued.

## Success Criteria

- **SC-001**: The new cases in `test/commands.test.cjs` and `test/live.test.cjs` named in the Test Plan pass and fail at the base commit for the reason stated there.
- **SC-002**: The probe `review-retry-pinning.cjs` (owner's test scripts, Script 2), run from the repository root after `npm run build`, prints `PASS` for `035-B.1`, `035-B.2` and `035-B.3`. Acceptance is per `PASS` line, not the `--assert` exit code: the same script carries the `035-C` checks of spec 025, of which `035-C.2`, `035-C.6` and `035-C.7` cannot pass as written (see spec 025, SC-002), so `--assert` exits 1 whatever this spec does. At the base commit `035-B.1` already prints `PASS` (it checks only that no question is asked; the base text is "No interrupted or cancelled deployment for this target."), `035-B.2` fails (the detail names ZB) and `035-B.3` fails (`rowArgs: null`: the rows after the dismissed confirmation are the plan's). `035-B.3` passes through FR-009. The repository tests of the Test Plan are the permanent form; the probe is not kept in the repository (owner's test scripts, note under the title).
- **SC-003**: `bash factory/checks.sh` passes; no function exceeds 150 lines and `run()`, `modeOf()`, `showPlan()` and the new functions stay at or below 115. The owner's meta-gate `review-zero-rework-gate.cjs --assert` reports 0 failures (its headroom warnings for `prepare`, `chooseApp`, `planStage` and `activate` exist at the base commit; this spec adds none).

## Assumptions

- The workspace state key `history` holds the newest 100 entries, newest first (`src/deployment.ts:record`).
- Command arguments reach `src/deployment.ts:run` unchanged when they carry `root` (`src/extension.ts:activate`: `run(command.slice(4), arg?.root ? arg : undefined)`); the notification's button passes its `arg` to `executeCommand` (`src/extension.ts:editorUi`).
- A retry is always Incremental (`src/flow.ts:fixedMode`).

## Proposed Architecture

1. **Journal id on the actions.** `Row.journal` is added. `stopped()` passes `j.id` to the notification and to `cancelRows()`; `localEdit()` passes `last.id`. VS Code passes the row's `args` (or the notification's `arg`) to the command; `activate()` already forwards an argument with `root` whole.
2. **A headless resolver, `src/retry.ts`.** Pure functions over the history array and the saved connections, no `vscode`, no state access, only type imports from `src/deployment.ts` (no runtime import cycle):
   - `sameApp(e, root, canon)`: `e.canon === canon` when the entry has `canon`, else `e.root === root`.
   - `continuable(entries, e)`: `e.result !== "Verified"` and the first entry of `entries` with `sameApp` and `key(h.target) === key(e.target)` is `e` itself.
   - `openRuns(entries, root, canon)`: for each distinct `key(target)` of the application, its newest entry, kept when not `Verified`; newest first.
   - `resolvePin(entries, id, root, canon, profiles)`: the entry and its candidate connections, or a refusal reason.
   - `runItem(e, profiles)`: the picker item of a run.
3. **Pinning in `run()`.** For `op === "retry"` a new function `pinRun(c, arg, root, canon)` in `src/deployment.ts` (UI around the resolver) runs right after the root and `canon` are known and before `remembered()`. It returns the entry and connection id, or `undefined` after a warning. `remembered()` then builds `saved` from the pinned entry instead of `sel<root>`; `chooseSystem()` and `chooseApp()` reuse it unchanged (no question is asked for a reused target). After `chooseApp()`, `run()` compares BSP and package with the entry. `modeOf()` takes the pinned entry as `last` instead of searching History by the current target.
4. **What a pinned retry writes.** `chooseApp()` writes the reused selection to `sel<root>` as for any run, so after a pinned retry the row buttons use the target that was continued. `chooseWriter()` writes the request chosen into it as today. (Spec 026 moves this write to after the plan; the pinned values do not change.)
5. **The retry's plan keeps its action (FR-009).** `showPlan()` puts `continueRow()` (new in `src/flow.ts`, also used by `cancelRows()`) above the plan rows when the run is a pinned retry. Only the rows on screen carry it: `Ctx.planned.rows` does not, so in this spec a later local edit that restores the preview's rows (`localEdit()`, "back to what the preview showed") or keeps them out of date (build files) shows them without the row; spec 026 shows the incomplete run's row in every such case.

```mermaid
flowchart LR
  A["Continue Deployment\n{root, journal}"] --> B["run(): root, canon"]
  B --> C{"op = retry?"}
  C -- no --> R["remembered(): sel<root>"]
  C -- yes --> P["pinRun(): resolvePin / openRuns"]
  P -- refused --> W["warning, nothing sent"]
  P -- entry --> R2["remembered(): saved = entry's target"]
  R2 --> S["chooseSystem / chooseApp (no questions)"]
  S --> V{"BSP and package = entry?"}
  V -- no --> E["Shown error, nothing sent"]
  V -- yes --> M["modeOf(): last = entry"] --> PL["planStage ... confirmation"]
```

## Alternatives Considered

1. **Keep resolving by root, but refuse when `sel<root>` changed since the cancel.** Rejected: it needs a second record of "the target at cancel time", which is what the journal already holds, and it still cannot tell two runs on the same target apart (Story 1, scenarios 2 and 3).
2. **Resolve the journal id to the newest unresolved entry of its target instead of refusing a superseded one.** Rejected as the silent default: the user clicked a button describing run 1; continuing run 2 without saying so is the same class of surprise as R2. The refusal offers **Continue Latest Deployment** instead, one click away.
3. **Put the id in the notification text and parse it back.** Rejected: user-facing text is not an interface, and `Row` already carries `review` ids the same way.
4. **Store the full remote index of the cancelled run in the entry and resume from it.** Rejected here (also in `docs/adr/2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md`): it is a planning change, not a targeting one, and stores every remote digest in workspace history.
5. **Widen `activate()` to forward any argument with a `journal`.** Rejected: an argument without `root` would then skip the application question; every action this spec creates has `root`, so the existing rule loses nothing.
6. **Match legacy entries by URL and client only, taking the first connection.** Rejected: two saved connections for the same system and client with different users would deploy as the wrong user. The user is matched too, and a remaining tie is asked.

## Risks & Mitigations

| Risk                                                                                                                                               | Mitigation                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A legitimate continue is refused because a later run on the same target replaced it.                                                               | The refusal names the reason and offers **Continue Latest Deployment** when the later run is unresolved.                                                           |
| Legacy entries without `canon` compare by the stored root string; a folder opened under another spelling (8.3 name, symbolic link) is not matched. | The refusal says the run belongs to another application; the palette Retry, which lists by the same rule, shows what can be continued. New entries record `canon`. |
| Legacy entries without `profile` match by URL, client and user.                                                                                    | A tie is asked, never guessed; an edited connection (other URL or client) is refused.                                                                              |
| The palette Retry no longer asks the full wizard; users who relied on retrying an arbitrary target lose that path.                                 | Every continuable run is listed; a target with no unresolved run has nothing to continue (the old flow ended with the same refusal after four questions).          |
| `run()` and `modeOf()` grow.                                                                                                                       | The resolver lives in `src/retry.ts`; `pinRun()` is a separate function; Phase checks keep `run()` ≤ 115 lines.                                                    |
| Text shown to the user includes BSP and package names.                                                                                             | They are validated names (`bspName`, `PACKAGE_RE`) and pass `printable()`; no host, user or path is shown.                                                         |

## Open Decisions

None that block the plan. One owner preference, with the default built:

- **OD-1: superseded action.** Options: (a) refuse and offer **Continue Latest Deployment** (default, built); (b) continue the newest unresolved run of the same target silently; (c) refuse without an offer. Recommended: (a).

## Source Traceability

Sources: **Review** = the owner's review of 0.3.4 (`FioriOps.md`); **Exec plan** = the zero-rework execution plan; **Test scripts** = the additional review test scripts. Counts: 36 covered, 1 partly covered and fixed, 6 missing and added, 2 deliberate departures, 1 not applicable; 1 row belongs to spec 025.

| Source (doc + section)                        | Item                                                                                                                                                                                                                                                                                                        | Spec ref                                                                                                                                                              | Status               | Note                                                                                                                                                                                                |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review, 035-B Observed                        | Cancel Full on ZA, cancel Full on ZB, click ZA's old notification: the next dialog named ZB                                                                                                                                                                                                                 | Story 1; test "Continue Deployment of a cancelled run on one BSP never continues another"                                                                             | Covered              |                                                                                                                                                                                                     |
| Review, 035-B Fix                             | "Pass a journal ID from all three actions" (notification, tree, local view)                                                                                                                                                                                                                                 | FR-001; Phase 3 steps 6–8                                                                                                                                             | Covered              |                                                                                                                                                                                                     |
| Review, 035-B Fix                             | Resolve in stored history; validate root, profile, origin, client, BSP, package, source and unresolved status before any request selection                                                                                                                                                                  | FR-002, FR-003, FR-004; Edge Cases "Source"                                                                                                                           | Covered              | Origin = the connection's URL. The source is taken from the entry; a changed `source` in `fdm.config.json` previews first (existing ADR).                                                           |
| Review, 035-B Fix                             | Refuse stale or superseded actions                                                                                                                                                                                                                                                                          | FR-003; Story 1 scenarios 2–3                                                                                                                                         | Covered              |                                                                                                                                                                                                     |
| Review, 035-B Fix                             | Manual Retry offers a choice when ambiguous                                                                                                                                                                                                                                                                 | FR-005; Story 4                                                                                                                                                       | Covered              |                                                                                                                                                                                                     |
| Review, 035-B Fix                             | Test two targets, two runs on one target, a deleted connection, changed configuration and a released request                                                                                                                                                                                                | Test Plan: ZA/ZB, completed-later, replaced-later, connection removed/edited, `fdm.config.json` guard, released-request guard                                         | Covered              |                                                                                                                                                                                                     |
| Review, 035-B Fix                             | A stale action may never open another run's confirmation                                                                                                                                                                                                                                                    | FR-003; Story 1                                                                                                                                                       | Covered              |                                                                                                                                                                                                     |
| Review, release order 0.3.5                   | Exit evidence "Resume is tied to one run"                                                                                                                                                                                                                                                                   | Goals; FR-003                                                                                                                                                         | Covered              |                                                                                                                                                                                                     |
| Review, Engineering rules                     | Never silently switch target; every mutation needs explicit consent                                                                                                                                                                                                                                         | FR-004, FR-008                                                                                                                                                        | Covered              |                                                                                                                                                                                                     |
| Review, Engineering rules                     | `vscode` only in `extension.ts`; new decisions headless; `Shown`/`ensure()` for reviewed messages                                                                                                                                                                                                           | `src/retry.ts` (pure); FR-007                                                                                                                                         | Covered              |                                                                                                                                                                                                     |
| Review, Engineering rules                     | Factory record per job; update guides and the unreleased changelog                                                                                                                                                                                                                                          | Phase 2, Phase 5, Phase 6                                                                                                                                             | Covered              |                                                                                                                                                                                                     |
| Review, Verification and handoff              | Focused test, full gate, short handoff report                                                                                                                                                                                                                                                               | Phase 6                                                                                                                                                               | Missing → added      | Phase 6 now names the report and the factory record.                                                                                                                                                |
| Exec plan, 035-B trap 1                       | `stopped()`, `cancelRows()`, `localEdit()` pass `{ label: "", root }`; `modeOf()` finds the newest entry of the target `sel<root>` names now                                                                                                                                                                | FR-001; Phase 3 steps 4, 6–8                                                                                                                                          | Covered              | Verified at HEAD: `src/deployment.ts:modeOf`, `stopped`; `src/flow.ts:cancelRows`; `src/local.ts:localEdit`.                                                                                        |
| Exec plan, 035-B trap 2                       | Dispatch `run(command.slice(4), arg?.root ? arg : undefined)` drops an argument without `root`; actions carry `root` and `journal`; `Row.journal`                                                                                                                                                           | FR-001; Key Entities; Edge Cases "Journal without root"; Alternative 5; test "a journal without root is a palette Retry …"                                            | Covered              | Line 612 at the base commit (the plan says 610).                                                                                                                                                    |
| Exec plan, 035-B resolution                   | Resolve the entry before `remembered()`, `chooseSystem()`, `chooseRequest()`                                                                                                                                                                                                                                | FR-003; Phase 3 step 2                                                                                                                                                | Covered              |                                                                                                                                                                                                     |
| Exec plan, 035-B resolution                   | Entry exists and is not `Verified`; root canonicalized                                                                                                                                                                                                                                                      | `resolvePin`, `sameApp` (Phase 1 step 4); `test/retry.test.cjs`                                                                                                       | Covered              |                                                                                                                                                                                                     |
| Exec plan, 035-B resolution                   | Not superseded; refuse with zero target prompts or transport checks                                                                                                                                                                                                                                         | FR-003; tests "an old Continue Deployment of a run completed later …", live sub-test (c)                                                                              | Partly → fixed       | Live sub-test (c) added: a superseded live run sends no request at all.                                                                                                                             |
| Exec plan, 035-B resolution                   | Saved profile still exists, matched by id and URL + client; deleted or edited → refuse                                                                                                                                                                                                                      | `resolvePin`; live test (a), (b)                                                                                                                                      | Covered              | Legacy entries without `profile` also match the user; a tie is asked (Alternative 6).                                                                                                               |
| Exec plan, 035-B resolution                   | Pin profile, BSP, package, source and request from the entry                                                                                                                                                                                                                                                | FR-004; Phase 3 step 3                                                                                                                                                | Covered              |                                                                                                                                                                                                     |
| Exec plan, 035-B palette                      | Gather unresolved, non-superseded runs; more than one → QuickPick naming `bsp · system · client · mode · start`                                                                                                                                                                                             | FR-005, FR-006; `runItem`                                                                                                                                             | Covered              | "System" is shown as the connection's name, never the host (FR-007).                                                                                                                                |
| Exec plan, 035-B tests                        | Cancel Full ZA, cancel Full ZB, click ZA's button → resumes ZA or refuses, never ZB's confirmation                                                                                                                                                                                                          | Test "Continue Deployment of a cancelled run on one BSP never continues another"                                                                                      | Covered              |                                                                                                                                                                                                     |
| Exec plan, 035-B tests                        | Two runs on one target, run 2 verified → run 1's button refuses with zero writes and dialogs                                                                                                                                                                                                                | Test "an old Continue Deployment of a run completed later asks nothing and sends nothing"                                                                             | Covered              |                                                                                                                                                                                                     |
| Exec plan, 035-B tests                        | Deleted/edited connection                                                                                                                                                                                                                                                                                   | Live test (a), (b)                                                                                                                                                    | Covered              |                                                                                                                                                                                                     |
| Exec plan, 035-B tests                        | Changed `fdm.config.json` (failing-first)                                                                                                                                                                                                                                                                   | Guard "live: a pinned retry keeps its target when fdm.config.json names another BSP"                                                                                  | Deliberately departs | Cannot fail at base: `src/config.ts:reuses(true, …)` already keeps a retry's target. Kept as a guard (Test Plan).                                                                                   |
| Exec plan, 035-B tests                        | Released transport request on retry (failing-first)                                                                                                                                                                                                                                                         | Guard "live transport: a pinned retry whose request was released asks for a request"                                                                                  | Deliberately departs | Cannot fail at base: `src/deployment.ts:chooseRequest` already asks when the remembered request is not modifiable. Kept as a guard.                                                                 |
| Exec plan, 035-B tests                        | Manual palette Retry disambiguation across two targets                                                                                                                                                                                                                                                      | Test "Retry from the Command Palette asks which of two runs, and nothing else"                                                                                        | Covered              |                                                                                                                                                                                                     |
| Exec plan, §1.1 budget                        | `activate()` (139) and `planRows()` (130) are listed for 035-B                                                                                                                                                                                                                                              | Not touched (Target Scope); FR-009's row is built in `showPlan()` with `continueRow()`                                                                                | Covered              |                                                                                                                                                                                                     |
| Exec plan, §2 job header                      | Factory surfaces: `code`, `ui`                                                                                                                                                                                                                                                                              | Phase 6                                                                                                                                                               | Missing → added      | Phase 6 routes the UI review (notification text, rows, the run picker).                                                                                                                             |
| Exec plan, §1.2 rule 1                        | Process and module boundary: only `extension.ts` imports `vscode`; editor state through `Ui`; never load workspace packages in the extension host                                                                                                                                                           | `src/retry.ts` pure (type-only imports); `src/extension.ts` untouched; no workspace module loaded                                                                     | Covered              |                                                                                                                                                                                                     |
| Exec plan, §1.2 rule 2                        | Raw SHA-256 vs CRLF-normalized digests                                                                                                                                                                                                                                                                      | —                                                                                                                                                                     | N/A                  | No digest is compared or recorded by this spec.                                                                                                                                                     |
| Exec plan, §1.2 rule 3                        | Coupled docs (CHANGELOG under Unreleased, README, USER-GUIDE, TROUBLESHOOTING, SECURITY, ARCHITECTURE, PUBLISHING) and `close-transport-gate.patch`                                                                                                                                                         | Phase 5 (CHANGELOG, USER-GUIDE, TROUBLESHOOTING, ARCHITECTURE, CLAUDE.md, specs/README.md); `README.md`, `SECURITY.md`, `PUBLISHING.md` unaffected                    | Covered              | `README.md`, `package.json`, `src/cts.ts` and `test/sap.test.cjs` are not changed, so the patch is not affected; `git apply --check` runs in the gate (`test/package.test.cjs`).                    |
| Exec plan, §1.2 rule 4                        | Protected files (`factory/checks.sh`, `factory/config.json`, constitution) untouched; one job at a time; never push, publish or merge to `main`                                                                                                                                                             | Target Scope                                                                                                                                                          | Covered              |                                                                                                                                                                                                     |
| Exec plan, §1.2 rule 5                        | Typed user errors (`Shown`/`ensure()` only for reviewed text; `plain()`/`printable()`); no raw server text                                                                                                                                                                                                  | FR-007: refusals are fixed warnings; the package stop is `ensure()` with `printable()` names                                                                          | Covered              |                                                                                                                                                                                                     |
| Exec plan, §1.2 rule 6                        | Collision-proof tests: `crypto.randomUUID()` passwords, `fs.realpathSync.native`, `--sync=off` kept in `test/run.cjs`                                                                                                                                                                                       | Test Plan, "Fixture rules"                                                                                                                                            | Missing → added      | `test/run.cjs` is not touched.                                                                                                                                                                      |
| Exec plan, §1.2 rule 7                        | Failing-first test recorded red; golden traces inspected line by line, no blind `UPDATE_TRACES=1`                                                                                                                                                                                                           | Phase 2; Phase 4 (`sim-retry-nothing.json` regenerated for that one test, diff listed: `asked` empty, one message text)                                               | Covered              |                                                                                                                                                                                                     |
| Exec plan, §1.2 rule 8                        | Evidence honesty (mock, Simulation, owner-reported and public evidence kept apart)                                                                                                                                                                                                                          | Phase 5 CHANGELOG ("Tested in the test editor with Simulation and with SAP service mocks")                                                                            | Covered              |                                                                                                                                                                                                     |
| Exec plan, §1.1 and master prompt rule 1      | 150-line gate: extract first when touching a function of 120 lines or more                                                                                                                                                                                                                                  | `run` 98, `remembered` 64, `showPlan` 80, `modeOf` about 50 lines at the base commit (`node factory/lengths.cjs 60`); none reaches 120, none needs a prior extraction | Covered              |                                                                                                                                                                                                     |
| Exec plan, master prompt §1                   | Mandatory context read (AGENTS.md, constitution, ARCHITECTURE, SECURITY, specs 020–022, ADRs, factory README/config); `node factory/lengths.cjs 115` before editing `src/`                                                                                                                                  | Phase 3 (lengths check); Phase 6 handoff                                                                                                                              | Covered              | The spec's Assumptions and Decisions name the ADRs it touches; the implementer reads the rest at intake.                                                                                            |
| Exec plan, master prompt rule 8               | Fresh-context self-review of the diff against the 8 rules before finishing                                                                                                                                                                                                                                  | Phase 6 (handoff report; EGM review by the factory)                                                                                                                   | Covered              |                                                                                                                                                                                                     |
| Exec plan, master prompt §4                   | Return list: job, spec and base commit; outcome; files with `node factory/lengths.cjs 120`; criteria → failing-first test → gate; SAP mutations and local state; docs/patch/trace audit; risks and next job. No live SAP, no publisher change, no version bump in `package.json`, no push, publish or merge | Phase 6                                                                                                                                                               | Missing → added      | Phase 6 names the report; the Target Scope leaves `package.json` untouched.                                                                                                                         |
| Test scripts, Script 2 check 035-B.1          | Superseded toast on the same target refuses cleanly                                                                                                                                                                                                                                                         | Story 1 scenario 2; SC-002                                                                                                                                            | Covered              | Must print `PASS`. Already `PASS` at base (checks only that nothing is asked); the repository test asserts the text.                                                                                |
| Test scripts, Script 2 check 035-B.2          | ZA continuation toast never retries ZB                                                                                                                                                                                                                                                                      | Story 1 scenario 1; SC-002                                                                                                                                            | Covered              | Must print `PASS`. Base: `FAIL`, detail "Incremental deployment · ZB on simulation · $TMP".                                                                                                         |
| Test scripts, Script 2 check 035-B.3          | Tree retry row carries the pinned journal                                                                                                                                                                                                                                                                   | FR-009; test "a dismissed Continue Deployment keeps its pinned row first"; SC-002                                                                                     | Missing → added      | Must print `PASS`. Base: `FAIL` (`rowArgs: null`): the probe reads Changes to Deploy after the dismissed confirmation of B.2, where only plan rows were shown. FR-001 alone would not make it pass. |
| Test scripts, Script 2 checks 035-C.1–035-C.7 | Overwrite approval matrix                                                                                                                                                                                                                                                                                   | Spec 025                                                                                                                                                              | Not this spec        | `--assert` exit code is not this spec's criterion: 035-C.2, 035-C.6 and 035-C.7 cannot pass as written (spec 025, SC-002).                                                                          |
| Test scripts, Script 7                        | `review-zero-rework-gate.cjs --assert` before review on every job                                                                                                                                                                                                                                           | SC-003; Phase 6                                                                                                                                                       | Missing → added      |                                                                                                                                                                                                     |
| Test scripts, §1 gap matrix                   | `extension.ts` `arg?.root` stripping pinned ids from tree rows                                                                                                                                                                                                                                              | FR-001 (every action carries `root`); Edge Cases                                                                                                                      | Covered              |                                                                                                                                                                                                     |
| Test scripts, note under the title            | Probes stay outside the repository                                                                                                                                                                                                                                                                          | SC-002; Phase 6                                                                                                                                                       | Covered              |                                                                                                                                                                                                     |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `src/retry.ts`
- `test/retry.test.cjs` (the pure resolver)

Modified:

- `src/deployment.ts` (`Entry`, `run`, new `pinRun`, `remembered`, `modeOf`, `newJournal`, `showPlan`, `stopped`; the `Known`/`ModeIn`/`ShowIn` types)
- `src/flow.ts` (`Row`, `cancelRows`, new `continueRow`)
- `src/local.ts` (`localEdit`: the retry row)
- `test/commands.test.cjs`
- `test/live.test.cjs`
- `test/flow.test.cjs` (new `cancelRows` argument, `continueRow`)
- `test/host.cjs` (the palette `exec("retry", …)` answers)
- `test/traces/sim-retry-nothing.json` (regenerated, reviewed line by line)
- `CHANGELOG.md` (Unreleased)
- `USER-GUIDE.md` (the "Cancel" section, line "To finish, choose **Continue Deployment** …")
- `TROUBLESHOOTING.md` (the two rows "Upload interrupted" and "Cancelled: … files were uploaded")
- `ARCHITECTURE.md` (module table: `retry.ts`)
- `CLAUDE.md` (Layout: `retry.ts` in the list of engine files)
- `specs/README.md` (row 024)

Not touched: `src/extension.ts` (the dispatch line `await run(command.slice(4), arg?.root ? arg : undefined);`, line 612 at the base commit, already forwards an argument with `root` whole; see Edge Cases), `package.json`, `src/core.ts`, `README.md`, `SECURITY.md`, `PUBLISHING.md`, `specs/020-reliability-0.3.3/close-transport-gate.patch`.

### Phase 1 – Data fields and the resolver (build stays green, no behaviour change)

1. `src/flow.ts`, type `Row`: add after `review?: string;`
   ```ts
   /** Continue Deployment: the history entry (Entry.id) it continues. */
   journal?: string;
   ```
2. `src/deployment.ts`, type `Entry`: add
   ```ts
   /** Connection id of the run, "" in Simulation. Absent before 0.3.5. */
   profile?: string;
   /** Real path of the root. Absent before 0.3.5. */
   canon?: string;
   ```
3. `src/deployment.ts:newJournal`: add `canon` and `live` to `JournalIn` (`Pick<Planned, …>` list) and set `profile: x.live?.p.id ?? ""` and `canon: x.canon` in the new entry.
4. Create `src/retry.ts` (header comment: "Which deployment a Continue Deployment action continues. Pure: History and connections in, a decision out."). Exports, exactly:
   ```ts
   import { key } from "./core";
   import type { Entry } from "./deployment";
   import type { Profile } from "./session";
   export const sameApp = (e: Entry, root: string, canon: string) =>
     e.canon !== undefined ? e.canon === canon : e.root === root;
   /** The newest entry of e's application and target is e, and it is not Verified. */
   export function continuable(entries: readonly Entry[], e: Entry): boolean;
   /** Per target of the application, its newest entry when that is not Verified; newest first. */
   export function openRuns(
     entries: readonly Entry[],
     root: string,
     canon: string,
   ): Entry[];
   export type Pin =
     | { entry: Entry; profiles: Profile[] } // profiles: [] in Simulation; 1 or more candidates otherwise
     | { refused: string; later?: Entry }; // later: the newest unresolved entry of the same target
   export function resolvePin(
     entries: readonly Entry[],
     id: string,
     root: string,
     canon: string,
     profiles: readonly Profile[],
   ): Pin;
   /** "ZA on simulation", "ZA on client 100": no host, no user. */
   export const runName = (e: Entry) =>
     e.target.bsp +
     (e.target.system === "SIM"
       ? " on simulation"
       : " on client " + e.target.client);
   export function runItem(
     e: Entry,
     profiles: readonly Profile[],
   ): { label: string; description: string; detail: string; id: string };
   ```
   `continuable`: `e.result !== "Verified" && entries.find((h) => sameApp(h, e.root, e.canon ?? e.root) && key(h.target) === key(e.target))?.id === e.id`. Note `sameApp(h, root, canon)` is called with the candidate entry's own root and `canon ?? root`.
   `openRuns`: iterate `entries` in order; keep a `Set` of seen `key(h.target)` among entries with `sameApp(h, root, canon)`; the first entry of each key is pushed when `h.result !== "Verified"`.
   `resolvePin`, in this order:
   - `e = entries.find((h) => h.id === id)`; missing → `{ refused: "This deployment is no longer in History. Nothing was sent." }`.
   - `!sameApp(e, root, canon)` → `{ refused: "This deployment belongs to another application. Nothing was sent." }`.
   - `newest = entries.find((h) => sameApp(h, root, canon) && key(h.target) === key(e.target))`. If `newest.id !== e.id`: `newest.result === "Verified"` → `{ refused: "A later deployment of " + runName(e) + " was completed. Nothing was sent." }`; otherwise `{ refused: "A later deployment of " + runName(e) + " is the one to continue. Nothing was sent.", later: newest }`.
   - `e.result === "Verified"` → `{ refused: "This deployment was already completed. Nothing was sent." }`.
   - Simulation (`e.target.system === "SIM"`) → `{ entry: e, profiles: [] }`.
   - Candidates: when `e.profile` is set, `profiles.filter((p) => p.id === e.profile && p.url === e.target.system && p.client === e.target.client)`; otherwise `profiles.filter((p) => p.url === e.target.system && p.client === e.target.client && p.user === e.target.user)`. None → `{ refused: "The connection used by this deployment was removed or now points to another system or client. Nothing was sent." }`. Else `{ entry: e, profiles: candidates }`.
     `runItem`: `label: e.target.bsp`, `description: (SIM ? "simulation" : (profiles.find((p) => p.url === e.target.system && p.client === e.target.client)?.name ?? "removed connection") + " " + e.target.client) + " · " + e.mode`, `detail: e.result + " · started " + new Date(e.start).toLocaleString()`, `id: e.id`.
5. `npm run lint && npm test`: green, no behaviour change yet.

### Phase 2 – Failing-first tests (recorded red)

Add the cases of the Test Plan; run `npm test`, record the failures and their messages in `factory/jobs/<job>/` per the factory rules. They must fail for the stated reason.

### Phase 3 – Pinning in the deploy flow

1. `src/deployment.ts`: new function after `forgetPreview`:
   ```ts
   /** The run a retry continues: the pinned one, or the one the user picks. Undefined: refused, told. */
   async function pinRun(
     c: Ctx,
     arg: Row | undefined,
     root: string,
     canon: string,
   ) {
     const { ui } = c;
     const entries = history(c),
       profiles = c.profiles();
     let id = arg?.journal;
     if (!id) {
       const open = openRuns(entries, root, canon);
       if (!open.length) {
         ui.notify(
           "warn",
           "No interrupted or cancelled deployment for " + appName(root) + ".",
         );
         return undefined;
       }
       id =
         open.length === 1
           ? open[0].id
           : required(
               await ui.quickPick(
                 open.map((e) => runItem(e, profiles)),
                 {
                   title: "Continue which deployment of " + appName(root) + "?",
                   ignoreFocusOut: true,
                 },
               ),
             ).id;
     }
     const pin = resolvePin(entries, id, root, canon, profiles);
     if ("refused" in pin) {
       ui.notify(
         "warn",
         pin.refused,
         ...(pin.later
           ? [
               {
                 label: "Continue Latest Deployment",
                 command: "fdm.retry",
                 arg: { label: "", root, journal: pin.later.id },
               },
             ]
           : []),
       );
       return undefined;
     }
     const profile =
       pin.profiles.length > 1
         ? required(
             await ui.quickPick(
               pin.profiles.map((p) => ({
                 label: p.name + " " + p.client,
                 description: p.user,
                 id: p.id,
               })),
               {
                 title:
                   "Which connection should continue " +
                   pin.entry.target.bsp +
                   "?",
                 ignoreFocusOut: true,
               },
             ),
           ).id
         : (pin.profiles[0]?.id ?? "");
     return { entry: pin.entry, profile };
   }
   ```
   Imports: `openRuns`, `resolvePin`, `runItem`, `runName` from `./retry`.
2. `src/deployment.ts:run`: insert directly before `const r = await remembered(c, op, arg, root);`:
   ```ts
   const pin = op === "retry" ? await pinRun(c, arg, root, canon) : undefined;
   if (op === "retry" && !pin) return;
   ```
   and change the call to `remembered(c, op, arg, root, pin)`.
   After `const app = await chooseApp(…)` insert:
   ```ts
   if (pin)
     ensure(
       app.bsp === pin.entry.target.bsp && app.pkg === pin.entry.target.pkg,
       printable(app.bsp) +
         " is now in package " +
         printable(app.pkg) +
         ", not in " +
         printable(pin.entry.target.pkg) +
         " as when the deployment started. Nothing was uploaded.",
     );
   ```
   (`app.bsp` always equals the pinned BSP because `chooseLiveBsp` receives it as `known`; the check guards the package.) Import `printable` from `./names`.
3. `src/deployment.ts:remembered`: add parameter `pin?: { entry: Entry; profile: string }`. Replace
   `const saved = arg?.root ? state.get<Selection>("sel" + root) : undefined;` with
   ```ts
   const sel = state.get<Selection>("sel" + root);
   const saved: Selection | undefined = pin
     ? {
         profile: pin.profile,
         pkg: pin.entry.target.pkg,
         bsp: pin.entry.target.bsp,
         description:
           sel?.bsp === pin.entry.target.bsp && sel.profile === pin.profile
             ? sel.description
             : "",
         request: pin.entry.target.request || undefined,
         source: pin.entry.source ?? "webapp",
         seen:
           sel?.bsp === pin.entry.target.bsp && sel.profile === pin.profile
             ? sel.seen
             : undefined,
       }
     : arg?.root
       ? sel
       : undefined;
   ```
   Return `pin` in the result object (so `Known` and `Before` carry it).
4. `src/deployment.ts`: add `"pin"` to `ModeIn`'s `Pick` list. In `modeOf`, replace the `history(x.c).find(…)` lookup with `last = x.pin?.entry;` and keep the existing `if (!last || last.result === "Verified")` warning branch unchanged as a guard. Add after it: `if (key(last.target) !== key(target)) { ui.notify("warn", STALE_PLAN); return undefined; }` (unreachable by construction; protects a future caller).
5. `src/deployment.ts:chooseWriter`: unchanged. `reuse.request` is the pinned request; `chooseRequest` returns it silently only while it is listed as modifiable, otherwise asks.
6. `src/deployment.ts:stopped`: the notification action's `arg` becomes `{ label: "", root, journal: j.id }`; the call becomes `cancelRows(root, where, j.completed, left, Boolean(live), j.id)`.
7. `src/flow.ts:cancelRows`: add the last parameter `journal: string`; the first row becomes `continueRow(root, journal, <its current description>)`, so its `args` are `[{ label: "", root, journal }]` (the function `continueRow` is step 9).
8. `src/local.ts:localEdit`: the retry row's `args` become `[{ label: "", root, journal: last.id }]`.
9. `src/flow.ts`: new export, used by `cancelRows()` for its first row and by `showPlan()`:
   ```ts
   /** The Continue Deployment row of one run. */
   export const continueRow = (
     root: string,
     journal: string,
     description: string,
   ): Row => ({
     label: "Continue Deployment",
     description,
     icon: "debug-continue",
     command: "fdm.retry",
     args: [{ label: "", root, journal }],
   });
   ```
   `src/deployment.ts:showPlan` (FR-009): add `"pin"` to `ShowIn`; replace `ui.changes(rows);` with
   ```ts
   ui.changes(
     x.pin
       ? [
           continueRow(
             root,
             x.pin.entry.id,
             "last deployment " +
               x.pin.entry.result.toLowerCase() +
               " · " +
               runName(x.pin.entry),
           ),
           ...rows,
         ]
       : rows,
   );
   ```
   `x.c.planned.rows` stays the plan's rows without this prefix: `localEdit()`'s build-files branch drops `planned.rows[0]` as the plan's head row. `planRows()` (130 lines) is not touched.
10. `node factory/lengths.cjs 115`: `run`, `modeOf`, `remembered`, `pinRun`, `showPlan` must not be listed. Budget: `run()` is 98 lines at the base commit and about 109 after this spec (pin: 2 lines, package check: 9 lines); spec 025 then shortens it by about 10 (`blockedText()`), spec 026 adds 1.

### Phase 4 – Existing tests and traces whose expectation changes

- `test/commands.test.cjs`, "Continue Deployment with nothing to continue says so and sends nothing": remove `ed.answers.push("Simulation", 0, "$TMP", BSP);`, call `ed.run("fdm.retry", { label: "", root })`, assert `ed.asked.length === 0` and the message `"No interrupted or cancelled deployment for freestyle."`. Regenerate `test/traces/sim-retry-nothing.json` with `UPDATE_TRACES=1` for this test only and check the diff: `asked` becomes `[]`, the one message changes text, `log`, `tree` and `sap` are unchanged.
- `test/commands.test.cjs`, "Cancel after the first file: …" and "an edit after Cancel keeps Continue Deployment first": the `rows[0].args` assertions become `[{ label: "", root, journal: st.get("history")[0].id }]` (the edit case: `ed.ctx.workspaceState.get("history")[0].id`). `sim-cancel.json` is unchanged (`trace()` records no `args`).
- `test/flow.test.cjs`: every `cancelRows(` call gets a sixth argument `"j1"`; add an assertion that `rows[0].args[0].journal === "j1"`.
- FR-009 audit (grep of `test/*.cjs` for `fdm.retry`, `ed.rows()`, `labels(ed)`, `deployRow(ed)` and `golden(` at the base commit): no existing test asserts the rows while a retry's plan is on screen. The live test "a cancelled Full that overwrites conflicts can be continued; a newer change on SAP blocks" ends either verified (rows replaced by the deployment's) or blocked (only `sap.log` and the message are asserted); `sim-retry-nothing.json` has no plan. No other expectation changes.
- `test/host.cjs`: `await exec("retry", 0, 0, 0, 0, 0);` becomes `await exec("retry", 0);` (only the application is asked; History's newest entry is Verified, so the warning ends the run). It runs in CI only (`npm run host`).

### Phase 5 – Documents

- `CHANGELOG.md`, under `## Unreleased`: "**Continue Deployment continues its own run.** The button of a cancel notification and the Continue Deployment rows name the run they continue. A run that a later deployment completed or replaced, a run of another application and a run whose connection was removed or changed are refused before anything is asked or sent. Retry Interrupted Deployment from the Command Palette asks which run when an application has more than one, and asks nothing when it has none. When you close the confirmation of a continued run, Changes to Deploy keeps its Continue Deployment row above the plan. Tested in the test editor with Simulation and with SAP service mocks."
- `USER-GUIDE.md`, the paragraph starting "To finish, choose **Continue Deployment**": add "Each Continue Deployment button continues the run it belongs to. If a later deployment of the same application and target finished or replaced that run, the button says so and sends nothing. Retry Interrupted Deployment asks which run to continue when there is more than one."
- `TROUBLESHOOTING.md`: add a row "A later deployment of … was completed / is the one to continue" → "The button belongs to an older run. Use the newest Continue Deployment, or **Continue Latest Deployment** in the message." and a row "The connection used by this deployment was removed …" → "Add the connection again with the same address and client, then continue."
- `ARCHITECTURE.md`, module table: add `retry.ts` — "Which deployment a Continue Deployment action continues: the pinned history entry or the user's pick; refuses stale ones. Pure."
- `CLAUDE.md`, Layout: add "`retry.ts` (which run a Continue Deployment continues)" to the engine file list.
- `specs/README.md`: add row `| 024 | [Continue Deployment continues exactly one run](024-retry-pinned-to-journal/spec.md) | Review of 0.3.4, R2 (035-B) | v0.3.5 | B | 023 |`.

### Phase 6 – Gate

`npx prettier --write` on changed files; `bash factory/checks.sh`; then, from the repository root with the probes kept outside it, `node <probes>/review-zero-rework-gate.cjs --assert` (0 failures) and `node <probes>/review-retry-pinning.cjs` (SC-002: the three `035-B` lines `PASS`). Record the red run of Phase 2, the gate, the probe's `PASS`/`FAIL` lines and the handoff report of the review ("Verification and handoff for every job": job and commit, outcome, files, criteria → tests → results, SAP mutations, skipped checks, risks, next job) in `factory/jobs/<job>/`.

### Test Plan

Failing-first cases (each fails at the base commit `e1d65b9` for the stated reason):

| File                     | Test name                                                                                             | Asserts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Fails at base because                                                                                                                                                                                                                                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/commands.test.cjs` | "Continue Deployment of a cancelled run on one BSP never continues another"                           | Catalog ZA and ZB in `$TMP`. Full on ZA cancelled after the first file (`ed.cancel.after = 2`), Full on ZB cancelled likewise. Click ZA's notification (`ed.click(m, "Continue Deployment")` on the message whose text names ZA), answer the confirmation with `undefined`. The last modal's detail matches `/ZA on simulation/` and not `/ZB/`; `ed.asked` gained only that modal.                                                                                                                                                                                                                                                                                                                                                                                                                | The detail names ZB: `modeOf()` follows `sel<root>`.                                                                                                                                                                                                                                                  |
| `test/commands.test.cjs` | "an old Continue Deployment of a run completed later asks nothing and sends nothing"                  | Full on ZREVIEW cancelled; `fdm.retry` with the cancel row's args → Verified. Click run 1's notification. No new `ed.asked`; warning text exactly "A later deployment of ZREVIEW on simulation was completed. Nothing was sent."; `remoteKey` state and History length unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The message is "No interrupted or cancelled deployment for this target."                                                                                                                                                                                                                              |
| `test/commands.test.cjs` | "an old Continue Deployment of a run replaced by a later cancel offers the latest"                    | Run 1 cancelled, retry (pinned to run 1) cancelled again → run 2. Click run 1's button: nothing asked, warning "A later deployment of ZREVIEW on simulation is the one to continue. Nothing was sent." with button **Continue Latest Deployment**; clicking it opens the confirmation of run 2 (answer `undefined`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | At base, run 1's button continues run 2 directly.                                                                                                                                                                                                                                                     |
| `test/commands.test.cjs` | "Retry from the Command Palette asks which of two runs, and nothing else"                             | Cancelled Full on ZA, then on ZB. `ed.run("fdm.retry")` with answers `0` (application), `"ZA"` (by label), `undefined` (confirmation). `ed.asked` titles exactly `["Choose the application", "Continue which deployment of freestyle?", <confirmation title>]`; the picker lists `["ZB", "ZA"]`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | At base the system, source, package and BSP are asked.                                                                                                                                                                                                                                                |
| `test/commands.test.cjs` | "a Continue Deployment row of another application is refused"                                         | Two roots in the workspace (copy `test/freestyle` twice); cancel a run in root A; call `fdm.retry` with `{ label: "", root: B, journal: <A's entry id> }`: warning "This deployment belongs to another application. Nothing was sent.", nothing asked.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | At base B's wizard runs.                                                                                                                                                                                                                                                                              |
| `test/commands.test.cjs` | (updated) "Cancel after the first file: …" and "an edit after Cancel keeps Continue Deployment first" | `rows[0].args` include `journal`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `args` are `[{ label: "", root }]`.                                                                                                                                                                                                                                                                   |
| `test/live.test.cjs`     | "live: a pinned retry whose connection was removed or edited is refused before sign-in"               | Three sub-tests: after a cancelled Full to ZAPP, (a) `globalState.update("connections", [])`, (b) the profile's `client` set to `"200"`, (c) a later verified Full to ZAPP, then the first run's button (superseded: the warning of Story 1, scenario 2, with `ZAPP on client 100`). Click the button: warning text exact, `seen` (requests to the mock) empty (no sign-in, no `transportchecks`, no write), no `password` input asked.                                                                                                                                                                                                                                                                                                                                                            | (a) At base the system picker is asked (the remembered connection is gone). (b), (c) At base the remembered target is reused, so the mock is signed in to and the package read before `modeOf()` warns ((c): the old "No interrupted or cancelled deployment for this target."); `seen` is not empty. |
| `test/live.test.cjs`     | "live: a pinned retry stops when SAP reports another package for the BSP"                             | Cancelled Full to ZAPP in `$TMP`; set `sap.pkg = "ZOTHER"`; click: the error text is the FR-004 message; no `PUT` and no `POST /sap/bc/adt/cts/transports` in `seen`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | At base the retry continues in ZOTHER.                                                                                                                                                                                                                                                                |
| `test/commands.test.cjs` | "a dismissed Continue Deployment keeps its pinned row first"                                          | Full on ZREVIEW cancelled after the first file; click its notification; answer the confirmation with `undefined`. `ed.rows()[0]` is "Continue Deployment" with `command` `fdm.retry` and `args[0]` `{ label: "", root, journal: history[0].id }`; `ed.rows()[1]` is the plan's head row. FR-009, probe `035-B.3`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `rows[0]` is the plan's head row "Incremental"; no row runs `fdm.retry`.                                                                                                                                                                                                                              |
| `test/commands.test.cjs` | "a journal without root is a palette Retry; other commands ignore journal"                            | Cancelled Full on ZREVIEW. (a) `ed.run("fdm.retry", { label: "", journal: <id> })`: the asked titles are `["Choose the application", <confirmation title>]` (answers `0`, `undefined`): the argument without `root` is dropped by `activate()` and the one open run is pinned. (b) `ed.run("fdm.preview", { label: "", root, journal: <id> })` previews the remembered target exactly as without `journal` (same asked list, a Preview, no retry warning).                                                                                                                                                                                                                                                                                                                                         | (a) At base the system, source, package and BSP are asked. (b) passes at base (guard).                                                                                                                                                                                                                |
| `test/retry.test.cjs`    | "resolvePin: every refusal, in order"                                                                 | Fixture History of `Entry` objects (two roots, two targets, `canon` set and unset). One assertion each: unknown id → "no longer in History"; other root (by `canon`, and by `root` for an entry without `canon`) → "belongs to another application"; later `Verified` entry of the same target → "was completed"; later unresolved entry → "is the one to continue" with `later` = that entry; the entry itself `Verified` → "already completed"; Simulation → `profiles: []`; `profile` set and a connection with that id, URL and client → that one; same id with another URL or client → "removed or now points to another system or client"; no `profile` (legacy) → candidates by URL, client and user, two equal ones → both returned (the picker of the edge case "Duplicate connections"). | `src/retry.ts` does not exist (`Cannot find module '../out/retry'`).                                                                                                                                                                                                                                  |
| `test/retry.test.cjs`    | "openRuns and continuable: newest per target, In progress counts, Verified does not"                  | Per target only the newest entry; an `In progress` entry (editor crash) is open and `continuable`; a `Verified` newest entry hides the older cancelled one; newest first; entries of another root excluded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Same.                                                                                                                                                                                                                                                                                                 |
| `test/retry.test.cjs`    | "runItem and runName show no host and no user"                                                        | `runName` "ZA on simulation" / "ZA on client 100"; `runItem` label the BSP, description the connection name (or "removed connection"), client and mode, detail result and start; no field contains the profile's URL host or user.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Same.                                                                                                                                                                                                                                                                                                 |

Fixture rules (owner's execution plan, rule 6): passwords of new fixtures are `crypto.randomUUID()`, never short strings (the shared `setup()` helpers keep theirs); a canonical root computed in a test uses `fs.realpathSync.native`. The two-root test copies `test/freestyle` into one `fs.mkdtempSync` folder per root.

Guards (pass at base and must keep passing). The changed `fdm.config.json` and the released request are on the owner's list of required failing-first tests (execution plan, 035-B), but they cannot fail at the base commit: `src/config.ts:reuses(true, …)` already keeps a retry's remembered target when the file changed, and `src/deployment.ts:chooseRequest` already asks when the remembered request is no longer modifiable. They are kept as guards and recorded green at base in `factory/jobs/<job>/`; if one fails at base, it becomes failing-first and the reason is recorded.

| File                 | Test name                                                                      | Asserts                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/live.test.cjs` | "live: a pinned retry keeps its target when fdm.config.json names another BSP" | After a cancel, write `fdm.config.json` with `{"bsp":"ZOTHER"}`; click: the confirmation detail names ZAPP and the summary names the file's deviation.                                                                                                                                                                                                                                                                                        |
| `test/live.test.cjs` | "live transport: a pinned retry whose request was released asks for a request" | `setup(t, "ZDEMO")`, Full cancelled after a request was entered; `sap.requests = []` and `sap.lockedIn` left `""` (the mock models a released request as neither modifiable nor holding a lock; `chooseRequest` returns a locking request before it looks at the remembered one); click: the question "Transport request for ZAPP in ZDEMO" is asked (answer `undefined`; an unscripted question throws in `test/vscode-fake.cjs`), no `PUT`. |
| `test/flow.test.cjs` | `cancelRows` case                                                              | The journal id is in the first row's `args`.                                                                                                                                                                                                                                                                                                                                                                                                  |
