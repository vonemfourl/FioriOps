# Feature Specification: The first edit in a newly opened imported folder is compared with the import

**Feature Branch**: `032-import-handoff-first-edit`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4 (finding R11, job 036-C, reproduced in a fresh fake workspace): "Seed the global handoff as importflow.ts does, without copying workspace state. Edit before Preview. The view offers a generic preview instead of the baseline diff described in the changelog." `src/importflow.ts:importApp` writes the baseline and the pointer `"bsp" + profile.id + folder` into the importing window's workspace state and a handoff `"handoff" + hash(canonical folder)` into global state. A new window starts with empty workspace state; `src/local.ts:savedKey` finds no pointer, and the handoff is read only by the deployment path (`src/deployment.ts:targetKeys`, `chooseLiveBsp`). The test "after Use SAP Version as Baseline, an edit is compared with that baseline" in `test/commands.test.cjs` copies workspace state into its second editor, so it never saw the gap.

## Problem Statement

0.3.4 promises that an imported application "keeps the state of the import as its baseline, also when you open it in a new window" (USER-GUIDE "Full or incremental"; CHANGELOG 0.3.4). The import's own notification offers **Open in New Window**, the most common next step. In that window the first edit shows "Local files changed · no deployment from this workspace yet · preview to compare with SAP" until a preview runs. The developer cannot see which files they changed since the import without signing in to SAP, and the Applications view counts nothing against a baseline.

## Goals & Non-Goals

**Goals**

- On the first local comparison in a window (`localEdit()`), when the workspace has no baseline pointer, no preview, and no History entry for the folder, adopt the import handoff of the folder's real path into workspace state: the baseline at `key(target, root)` and the pointer `"bsp" + profile.id + root`, exactly as the importing window holds them.
- Adopt only an unambiguous, unexpired, well-formed handoff: its address and client match exactly one saved connection, or match the connection the workspace last chose for this folder; it is at most 30 days old; and nothing in the workspace names another BSP or connection for this folder.
- Never replace a baseline already stored at that key; never act while a History entry (an unresolved retry included) exists for the folder.
- Zero requests to SAP, no sign-in, no secret read.

**Non-Goals**

- The Applications view wording ("1 file to deploy", "1 local file changed · not checked with SAP"): spec 026 (job 035-D, status model) owns it. This spec only makes the row name the BSP whose baseline the local comparison uses (FR-009). Re-verify after spec 026.
- A new, separate "active baseline reference" record (see Open Decisions); the existing pointer is written on import, deployment and, with FR-010, baseline adoption.
- Changing how the deployment path consumes the handoff (`targetKeys()` keeps adopting and removing it) or its 30-day cleanup at activation (`dropOldHandoffs()`).
- Simulation: imports are live only; there is no simulated handoff.

## User Scenarios & Testing

### User Story 1 - Open in New Window, edit, see the change against the import (Priority: P1)

**Why this priority**: The documented 0.3.4 behaviour does not hold for the most common path after an import.

**Independent Test**: Two editor instances sharing only global state; a loopback SAP counts requests.

**Acceptance Scenarios**:

1. **Given** a folder imported from ZAPP in window 1, **When** window 2 opens it with empty workspace state and `webapp/Component.js` is edited, **Then** Changes to Deploy shows "1 file changed since the baseline", "Local changes (1)", "Component.js · changed", and no request reaches SAP.
2. **Given** the same, **Then** the Applications row of the folder names ZAPP and its connection (FR-009), and no `sel…` key is written.
3. **Given** the same, **Then** window 2's workspace state holds the import's baseline at `key({ system, client, bsp: "ZAPP" }, root)` and `"bsp" + profile.id + root` = `"ZAPP"`, and the global handoff is still there for the first deployment to consume.

### User Story 2 - Nothing is guessed (Priority: P1)

**Acceptance Scenarios**:

1. **Given** two saved connections with the same address and client and no remembered choice for the folder, **When** a file is edited, **Then** nothing is adopted, no `sel…` or `bsp…` key is written, and the generic "Local files changed" row is shown.
2. **Given** the same two connections and a remembered choice of one of them for ZAPP, **Then** the handoff is adopted for that connection.
3. **Given** a handoff older than 30 days, dated in the future, or malformed (index values that are not SHA-256 digests, an invalid BSP name), **Then** nothing is adopted.
4. **Given** a remembered choice of another BSP (ZOTHER) or another connection for this folder, **Then** nothing is adopted.
5. **Given** two BSPs for one folder: a pointer `"bsp" + profile.id + root` that names ZOTHER (with or without a stored ZOTHER baseline) and a handoff for ZAPP, **Then** the ZAPP handoff is not adopted; with a stored ZOTHER baseline the edit is compared with it.

### User Story 3 - Existing state wins (Priority: P1)

**Acceptance Scenarios**:

1. **Given** a cancelled deployment of this folder in History, **When** a file is edited, **Then** "Continue Deployment" stays first, and no baseline or pointer is written.
2. **Given** a baseline already stored at the key for ZAPP and this folder (for example from a connection that was removed and added again), **Then** that baseline is kept unchanged, the pointer is written, and the edit is compared with that baseline.

### Edge Cases

- **Two windows open the same imported folder**: each adopts into its own workspace state; the handoff stays until a deployment in one of them removes it.
- **Connection deleted after the import**: no matching connection, nothing adopted (the deployment path then tells the user, as today).
- **Folder path spelled differently** (symbolic link, Windows 8.3 short name): the handoff key uses the real path (`c.canonical(root)`); baseline and pointer use `root` as the workspace lists it, like `importApp()` and `savedKey()`.
- **A handoff that expires during a long session** is not adopted (checked on each comparison); `dropOldHandoffs()` removes it at the next activation.
- **Preview on screen**: the local view uses the preview's baseline; adoption does not run.

## Requirements

### Functional Requirements

- **FR-001**: `localEdit()` MUST call the adoption only when there is no preview on screen, no History entry for `root`, and `savedKey()` found nothing.
- **FR-002**: The adoption MUST read only workspace state, global state, the saved connections and the folder's real path. It MUST NOT create a session, read a secret or send a request.
- **FR-003**: A handoff MUST be adopted only when: `system`, `client`, `bsp` are strings; `bsp` passes `bspName()`; `index` is a plain object whose keys are non-empty and whose values match `/^[0-9a-f]{64}$/`; `ts` is a finite number with `0 <= now - ts <= HANDOFF_DAYS * 864e5`.
- **FR-004**: The connection MUST be the only saved connection with `url === system` and `client === client`; with several, the one whose id `sel<root>.profile` names; otherwise nothing is adopted.
- **FR-005**: Nothing MUST be adopted when `sel<root>` exists and names another connection or another BSP, or `"bsp" + profile.id + root` exists with another BSP.
- **FR-006**: The baseline `{ index: handoff.index, build: "" }` MUST be written at `key({ system, client, user: "", pkg: "", bsp, request: "" }, root)` only when that key holds nothing; the pointer `"bsp" + profile.id + root` MUST be written in both cases; the log says "Baseline from the import of <BSP> used." when the baseline is written.
- **FR-007**: The global handoff MUST NOT be removed by the adoption.
- **FR-008**: `HANDOFF_DAYS` MUST be defined once, in the engine (`src/deployment.ts`), and used by both the adoption and `dropOldHandoffs()`.
- **FR-009**: When `sel<root>` is absent, the target of the baseline the local comparison uses (the one `savedKey()` finds, also right after an adoption; `baselineTarget()`) MUST be used, read-only, as the folder's target for its status: the local count is recorded for it and the Applications row names it as `bsp + " on " + p.name + " " + p.client` (with spec 026: "1 local file changed · not checked with SAP · ZAPP on <name> <client>"). Nothing MUST be written for it: no `sel…` key (a selection is committed only by a plan, spec 026). When no single baseline is found (ambiguous connections, no handoff), the status stays as without this spec.
- **FR-011**: The Changes to Deploy group of files changed since the baseline MUST be labelled "Local changes (N)" instead of "Changed locally (N)" (`src/flow.ts:localRows`), so that both owner documents hold: the head row stays "1 file changed since the baseline" (execution plan) and a label matches `/Local Changes/i` (review probe 036-C.1).
- **FR-010**: Use SAP Version as Baseline (`src/deployment.ts:adopt`) MUST write the pointer `"bsp" + live.p.id + root` for a live target, as `deployed()` and `importApp()` already do, so that import, baseline adoption and a successful deployment all leave the same reference. Simulation writes none (as `deployed()`).

### Key Entities

- **Handoff** (global state `"handoff" + hash(real path)`): `{ system, client, bsp, index, ts }`, unchanged.
- **Baseline pointer** (workspace state `"bsp" + profile.id + root`): the BSP last used or imported for this folder on that connection; read by `savedKey()` and `chooseLiveBsp()`.

## Success Criteria

- **SC-001**: The red tests of the Test Plan fail at `HEAD` and pass after the change; every new test except test 10 (Use SAP Version as Baseline reads SAP by design; it asserts reads only) asserts zero requests to the loopback SAP.
- **SC-002**: No golden trace changes expected; any change (only possible in an Applications row that FR-009 makes name a target) is inspected line by line and justified in the job record, never overwritten with `UPDATE_TRACES=1` alone.
- **SC-003**: `bash factory/checks.sh` passes.

## Assumptions

- The review probe `review-status-handoff.cjs` (036-C.1) expects an Applications description matching `/ZAPP/` and `/1 local/` and a Changes to Deploy label matching `/Local Changes/i`. With spec 026's wording, FR-009 (target) and FR-011 (group label "Local changes (1)") all three hold, while the head row keeps the execution plan's "1 file changed since the baseline".
- Spec 024 adds a journal id to the "Continue Deployment" row of `localEdit()`; this spec only adds a line before `base` is computed. Re-verify after spec 024 and spec 026 (which may replace `savedKey()` with its status model).
- `localEdit()` is 99 lines and gains 1 line; the adoption is a new function in `src/local.ts`. `activate()` (139 lines) gains none. `adopt()` gains 1 line.
- Spec 026 lands first (roadmap order 035-D before 036-C). Its `appStatus()` and `localEdit()` take the target from `committed(sel, profiles)` only, and no target gives status "none", so no local count is recorded. FR-009 therefore changes that target resolution (Phase 3 step 4), not only the displayed text. If spec 026 has not landed when this job runs, the fallback goes into `src/extension.ts:showRows()` `where` instead and the Applications text keeps its pre-026 form; re-verify.

## Proposed Architecture

```mermaid
flowchart TD
  E[local edit] --> L{"preview or History entry?"}
  L -- yes --> X[existing path]
  L -- no --> S{"savedKey()"}
  S -- found --> B[compare with baseline]
  S -- none --> H["importedBase(): handoff of the real path"]
  H -- valid, one connection, no other target --> W["write baseline if absent, and the pointer"] --> B
  H -- otherwise --> G[generic: preview to compare]
```

1. `src/deployment.ts`: `export const HANDOFF_DAYS = 30;` and `export function validHandoff(h: unknown, now: number): h is Handoff` next to the `Handoff` type.
2. `src/local.ts`: `importedBase(c, root)` implements FR-002–FR-007 and returns `{ k, bsp }` or `undefined`; `localEdit()` uses it when `savedKey()` returns nothing.
3. `src/extension.ts`: removes its own `HANDOFF_DAYS` and imports it from `./deployment`.
4. The status target (spec 026's `appStatus()` and `localEdit()`) falls back to `baselineTarget(c, root)` (new export of `src/local.ts`) when `sel` is absent (FR-009); `src/flow.ts:localRows` renames the group (FR-011).
5. `src/deployment.ts:adopt`: writes the pointer for a live target (FR-010).

## Alternatives Considered

1. **Adopt at activation for every workspace folder.** Rejected: `activate()` is 139 lines and its refresh runs before connections may be loaded; the first comparison is where a baseline is needed, and adoption there is idempotent.
2. **Copy the importing window's workspace state.** Impossible: VS Code gives each workspace its own state.
3. **Store the whole baseline in global state for every folder.** Rejected: global state is shared by all workspaces and would grow with every deployment; the handoff exists only for the window change after an import.
4. **Remove the handoff when adopted.** Rejected: the deployment path (`targetKeys()`) still needs it to tell a mismatching target apart ("was imported from … this run compares directly with SAP"), and `chooseLiveBsp()` proposes the BSP from it; a second window on the same folder would lose it.
5. **Pick the first matching connection when several match.** Rejected: the probe 036-C.2 and the finding ask for no guessed binding; a wrong pointer would make the next deployment propose that connection's BSP.
6. **Add an explicit "active baseline reference" record** (the finding's wording). Deferred to Open Decision 1: the pointer `"bsp" + profile.id + root` already plays that role for import (`importApp()`) and deployment (`deployed()`); baseline adoption (`adopt()`) writes only the baseline today (checked at `d1bd9d5`), which FR-010 fixes. Spec 026 is the place to replace the pointer.

## Risks & Mitigations

| Risk                                                             | Mitigation                                                                                                           |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| A stale handoff from an earlier import of a reused folder name.  | The handoff is keyed by the real path and expires after 30 days; a remembered other target blocks adoption (FR-005). |
| The adopted baseline is wrong for the folder's actual SAP state. | It is only a local comparison; the preview and the deployment read SAP and detect conflicts as for any baseline.     |
| A malformed global state value crashes the local view.           | FR-003 validates the shape first.                                                                                    |
| Two matching connections with different users.                   | Not adopted unless the workspace already chose one (FR-004).                                                         |

## Open Decisions

1. **Explicit active-baseline record.** Options: (a) keep the existing pointer `"bsp" + profile.id + root` (recommended; same as the importing window, read by `savedKey()` and `chooseLiveBsp()`); (b) add a new workspace key `"base" + root` = `{ k, profile, bsp }` written on import, adoption and deployment. Default (a) with FR-010; revisit in spec 026.
2. **Apply the same validation in `targetKeys()`.** Options: (a) leave `targetKeys()` as it is (recommended; existing tests seed handoffs with non-digest values and the deployment reads SAP anyway); (b) validate there too. Default (a).

3. **Status target without a committed selection (FR-009).** Options: (a) use the baseline target read-only for the status and the Applications row, write nothing (recommended: both views then name the same application, and the Applications part of probe 036-C.1 holds); (b) leave it to spec 026 and accept that the row names no target after an adoption. Default (a).
4. **Probe label `/Local Changes/i`.** Options: (a) keep "Changed locally (N)", and 036-C.1 keeps failing on that sub-check; (b) rename the group "Local changes (N)" (FR-011; recommended: one string in `src/flow.ts`, three assertions in `test/commands.test.cjs` (lines 439, 456, 552 at `d1bd9d5`), a comment in `test/host.cjs`, `USER-GUIDE.md:57`, `docs/live-test-prompt.md:71` and spec 030's test 14; no golden trace contains the label). Default (b). The head row "1 file changed since the baseline" is unchanged either way.

## Source Traceability

Sources: (1) the owner's review "FioriOps 0.3.4", section "036-C · R11"; (2) the owner's zero-rework execution plan, section 3 table row `036-C` and the rules of sections 1 and 5; (3) the owner's review test scripts, Script 3 `review-status-handoff.cjs` (checks 036-C.1, 036-C.2; its 035-D checks belong to spec 026) and Script 7. Tests added during this audit are marked "added in the source audit, not run".

| Source | Item                                                                                                                                                                                                                              | Spec ref                                              | Status          | Note                                                                                                                                                                                                                                                                                                                                                                                 |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1, 2   | Trap: `importApp()` writes the baseline and pointer into the importing window's workspace state and the handoff into global state; a new window's `savedKey()` finds nothing                                                      | Input; Problem Statement                              | Covered         | Checked at `d1bd9d5`: `src/importflow.ts:importApp`, `src/local.ts:savedKey`.                                                                                                                                                                                                                                                                                                        |
| 1, 2   | Existing test missed it because it copies workspace state                                                                                                                                                                         | Input; tests 1, 8                                     | Covered         | Test 8 uses two editors sharing only global state.                                                                                                                                                                                                                                                                                                                                   |
| 1, 2   | Resolve a matching, unexpired (30 days) handoff during startup or the first local comparison, without network calls                                                                                                               | FR-001–FR-003; Alternative 1                          | Covered         | First local comparison chosen; activation rejected for budget and ordering reasons.                                                                                                                                                                                                                                                                                                  |
| 1, 2   | Match a saved profile by address and client; ambiguous profiles do not bind                                                                                                                                                       | FR-004; tests 2, 3                                    | Covered         |                                                                                                                                                                                                                                                                                                                                                                                      |
| 1      | Verify canonical root, origin, client and BSP                                                                                                                                                                                     | FR-003, FR-004; handoff key `hash(c.canonical(root))` | Covered         |                                                                                                                                                                                                                                                                                                                                                                                      |
| 1, 2   | Never overwrite an existing newer baseline; not when an unresolved retry exists for (root, target)                                                                                                                                | FR-001, FR-006; tests 6, 7                            | Covered         | FR-001 is stricter: any History entry for the folder stops the adoption.                                                                                                                                                                                                                                                                                                             |
| 1      | Persist an explicit active baseline reference on import, adoption and successful deployment                                                                                                                                       | FR-010; Alternative 6; Open Decision 1                | Partly → added  | The pointer `"bsp" + p.id + root` is written by `importApp()` and `deployed()`; `adopt()` did not write it (checked at `d1bd9d5`), now FR-010 and test 10. A new record type is left to spec 026 (OD-1). The earlier draft's claim that reconcile writes the pointer was wrong and is corrected.                                                                                     |
| 1, 2   | Test: two editor instances sharing only global state; first edit shows "1 file changed since the baseline" with zero HTTP requests                                                                                                | Tests 1, 8                                            | Partly → added  | Tests 1–7 seed the handoff in one editor; test 8 runs a real `fdm.import` in editor 1 and edits in editor 2.                                                                                                                                                                                                                                                                         |
| 1, 2   | Test: two BSPs in one root                                                                                                                                                                                                        | US2.5; test 9                                         | Missing → added | Test 5 covers a remembered selection of another BSP; test 9 covers a pointer to another BSP, with and without its baseline.                                                                                                                                                                                                                                                          |
| 1, 2   | Test: stale (expired) handoff                                                                                                                                                                                                     | Test 4                                                | Covered         | Also future-dated and malformed records.                                                                                                                                                                                                                                                                                                                                             |
| 1, 2   | Test: ambiguous duplicate profiles                                                                                                                                                                                                | Tests 2, 3                                            | Covered         |                                                                                                                                                                                                                                                                                                                                                                                      |
| 1, 2   | Test: active retry preserved; pending retry pinned independently                                                                                                                                                                  | Test 6                                                | Covered         | Journal-id assertion added for after spec 024.                                                                                                                                                                                                                                                                                                                                       |
| 1      | Zero network calls in every test                                                                                                                                                                                                  | SC-001; every test asserts `srv.seen` empty           | Covered         |                                                                                                                                                                                                                                                                                                                                                                                      |
| 3      | 036-C.1 Applications description matches `/ZAPP/` and `/1 local/`                                                                                                                                                                 | FR-009; Phase 3 step 4; tests 1, 8                    | Missing → added | Spec 026's `committed()` gives no target without `sel`, so FR-009 changes the status target resolution, not only the text.                                                                                                                                                                                                                                                           |
| 3      | 036-C.1 Changes to Deploy label matches `/Local Changes/i`                                                                                                                                                                        | FR-011; Open Decision 4                               | Missing → added | The group "Changed locally (N)" becomes "Local changes (N)"; the head row keeps the execution plan's "1 file changed since the baseline", so both owner documents hold. No golden trace contains the label (checked at `d1bd9d5`); three assertions in `test/commands.test.cjs` change.                                                                                              |
| 3      | 036-C.2 ambiguous profiles write no `sel`/`bsp` key                                                                                                                                                                               | FR-004, FR-009 (writes nothing); test 2               | Covered         | Passes at `d1bd9d5` and must keep passing.                                                                                                                                                                                                                                                                                                                                           |
| 3      | Probe run with `--assert`                                                                                                                                                                                                         | SC-001                                                | Partly          | At `d1bd9d5`: 036-C.1 FAIL (`appDesc` "not previewed yet · click to preview", head row "Local files changed", zero HTTP), 036-C.2 PASS, 035-D.1 FAIL, 035-D.2 PASS. After spec 026 and this spec (FR-009, FR-011) all four must pass, so the script passes `--assert`; 035-D.1 depends on spec 026 alone. If the owner picks OD-4 (a), 036-C.1 keeps failing on its label sub-check. |
| 2      | Generic factory rules (failing-first, headless engine, `activate()` not grown, typed errors, `randomUUID` secrets and `realpathSync.native` in tests, coupled docs, traces inspected, evidence honesty, protected files, no push) | Phases 1–5; test helper                               | Covered         | `test/flows.test.cjs`'s `deployed()` helper uses the short password `"pw"`; test 8 does not use it.                                                                                                                                                                                                                                                                                  |

## Detailed Implementation Plan

### Target Scope & File Boundary

Modified:

- `src/deployment.ts` (new exports `HANDOFF_DAYS`, `validHandoff`; `adopt`, `AdoptIn`)
- `src/local.ts` (`localEdit`, new `importedBase`, new export `baselineTarget`, imports)
- `src/status.ts` (spec 026's target resolution in `appStatus()`; FR-009) and `src/flow.ts` (`localRows` group label; FR-011)
- `test/commands.test.cjs` (the three "Changed locally" assertions and spec 030's test 14), `test/host.cjs` (comment), `docs/live-test-prompt.md` (line 71)
- `src/extension.ts` (remove the local `HANDOFF_DAYS`, import it; `showRows` fallback only if spec 026 has not landed)
- `test/live.test.cjs`
- `test/flows.test.cjs` (test 8)
- `test/package.test.cjs` (the import pin of `src/local.ts`)
- `CHANGELOG.md`, `USER-GUIDE.md` (line 74), `ARCHITECTURE.md` (row `local.ts`), `TEST-RESULTS.md`

Not touched: `src/importflow.ts`, `targetKeys()`, `activate()` body. `test/traces/`: none expected to change; if FR-009 changes a traced Applications row, inspect each line (a row that previously showed no target now names it) and justify it in the job record.

### Phase 1 - Move the constant (behaviour-preserving)

1. `src/deployment.ts`, after `type Handoff`: `/** Days an import's baseline waits for its folder (global state). */ export const HANDOFF_DAYS = 30;`
2. `src/extension.ts`: delete `const HANDOFF_DAYS = 30;` (line 76) and add `HANDOFF_DAYS` to the import list from `"./deployment"`.

`npx tsc && node --test test/commands.test.cjs`: green, traces unchanged.

### Phase 2 - Failing-first tests (recorded red)

Add the tests of the Test Plan; record red and guard results in `factory/jobs/<job>/`.

### Phase 3 - Adoption

1. `src/deployment.ts`, after `HANDOFF_DAYS`:

   ```ts
   /** An import's handoff that may be used: well formed and not expired. */
   export function validHandoff(h: unknown, now: number): h is Handoff {
     if (!h || typeof h !== "object" || Array.isArray(h)) return false;
     const x = h as Handoff;
     if (
       typeof x.system !== "string" ||
       typeof x.client !== "string" ||
       typeof x.bsp !== "string" ||
       !/^(\/[A-Z0-9_]{1,10}\/)?[A-Z0-9_]{1,15}$/.test(x.bsp) ||
       typeof x.ts !== "number" ||
       !Number.isFinite(x.ts) ||
       now - x.ts < 0 ||
       now - x.ts > HANDOFF_DAYS * 864e5 ||
       !x.index ||
       typeof x.index !== "object" ||
       Array.isArray(x.index)
     )
       return false;
     return Object.entries(x.index).every(
       ([n, d]) =>
         n !== "" && typeof d === "string" && /^[0-9a-f]{64}$/.test(d),
     );
   }
   ```

   (The BSP pattern is `bspName()`'s from `src/filestore.ts`, used as a test instead of a throw.)

2. `src/local.ts`:
   - Imports: `hash` from `./build` (with `isText`, `snapshot`); `Handoff`, `validHandoff` from `./deployment` (with `Ctx`, `Selection`, `history`).
   - In `localEdit()`, replace `const saved = pv || last ? undefined : savedKey(c, root);` with

     ```ts
     const saved =
       pv || last
         ? undefined
         : (savedKey(c, root) ?? (await importedBase(c, root)));
     ```

   - Add after `savedKey()`:

     ```ts
     /**
      * The baseline an import recorded for this folder in another window
      * (global state, see importApp()), taken over by this workspace on its
      * first local comparison: only an unexpired, well-formed record whose
      * address and client name exactly one saved connection, or the one last
      * chosen here, and only when nothing here names another target. A
      * baseline stored at its key is never replaced. State only: no request to
      * SAP. The record stays for the deployment (targetKeys()) to use.
      */
     async function importedBase(c: Ctx, root: string) {
       const { state, g, ui } = c;
       const h = g.get<Handoff>("handoff" + hash(await c.canonical(root)));
       if (!validHandoff(h, Date.now())) return undefined;
       const sel = state.get<Selection>("sel" + root);
       const same = c
         .profiles()
         .filter((p) => p.url === h.system && p.client === h.client);
       const p =
         same.length === 1 ? same[0] : same.find((x) => x.id === sel?.profile);
       if (!p || (sel && (sel.profile !== p.id || sel.bsp !== h.bsp)))
         return undefined;
       const known = state.get<string>("bsp" + p.id + root);
       if (known !== undefined && known !== h.bsp) return undefined;
       const k = key(
         {
           system: h.system,
           client: h.client,
           user: "",
           pkg: "",
           bsp: h.bsp,
           request: "",
         },
         root,
       );
       if (!state.get<Base>(k)) {
         await state.update(k, { index: h.index, build: "" } satisfies Base);
         ui.log("Baseline from the import of " + h.bsp + " used.");
       }
       await state.update("bsp" + p.id + root, h.bsp);
       return { k, bsp: h.bsp };
     }
     ```

3. `test/package.test.cjs`, test "a local edit cannot reach SAP: src/local.ts imports no client": the pinned imports become `["build", ["hash", "isText", "snapshot"]]` and `["deployment", ["Ctx", "Handoff", "Selection", "history", "validHandoff"]]`; the `core` and `flow` entries stay. Neither new name sends a request, so the test keeps its purpose.

4. `src/local.ts`: `export function baselineTarget(c: Ctx, root: string)` returns `{ bsp, p }` for `savedKey(c, root)` when it names a saved connection (the profile whose pointer or selection produced the key), else `undefined`. Primary step (spec 026 landed): where `appStatus()` and `localEdit()` call `committed(sel, c.profiles())`, use `sel ? committed(sel, c.profiles()) : fromBaseline(baselineTarget(c, root))`, with `fromBaseline(bt) = bt && { target: { system: bt.p.url, client: bt.p.client, bsp: bt.bsp }, where: bt.bsp + " on " + bt.p.name + " " + bt.p.client }` (else `{ where: "" }`); `localEdit()` calls `importedBase()` before resolving the target, so the first edit already uses it. Fallback step (spec 026 not landed): in `src/extension.ts:showRows`, `where` = the same text when `sel` is absent. `src/flow.ts:localRows`: the group label "Changed locally" becomes "Local changes" (FR-011); update the files listed in OD-4 (b), and `USER-GUIDE.md:57` ("**Local changes** lists every file …").
5. `src/deployment.ts`: add `"live"` to `AdoptIn`; in `adopt()`, after `await state.update("src" + k, source);`: `if (x.live) await state.update("bsp" + x.live.p.id + x.root, x.bsp);` (FR-010).

   `npx prettier --write src/local.ts src/deployment.ts src/extension.ts`.

### Phase 4 - Documents

1. `USER-GUIDE.md` line 74: "An application imported with **Import BSP Application from SAP** keeps the state of the import as its baseline, also when you open it in a new window or add it to the workspace: your first edit there is compared with it, without signing in. If two connections have the same address and client, the baseline is used once you have chosen one of them for the folder."
2. `ARCHITECTURE.md`, `local.ts` row: append "In a window that has no baseline for the folder yet, it takes over an import's handoff from global state (unexpired, one matching connection)."
3. `CHANGELOG.md` under `## Unreleased`: "**The first edit after Open in New Window is compared with the import.** A folder imported in another window now shows the files changed since the import from the first edit, without a preview or a sign-in. Nothing is taken over when two connections have the same address and client and none was chosen for the folder, when the import is older than 30 days, or when the folder already has a deployment or another target. Tested in the test editor with a loopback SAP that receives no request."
4. `TEST-RESULTS.md`: red-then-green record and the gate run, observed values only.

### Phase 5 - Gate

`bash factory/checks.sh`; `git diff test/traces/` empty, or every line justified under SC-002.

### Test Plan

All in `test/live.test.cjs` (a loopback SAP proves zero requests). Add at the top: `const crypto = require("node:crypto");`, `const { editor, load, Memento } = require("./vscode-fake.cjs");` (extend the existing import), `const { prepare, digests, hash } = require("../out/build");`, `const { key } = require("../out/core");`, and the helpers

```js
const settled = async (api) => {
  await new Promise((r) => setTimeout(r, 450));
  await api.edits();
};
const labels = (ed) =>
  ed
    .rows()
    .flatMap((r) => [
      r.label,
      ...(r.children ?? []).map((c) => "  " + c.label + " · " + c.description),
    ]);
/**
 * A folder imported from ZAPP in another window: global state holds the
 * connections and, after `seed`, the handoff; this window's workspace state
 * starts empty. Returns after one local edit of Component.js.
 */
async function secondWindow(
  t,
  { connections, handoff, workspace: ws0 = () => ({}) },
) {
  const { ws, root } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const pass = crypto.randomUUID();
  const srv = await serve(t, undefined, { password: pass });
  const g = new Memento();
  await g.update("connections", connections(srv.profile));
  const ed = editor(ws, g);
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test;
  for (const [k, v] of Object.entries(ws0(srv.profile, root)))
    await ed.ctx.workspaceState.update(k, v);
  await ed.ctx.secrets.store(srv.profile.id, pass);
  const { api } = load(ed);
  await api.refresh;
  // Written after activation, so the activation cleanup leaves it alone.
  const index = digests((await prepare(root, "webapp")).files);
  const hk = "handoff" + hash(fs.realpathSync.native(root));
  if (handoff) await g.update(hk, handoff(srv.profile, index));
  srv.seen.length = 0;
  const file = path.join(root, "webapp", "Component.js");
  fs.appendFileSync(file, "\n// edited\n");
  ed.touch("change", file);
  await settled(api);
  const base = key(
    { system: srv.profile.url, client: srv.profile.client, bsp: "ZAPP" },
    root,
  );
  return { ed, root, srv, g, hk, index, base };
}
const imported = (p, index, more = {}) => ({
  system: p.url,
  client: p.client,
  bsp: "ZAPP",
  index,
  ts: Date.now(),
  ...more,
});
```

(The option `workspace` is renamed `ws0` inside, so the file's `workspace()` helper stays reachable.)

Drafting check (scratch copy, not a record): at HEAD tests 1, 3 and 7 fail and 2, 4, 5 and 6 pass; with Phase 3 steps 1–3 all seven pass, the whole suite passes once the `package.test.cjs` pin is updated, and `test/traces/` is unchanged. That check predates the source audit: the FR-009 assertions of test 1, the journal assertion of test 6 and tests 8–10 were added in the audit and have not been run.

1. "a folder imported in another window: the first edit is compared with the import, without SAP" (red): `secondWindow(t, { connections: (p) => [p], handoff: imported })`. Assert `labels(ed)` deep-equals `["1 file changed since the baseline", "Local changes (1)", "  Component.js · changed"]`; `srv.seen` deep-equals `[]`; `ed.ctx.workspaceState.get(base)` deep-equals `{ index, build: "" }`; `ed.ctx.workspaceState.get("bsp" + srv.profile.id + root) === "ZAPP"`; `g.get(hk)` is still defined; `ed.log` contains "Baseline from the import of ZAPP used."; the `fdm0` row's description equals `"1 local file changed · not checked with SAP · ZAPP on " + srv.profile.name + " " + srv.profile.client` (spec 026's wording, FR-009); no workspace key starts with `"sel"`.
2. "an import's baseline is not guessed between two connections with the same address and client" (guard): `connections: (p) => [p, { ...p, id: "c2", name: "DEV2" }]`. Assert `labels(ed)[0] === "Local files changed"`; no workspace key starts with `"sel"` or `"bsp"`; `ed.ctx.workspaceState.get(base)` undefined; `srv.seen` empty.
3. "with two such connections, the one chosen for the folder takes the import's baseline" (red): as 2, plus `workspace: (p, root) => ({ ["sel" + root]: { profile: p.id, pkg: "$TMP", bsp: "ZAPP", description: "", source: "webapp" } })`. Assert the labels of test 1 and `srv.seen` empty.
4. "an expired, future or malformed import record is not used" (guard): three runs with `handoff: (p, i) => imported(p, i, { ts: Date.now() - 31 * 864e5 })`, `… { ts: Date.now() + 864e5 }`, and `… { index: { "Component.js": "teammate" } }`. Each: `labels(ed)[0] === "Local files changed"`, `get(base)` undefined, `srv.seen` empty.
5. "another target remembered for the folder keeps the import's baseline out" (guard): `workspace: (p, root) => ({ ["sel" + root]: { profile: p.id, pkg: "$TMP", bsp: "ZOTHER", description: "", source: "webapp" } })`. Assert `get(base)` undefined and `get("bsp" + p.id + root)` undefined, `srv.seen` empty.
6. "a cancelled deployment stays first; the import's baseline is not taken" (guard): `workspace: (p, root) => ({ history: [{ target: { system: p.url, client: p.client, user: p.user, pkg: "$TMP", bsp: "ZAPP", request: "" }, root, id: "j1", start: new Date().toISOString(), mode: "Full", git: "-", planned: ["Component.js", "Component-preload.js"], completed: ["Component.js"], failed: [], uncertain: [], result: "Cancelled" }] })`. Assert `labels(ed)[0] === "Continue Deployment"`, `get(base)` undefined, `get("bsp" + p.id + root)` undefined, `srv.seen` empty; once spec 024 has landed, also `ed.rows()[0].args[0].journal === "j1"` (the pending retry stays pinned to its own journal).
7. "a baseline already stored for the import's target is kept" (red): `workspace: (p, root) => ({ [key({ system: p.url, client: p.client, bsp: "ZAPP" }, root)]: { index: { "x.js": "1".repeat(64) }, build: "b" } })`. Assert `get(base)` deep-equals that value; `get("bsp" + p.id + root) === "ZAPP"`; `labels(ed)[0]` matches `/since the baseline$/`; `srv.seen` empty.
8. "Open in New Window after an import: a second editor sharing only global state compares the first edit with the import" (red; the owner's execution plan test and review probe 036-C.1 flow; `test/flows.test.cjs`; added in the source audit, not run): `const pass = crypto.randomUUID()`; `serve(t, undefined, { password: pass })`; `const g = new Memento()`; editor 1 = `editor(ws1, g)` on a copy of `test/freestyle` (as `workspace(t)`), `g.update("connections", [srv.profile])`, `secrets.store(srv.profile.id, pass)`, `load`, `refresh`; Full to ZAPP (answers `"DEV 100", 0, "ZAPP", "$TMP", "Test app", "Continue"`); then `fdm.import` into a new parent folder exactly as the test "import: every file into a new folder, its baseline handed over" (answers `"DEV 100", "ZAPP", [Uri.file(parent)], "Continue"`, `answer(ed1, /^Imported ZAPP/)`). Clear `srv.seen`. Editor 2 = `editor(path.join(parent, "zapp"), g)` with its own new workspace state, Test mode, `load`, `refresh` (the handoff exists before activation, as after **Open in New Window**). Append to `webapp/Component.js`, `touch`, wait 450 ms, `api.edits()`. Assert: editor 2's Changes to Deploy labels start `["1 file changed since the baseline", "Local changes (1)"]`; its `fdm0` description equals `"1 local file changed · not checked with SAP · ZAPP on " + srv.profile.name + " " + srv.profile.client` (FR-009); a label matches `/Local Changes/i` (FR-011); `srv.seen` deep-equals `[]`; editor 2's workspace state holds the baseline at the ZAPP key and the pointer; no key starts with `"sel"`.
9. "two BSPs for one folder: a pointer to another BSP keeps the import's baseline out" (guard; added in the source audit, not run): (a) `workspace: (p, root) => ({ ["bsp" + p.id + root]: "ZOTHER" })`: `get(base)` undefined, the pointer still "ZOTHER", `labels(ed)[0] === "Local files changed"`, `srv.seen` empty. (b) the same plus a stored ZOTHER baseline `[key({ system: p.url, client: p.client, bsp: "ZOTHER" }, root)]: { index, build: "" }` (`index` of the unedited folder, from the helper): `labels(ed)` deep-equal the labels of test 1, `get(base)` undefined (no ZAPP baseline written), `srv.seen` empty.
10. "Use SAP Version as Baseline records the folder's pointer" (red, FR-010; `test/live.test.cjs`; added in the source audit, not run): `setup(t)` with a `crypto.randomUUID()` password; Full to ZAPP; then delete `"bsp" + profile.id + root` from workspace state and run `fdm.reconcile` with `{ label: "", root }`, answering `"Continue"` to "Use the files on ZAPP as the baseline?". Assert `ed.ctx.workspaceState.get("bsp" + profile.id + root) === "ZAPP"` and that every `seen` entry starts with `GET ` or ends with `/transportchecks`.
