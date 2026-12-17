# Feature Specification: A teammate's preload is replaced only when every module it may hold is in the project

**Feature Branch**: `029-preload-replacement-guard`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4 (finding R5, job 035-G): `plan()` in `src/core.ts` replaces a `Component-preload.js` that changed on SAP when it is the only conflict and one other source on SAP equals the project's, or when the last conflicting source was just pulled (`base.preload`). A teammate who changed `A.js` and also added `New.controller.js` on SAP leaves `New.controller.js` under Kept on SAP, not under Conflicts. The project has `A.js` but not `New.controller.js`, so the preload built here lacks the new controller, and Incremental replaces the teammate's preload with it after the "Overwrite 1 file that changed on SAP?" question.

## Problem Statement

The decision of 2026-12-16 (`docs/adr/2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md`) lets Incremental replace a teammate's preload when the project demonstrably holds their sources. It checks one matching source, or the pull of the last conflicting source. It does not check that the project holds every module that SAP received since the last deployment. A module that is only on SAP is listed under Kept on SAP and never under Conflicts, so the preload built from the project omits it, and the replaced preload can drop it from what the application loads. The review observed this in the planner; a runtime failure was not shown, but the omission is certain.

## Goals

- Replace a changed preload automatically only when every module that UI5 could bundle and that is new or changed on SAP since the last deployment is in the project with the same content.
- Otherwise keep the preload a conflict and list each such module under Conflicts with Compare (and Pull where Pull is offered), so the developer sees what is missing.
- Keep the replacement, with its confirmation, for modules that can never be bundled: images and other non-module files, `-dbg` copies, dot files, folders the deployment skips, and paths matched by `exclude` or `preloadExclude`.

## Non-Goals

- Reading SAP's preload to find which modules it holds. The plan uses digests only; the guard is conservative instead.
- Any change for Full: Full still uploads everything after its own confirmation.
- Pull for build files (`dist`), which stays unavailable; such a module comes into the project through Git.

## User Scenarios & Testing

### User Story 1 - A module only on SAP keeps the preload a conflict (Priority: P1)

A teammate deployed `Component.js` and a new `New.controller.js`. The developer has their `Component.js` through Git, but not the controller.

**Why this priority**: Replacing the preload here can drop the teammate's controller from the application.

**Independent Test**: Loopback SAP after a first deployment; add the teammate's files on SAP; run Incremental.

**Acceptance Scenarios**:

1. **Given** that state, **When** Incremental runs, **Then** nothing is uploaded and the warning says "2 files changed on SAP since your last deployment. Nothing was uploaded. …".
2. **Given** a preview of that state, **Then** Conflicts lists `Component-preload.js` and `New.controller.js`; the controller's row reads "new on SAP, not in your project; SAP's Component-preload.js may contain it" and offers Compare and, for source files, Pull.
3. **Given** the developer pulls `New.controller.js`, **When** Incremental runs, **Then** the question "Overwrite 1 file that changed on SAP?" is asked, only `Component-preload.js` is uploaded, and the uploaded preload contains `demo/freestyle/New.controller.js`.

### User Story 2 - Files that are never bundled do not block (Priority: P1)

**Acceptance Scenarios**:

1. **Given** a teammate's matching source plus a new `img/logo.png`, `controller/Main-dbg.controller.js`, `.Ui5RepositoryIgnore`, a file under a top-level `test/` or `localService/` folder, or a file matched by `exclude` or `preloadExclude`, only on SAP, **Then** the preload is replaced after the confirmation, as today.
2. **Given** a module only on SAP that SAP already held, with the same content, at the last deployment, **Then** it does not block.

### User Story 3 - An unrelated pull does not unlock the preload (Priority: P2)

**Acceptance Scenarios**:

1. **Given** a teammate's changed `Component.js`, a new `New.controller.js` and their preload, **When** the developer pulls only `Component.js` and runs Incremental, **Then** the preload stays a conflict and `New.controller.js` is listed under Conflicts.

### Edge Cases

- **Baselines from before this change** have no record of SAP's files outside the project. Every module only on SAP then counts as new, so the guard may block one replacement until the next deployment records them (Open Decision 2).
- **A module that cannot be pulled** (a tool-file name that Pull refuses, or build files) blocks until it comes through Git or the developer chooses Full. The row says why; TROUBLESHOOTING names the ways out.
- **Source files and nested `test/` folders.** `snapshot()` skips `test`, `localService`, `dist`, `coverage` and `node_modules` at every level, `stage()` only at the top. The guard follows the rule of the source in use, so a file the deployment never stages never blocks.
- **CRLF.** The comparison with SAP uses `digest()`, as every planner comparison does: SAP stores text with CRLF.
- **A module removed locally since the last deployment** is in the baseline index with SAP's digest; unchanged on SAP it does not block, changed on SAP it is a conflict already (as today).
- **Full** never consults the guard.
- **A nested `Component-preload.js`** (for example of an embedded component) never blocks with source files, because `snapshot()` never stages one; with build files `stage()` stages it, so it counts like any module.
- **A `-dbg` copy** never blocks on its own (`DEBUG`); the module it copies is on SAP too and blocks if the project lacks it.
- **A module in the project that SAP changed to other content** is a conflict of its own already, so the preload is not the only conflict and the replacement rule is not reached (`conflicts.length === 1` in `plan()`); the guard only adds the modules the project lacks.
- **A blocked plan is never "up to date".** `previewEnd()` in `src/deployment.ts` reports `blocked` before it checks for an empty upload list; the live test asserts that no up-to-date notification follows the blocked preview.
- **An unbundled name is also listed under Kept on SAP**, as every file SAP changed that the project lacks is today (it stays in `deleted`); the Conflicts row carries the explanation.

## Requirements

### Functional Requirements

- **FR-001**: When `plan()` would replace a changed preload (either branch: a matching source, or `base.preload`), it MUST first collect every name that is on SAP, not in the project, may be bundled, and whose SAP digest differs from the last deployment's (the baseline index, else the new `kept` record, else absent).
- **FR-002**: If that list is not empty, the preload MUST stay in Conflicts, the names MUST be added to Conflicts (sorted) and returned as `unbundled`; nothing is replaced.
- **FR-003**: A name may be bundled when it ends in `.js`, `.xml`, `.json` or `.properties`, is not `Component-preload.js`, does not match `DEBUG` of `src/build.ts` (`-dbg.js`, `-dbg.controller.js`, …), has no segment starting with `.`, and could be staged from the source in use under the configuration (folder and name rules of `snapshot()` or `stage()`, `exclude`), and does not match `preloadExclude`.
- **FR-004**: Each plan MUST record in its next baseline (`next.kept`) the SAP digests of the files listed under Kept on SAP, so later plans can tell new from old.
- **FR-005**: A row under Conflicts for a name in `unbundled` MUST read "new on SAP, not in your project; SAP's Component-preload.js may contain it" and keep the Compare and Pull offers of a conflict row.
- **FR-005a**: When an Incremental run stops because of these conflicts, the warning MUST name the blocking modules after its usual text: " SAP has modules your project does not have: <names>. Its Component-preload.js may contain them." At most three names, each through `printable()`, sorted, then "and N more".
- **FR-006**: Full, and every case in which the preload is not replaced today, MUST behave as before.
- **FR-007**: Existing tests for the preload rule MUST pass: `live: after pulling a teammate's change, Incremental goes on although their preload differs`, `live: a preload changed on SAP alone still blocks Incremental, also after pulling an unrelated file`, `live: a teammate's source arrived through Git: their preload is replaced only after a question that says so`.

### Key Entities

- **Base.kept** (new, optional): `Record<string, string>`, the SAP digests of the files that were on SAP but not in the project when the baseline was saved. Digests only, no content (constitution V).
- **Plan.unbundled** (new): names that block the replacement of the preload.

## Success Criteria

- **SC-001**: The review's probe cases 035-G.1 (four extensions), 035-G.2 (`base.preload`) and 035-G.3 (`.png`) give the required results in `test/core.test.cjs`.
- **SC-002**: In the loopback test, the preload uploaded after pulling the module contains it (`bundled()` of `src/build.ts`).
- **SC-003**: All golden traces are unchanged; the three existing live preload tests pass.
- **SC-004**: Run from the repository root, `node $PROBES/review-cts-and-preload.cjs` prints PASS for the four `035-G.1 remote-only bundled file (…) blocks automatic preload replacement` checks, `035-G.2 post-pull base.preload still blocks preload replacement when remote-only .js remains on SAP` and `035-G.3 remote-only non-bundled binary (.png) still allows preload replacement`. The probe calls `plan()` with five arguments, so the default of the new last parameter must stay `bundleInput()`. The script's `--assert` exits 0 only once spec 030 (036-A) has landed as well. `node $PROBES/review-zero-rework-gate.cjs --assert` exits 0.

## Assumptions

- The default UI5 component preload bundles `.js`, `.xml`, `.json` and `.properties` resources of the component's namespace (the same list `prepare()` uses for the preload-exclusion check).
- Spec 025 (job 035-C) lands first and rewrites the overwrite handling around the same `plan()` lines and in `planStage()`: its draft extracts `computePlan()` from `planStage()` and gives `plan()` a sixth parameter (the per-file consent). Spec 024 (job 035-B) may touch `planRows()`. Steps on those functions are marked "re-verify after spec 025" or "after spec 024", and the plan below states what to do in either state of the code.

## Proposed Architecture

- `src/build.ts` gets `bundleInput(source?, config?)`, a name predicate that combines FR-003's rules. Without arguments it applies only the name rules (extension, preload, `DEBUG`, dot segments), which is what a caller without configuration (and the review's probe) gets.
- `plan()` in `src/core.ts` gets a new last parameter `inBundle = bundleInput()` (the sixth today, the seventh after spec 025). Inside the existing replacement condition it computes `unbundled`; empty means replace as today, otherwise the names join Conflicts. The next baseline gains `kept`.
- `planStage()` passes `bundleInput(source, config)`. Because it is at 150 lines, the planning lines move into a helper first.
- `planRows()` in `src/flow.ts` gives the new row text, after its Conflicts group moved into a helper (it is at 130 lines).

## Alternatives Considered

- **Block whenever any file is only on SAP.** Rejected: images, `-dbg` copies, housekeeping files and excluded folders would block every teammate deployment and push developers to Full, which overwrites more.
- **Compare against the baseline index only, as the review words it.** Rejected: the baseline index holds the project's files only, so every old file that stayed on SAP (for example one deleted locally long ago) would count as new and block forever; `kept` tells them apart.
- **Read SAP's preload and look for the module names.** Rejected: it adds a read of a large file to every plan with a changed preload, and a module's presence in the old preload is not needed to decide; absence from the project is.
- **Keep the module only under Kept on SAP and add a separate warning.** Rejected: a warning row without Compare and Pull does not lead to a fix; Conflicts already has both and blocks Incremental.
- **Drop the 2026-12-16 replacement rule altogether.** Rejected: after every teammate deployment only Full would pass again, the problem that ADR solved.

## Risks & Mitigations

| Risk                                                                                                                                                                                                                                                                                                                                                                  | Mitigation                                                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| More blocks after teammate deployments (legacy baselines, modules that cannot be pulled).                                                                                                                                                                                                                                                                             | Each blocking file is named in Conflicts with Compare; TROUBLESHOOTING names Pull, Git and Full; the next deployment records `kept`.                        |
| `bundleInput()` drifts from `snapshot()` and `stage()`.                                                                                                                                                                                                                                                                                                               | A test compares `bundleInput("webapp", config)` with what `snapshot()` stages for a fixture holding every rule's case.                                      |
| Baselines written by an import (`src/importflow.ts`, the handoff in `src/deployment.ts`) carry no `kept`: after an import, a file left on SAP that is not in the project and may be bundled (for example `model/app.config.js`) counts as new, and blocks a teammate's preload; `canPull()` refuses tool names such as `*.config.js`, so Full is the only exit there. | Accepted limitation, same as Open Decision 2 (a); the block names the file; the first deployment after the import records `kept`. Not changed in this spec. |
| The extra baseline field changes stored state.                                                                                                                                                                                                                                                                                                                        | Optional field, read with `?.`; older versions ignore it.                                                                                                   |
| Text of the remote name in a row.                                                                                                                                                                                                                                                                                                                                     | Names come from the validated SAP listing and pass `plain()` in the adapter like every row label.                                                           |

## Open Decisions

1. **ADR.** This narrows the preload bullet of the 2026-12-16 ADR. Options: (a) a new ADR that amends it (default, written in Phase 4); (b) edit the old ADR. Recommended: (a).
2. **Baselines without `kept`.** (a) Every module only on SAP counts as new (default; safe, may block once). (b) Count none as new (keeps old behaviour for old baselines, unsafe). Recommended: (a).
3. **Row text.** Default: "new on SAP, not in your project; SAP's Component-preload.js may contain it". The owner may want a shorter text.

## Source Traceability

Sources: **Review** = the owner's 0.3.4 review ("FioriOps", section 035-G, the release table, "Engineering rules for every job", "Verification and handoff"); **Plan** = "Zero-Rework Execution Plan for Claude" (§1.1 budget table, §1.2 the 8 rules, job 035-G, §5 master prompt); **Scripts** = "Additional Verification & Gate Test Scripts" (gap matrix, Script 5 `review-cts-and-preload.cjs`, Script 7 `review-zero-rework-gate.cjs`, per-job command sequence). Probe results at HEAD `e1d65b9`: the four 035-G.1 checks and 035-G.2 FAIL (`replaced: [Component-preload.js]`), 035-G.3 PASS.

| Source  | Item                                                                                                                                        | Spec ref                                                            | Status               | Note                                                                                                                                                                                                                                                                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review  | Observed: changed preload replaced; new controller under Kept on SAP; zero conflicts                                                        | Problem Statement, US1                                              | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Review  | "Require evidence for all relevant bundle inputs"                                                                                           | FR-001, FR-002, FR-003                                              | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Review  | "including after pulling the last previously known conflict"                                                                                | FR-001 (`base.preload` branch), core test, live unrelated-pull test | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Review  | "Show an unresolved remote module and offer Compare or Pull"                                                                                | FR-005, FR-005a                                                     | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Review  | Test a new module                                                                                                                           | core test (four extensions), live module test                       | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Review  | Test a known excluded asset                                                                                                                 | core test `files that are never bundled …`, live `.png` test        | Covered (added)      | Was core-only; a live case with the confirmation was added.                                                                                                                                                                                                                                                                              |
| Review  | Test an unrelated pull                                                                                                                      | live `pulling an unrelated file …`                                  | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Review  | Test fully converged inputs                                                                                                                 | live module test, after the pull                                    | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Review  | "Verify module presence with a UI5 fixture"                                                                                                 | SC-002 (`bundled()` on the uploaded preload)                        | Covered              | Real UI5 build of `test/freestyle`.                                                                                                                                                                                                                                                                                                      |
| Review  | "Preserve confirmation for permitted replacement"                                                                                           | FR-006, FR-007, live tests (`/^Overwrite 1 file/`)                  | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Review  | Engineering rules: zero mutations without consent; never label a blocked plan up to date                                                    | live `puts(sap)` empty, edge case "blocked plan"                    | Covered (added)      | Assertion that no up-to-date notification follows the blocked preview added.                                                                                                                                                                                                                                                             |
| Review  | Engineering rules: headless engine, `node:test`, no `vscode`                                                                                | Proposed Architecture                                               | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Review  | Evidence labels (mocks, real UI5 build)                                                                                                     | CHANGELOG text                                                      | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Review  | Verification and handoff report                                                                                                             | Gate                                                                | Covered (added)      |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | §1.1: `planRows()` 130/150 lists 035-G                                                                                                      | Phase 1 step 2 (`conflictGroup()`)                                  | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | §1.1: `planStage()` 150/150                                                                                                                 | Phase 1 step 1 (`planFiles()`, or spec 025's `computePlan()`)       | Covered              | Below 145 is required; Script 7 still warns from 135, which is only a warning.                                                                                                                                                                                                                                                           |
| Plan    | Trap: `plan()` pops the preload into `replaced` when one source matches                                                                     | Phase 3 step 3                                                      | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | Fix: bundle-eligible = `/\.(js\|xml\|json\|properties)$/i`, excluding `.Ui5Repository*`, the preload, `-dbg.js`, `exclude`/`preloadExclude` | FR-003, `bundleInput()`                                             | Covered              | Also excludes what the deployment never stages (folder and name rules of `snapshot()`/`stage()`): such a file can never be in the local build. Fixed in this audit: `snapshot()` skips a nested `*Component-preload.js`, which `bundleInput()` did not mirror (it would have blocked for good with source files); test fixture extended. |
| Plan    | Fix: "new or changed on SAP relative to `old`"                                                                                              | FR-001 (`old` else `base.kept`)                                     | Deliberately departs | `old` (`base.index`) holds only the project's files (`result()` of `plan()` in `src/core.ts` saves `digests(files)`), so every file that stayed on SAP would count as new forever; `base.kept` records SAP's other files.                                                                                                                |
| Plan    | Fix: "present locally with matching digest (`index[n] === current.get(n)`)"                                                                 | Edge case "module in the project that SAP changed"                  | Covered (added)      | A present module with other content is already a conflict, so the replacement rule is not reached.                                                                                                                                                                                                                                       |
| Plan    | Fix: keep the preload blocked and surface the module with Compare / Pull                                                                    | FR-002, FR-005                                                      | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | Test: teammate edits `A.js`, adds `New.controller.js`, updates the preload; local has `A.js` only → blocks, names the controller            | US1, core and live tests                                            | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | Test: non-bundled asset (`.png`, `exclude`, `preloadExclude`) → replacement permitted with confirmation                                     | core test, live `.png` test                                         | Covered (added)      |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | Test: after pulling `New.controller.js` → Incremental with explicit overwrite confirmation, real UI5 build fixture                          | live module test, SC-002                                            | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | Factory surface `code`                                                                                                                      | Gate                                                                | Covered (added)      |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | Rule 1: headless; no project code                                                                                                           | Proposed Architecture                                               | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | Rule 2: raw vs normalised digest                                                                                                            | Edge case "CRLF"                                                    | Covered              | SAP comparisons use `digest()` by design; no local-file guard in this job.                                                                                                                                                                                                                                                               |
| Plan    | Rule 3: coupled docs and patch                                                                                                              | Phase 4, Not touched, Gate                                          | Covered (added)      | `ARCHITECTURE.md` state row added; SECURITY and PUBLISHING say why they stay; patch check in the gate (`src/cts.ts` is not touched).                                                                                                                                                                                                     |
| Plan    | Rule 4: protected files, no push or merge                                                                                                   | Not touched, Gate                                                   | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | Rule 5: typed messages; SAP names through `printable()`                                                                                     | FR-005a                                                             | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | Rule 6: test secrets and real paths                                                                                                         | Test hygiene                                                        | Covered (added)      |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | Rule 7: failing-first recorded red; traces line by line                                                                                     | Test Plan, Gate, SC-003                                             | Covered (added)      |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | Rule 8: evidence labels                                                                                                                     | CHANGELOG text                                                      | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Plan    | §5 master prompt: lengths check, fresh-eyes review, return list, no live SAP / bump / push                                                  | Gate                                                                | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Scripts | Script 5 `035-G.1 remote-only bundled file (New.controller.js) …`                                                                           | FR-001–FR-003, core test                                            | Covered              | FAIL at HEAD.                                                                                                                                                                                                                                                                                                                            |
| Scripts | Script 5 `035-G.1 … (view/Extra.view.xml)`, `(model/extra.json)`, `(i18n/i18n_de.properties)`                                               | FR-003                                                              | Covered              | FAIL at HEAD.                                                                                                                                                                                                                                                                                                                            |
| Scripts | Script 5 `035-G.2 post-pull base.preload still blocks preload replacement when remote-only .js remains on SAP`                              | FR-001                                                              | Covered              | FAIL at HEAD.                                                                                                                                                                                                                                                                                                                            |
| Scripts | Script 5 `035-G.3 remote-only non-bundled binary (.png) still allows preload replacement`                                                   | FR-003, FR-006                                                      | Covered              | PASS at HEAD; must stay PASS.                                                                                                                                                                                                                                                                                                            |
| Scripts | Gap matrix: `.xml`/`.json`/`.properties` and post-pull `base.preload` vs safe `.png`                                                        | core tests                                                          | Covered              |                                                                                                                                                                                                                                                                                                                                          |
| Scripts | Script 5 `036-A.1` (four cases) and `036-A.2`                                                                                               | —                                                                   | Not this job         | Spec 030 (job 036-A).                                                                                                                                                                                                                                                                                                                    |
| Scripts | Script 7 meta-gate                                                                                                                          | Gate                                                                | Covered (added)      | 0 FAIL at HEAD.                                                                                                                                                                                                                                                                                                                          |
| Scripts | Acceptance: `review-cts-and-preload.cjs --assert`                                                                                           | SC-004                                                              | Covered (added)      | The six 035-G checks must PASS; the script's `--assert` exits 0 only after spec 030 too. No 035-G check is unpassable under this design, provided `plan()`'s five-argument call keeps working (default `inBundle`).                                                                                                                      |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `docs/adr/2026-12-17-preload-replacement-needs-every-bundle-input.md`

Modified:

- `src/build.ts` (export `DEBUG`, new `bundleInput()`)
- `src/core.ts` (`Base`, `plan()`)
- `src/deployment.ts` (the `plan()` call in `computePlan()` of spec 025, or else in `planStage()` through a new helper `planFiles()`; the warning in `run()`; imports)
- `src/flow.ts` (`planRows()`, new `conflictGroup()`, new `unbundledNote()`)
- `test/core.test.cjs`
- `test/live.test.cjs`
- `test/flow.test.cjs`
- `CHANGELOG.md` (under `## Unreleased`)
- `USER-GUIDE.md` (section "Pull files from SAP", the paragraph on `Component-preload.js`)
- `TROUBLESHOOTING.md` (one row)
- `ARCHITECTURE.md` (table "State", row "Workspace state")

Not touched: `SECURITY.md` and `PUBLISHING.md` (`kept` holds digests only, no new data class), `src/rowcommands.ts`, `src/pull.ts` (a name only on SAP is already pullable: `canPull()` checks the preview's SAP index, `pull.ts` creates missing folders, `patched()` adds a pulled name that `snapshot()` stages; Compare already shows "Not in project"), `README.md`, `src/cts.ts`, the closed-gate patch, `test/traces/*`, `factory/*`.

### Phase 1 - Behaviour-preserving extractions (build green, traces unchanged)

1. `src/deployment.ts` (re-verify after spec 025). If a function `computePlan()` exists (spec 025 landed), skip this step: Phase 3 edits the `plan()` call there. Otherwise move the lines from the comment `// Like Eclipse's team provider:` to the end of the `const p = plan(…)` statement into

   ```ts
   /** The plan against the baseline, SAP's files, or a confirmed overwrite. */
   function planFiles(x: {
     base: Base | undefined;
     fresh: boolean;
     mode: string;
     last: { overwrites?: Overwrites } | undefined;
     bundle: Bundle;
     remoteIndex: Index;
   }) {
     /* the moved lines, unchanged, reading x.* */
     return { direct, overwrites, p };
   }
   ```

   placed directly below `planStage()`, called as `const { direct, overwrites, p } = planFiles({ base, fresh, mode, last, bundle, remoteIndex });`.

2. `src/flow.ts` (re-verify after spec 024). Move the Conflicts group of `planRows()` into a module-level function below `planRows()`:

   ```ts
   /** The Conflicts group of Changes to Deploy. */
   function conflictGroup(
     root: string,
     p: Plan,
     file: (
       n: string,
       note: string,
       icon: string,
       diff?: boolean,
       pull?: boolean,
     ) => Row,
     pullable: boolean,
   ) {
     return group(
       root,
       "Conflicts",
       p.conflicts.map((n) =>
         file(
           n,
           "changed on SAP since your last deployment",
           "warning",
           true,
           true,
         ),
       ),
       "warning",
       true,
       "",
       pullable ? "conflicts" : undefined,
     );
   }
   ```

   In `planRows()`: `...conflictGroup(root, p, file, p.conflicts.some((n) => canPull(pulls, n))),`.

3. `npm test`; `git diff test/traces/` empty; `node factory/lengths.cjs 120` does not list `planRows`, and `planStage` is below 145.

### Phase 2 - `bundleInput()` in `src/build.ts`

1. `const DEBUG` becomes `export const DEBUG`.
2. Below `stage()`:

   ```ts
   /** Extensions of the resources UI5 puts into a component preload. */
   const BUNDLE_NAME = /\.(js|xml|json|properties)$/i;
   /**
    * Whether a file of this name could be bundled into Component-preload.js
    * by a deployment from `source` under `config`: the name rules alone
    * without them.
    */
   export function bundleInput(source?: Source, config?: DeployConfig) {
     const excluded = matcher(config?.exclude ?? []),
       kept = matcher(config?.preloadExclude ?? []);
     // A pattern matches the path or, with a trailing "/", a folder above it.
     const under = (m: (n: string) => boolean, parts: string[]) =>
       parts.some((_, i) => {
         const d = parts.slice(0, i + 1).join("/");
         return m(d) || (i < parts.length - 1 && m(d + "/"));
       });
     return (n: string) => {
       const parts = n.split("/");
       if (
         !BUNDLE_NAME.test(n) ||
         n === preload ||
         DEBUG.test(n) ||
         parts.some((s) => s.startsWith("."))
       )
         return false;
       if (!source || !config) return true;
       // snapshot() never stages a file named *Component-preload.js at any
       // level; stage() keeps a nested one.
       if (source === "webapp" && /Component-preload\.js$/i.test(parts.at(-1)!))
         return false;
       const prefixes = parts.map((_, i) => parts.slice(0, i + 1).join("/"));
       if (
         prefixes.some((x) => projectName(x)) ||
         parts.some((s) => SECRET.test(s))
       )
         return false;
       if (
         source === "webapp"
           ? parts.some((s) => SKIPPED.includes(s))
           : SKIPPED.includes(parts[0])
       )
         return false;
       return !under(excluded, parts) && !under(kept, parts);
     };
   }
   ```

   (`/(-dbg\.js|\.map|Component-preload\.js)$/i` of `snapshot()`: `.map` never matches `BUNDLE_NAME`; `-dbg.js` is inside `DEBUG`; a nested `*Component-preload.js` is excluded by the source-files line above, while for build files `stage()` keeps it, so it counts. `DEBUG` is wider than `snapshot()`'s `-dbg.js` (it also matches `X-dbg.controller.js`, which `snapshot()` would stage); that is safe because such a copy on SAP comes with the module it copies, and that module blocks.)

### Phase 3 - The guard (`src/core.ts`, re-verify after spec 025)

1. `Base` gets `/** SAP's digests of its files that were not in the project, at the last deployment. */ kept?: Index;`.
2. Append the parameter `inBundle: (n: string) => boolean = bundleInput()` after the last existing parameter of `plan()` (after `full` today; after spec 025's consent parameter `c` once it landed); import `bundleInput` from `./build`. Spec 025's rule that an approved preload is never promoted stays a term of the condition; the guard below runs only inside it.
3. Declare `const unbundled: string[] = [];` next to `replaced`. Replace `replaced.push(conflicts.pop()!);` (the body of the existing `if`) with:

   ```ts
   {
     // The preload built here lacks every module that is only on SAP; one
     // SAP got since the last deployment may be in SAP's preload.
     for (const [n, h] of current)
       if (
         !files.has(n) &&
         inBundle(n) &&
         h !== (old.get(n) ?? base?.kept?.[n])
       )
         unbundled.push(n);
     unbundled.sort();
     if (unbundled.length) conflicts.push(...unbundled);
     else replaced.push(conflicts.pop()!);
   }
   ```

   The following `if (!full && conflicts.includes(preload)) return result();` then returns with the preload still in Conflicts.

4. `result()` adds `unbundled` and sets `next: { index, build, kept: Object.fromEntries(deleted.map((n) => [n, current.get(n)!])) }`. Every name in `deleted` is on SAP, so the digest exists. `deploy()` returns `p.next`, which `deployed()` saves as the baseline; `adopt()` saves `p.next`; `patched()` in `src/pull.ts` and `confirmed()` spread the baseline, so `kept` survives a pull and a retry without further change.
5. `src/deployment.ts`: the `plan()` call (in `computePlan()` of spec 025, else in `planFiles()`) gets `bundleInput(source, config)` as its new last argument; the arguments before it stay as they are; add `source` and `config` to the helper's parameter object (types `Source` and `DeployConfig`, already imported in `deployment.ts`), and import `bundleInput` from `./build`.
6. `src/flow.ts`, `conflictGroup()`: the note becomes `p.unbundled?.includes(n) ? "new on SAP, not in your project; SAP's Component-preload.js may contain it" : "changed on SAP since your last deployment"`.
7. `src/flow.ts`: new export
   ```ts
   /** The blocking modules of FR-005a, or "" when there are none. */
   export function unbundledNote(p: Plan) {
     const u = p.unbundled ?? [];
     if (!u.length) return "";
     const more = u.length > 3 ? " and " + (u.length - 3) + " more" : "";
     return (
       " SAP has modules your project does not have: " +
       u
         .slice(0, 3)
         .map((n) => printable(n))
         .join(", ") +
       more +
       ". Its Component-preload.js may contain them."
     );
   }
   ```
8. `src/deployment.ts`, `run()`: the warning of the `if (blocked)` block becomes its current text `+ unbundledNote(p)` (re-verify after spec 025: there it is `blockedText(...) + unbundledNote(p)`; the confirmed-files branch of `blockedText()` cannot carry `unbundled` names, which are never approved, so appending is safe). Import `unbundledNote` from `./flow`. `run()` grows by one line (98 today).

### Phase 4 - Docs and ADR

- `CHANGELOG.md`: "**A teammate's preload is replaced only when the project holds every new module.** If SAP got a module since your last deployment that is not in your project (for example a new controller), Incremental keeps `Component-preload.js` a conflict and lists the module under Conflicts, with Compare and Pull. Images, `-dbg` copies and files your settings keep out of the preload do not count. Tested with SAP service mocks and the real UI5 build."
- `USER-GUIDE.md`, "Pull files from SAP", after "If it was also changed on SAP, pulling the last conflicting file resolves that too, and an Incremental deployment replaces it.": "That holds only when your project has every module SAP received since your last deployment: a module that is only on SAP is listed under Conflicts too, because SAP's preload may contain it. Pull it, or get it through Git for build files."
- `TROUBLESHOOTING.md`, a row in the deployment table: "A file under Conflicts reads \"new on SAP, not in your project\"" → "A teammate deployed a module you do not have. Pull it (source files) or get it through Git, then preview again. Deploy Full only if you want to drop it from the preload."
- `ARCHITECTURE.md`, table "State", row "Workspace state": after "baseline (`key(target, root)`: system, client, BSP, folder)" add "with SAP's digests of the files kept on SAP".
- ADR `docs/adr/2026-12-17-preload-replacement-needs-every-bundle-input.md`: Decision (the guard of FR-001 to FR-004; amends the preload bullet of the 2026-12-16 ADR), Why (R5), Rejected (the alternatives above, one line each).

### Test Plan (failing first)

`test/core.test.cjs` (helpers as in the review probe: `h = (s) => digest(Buffer.from(s))`; `files = { "A.js": "local-new", [preload]: "local-bundle" }`; `now = digests(files)`; `base = { index: { ...now, "A.js": h("old") }, build: "b1" }`):

| Name                                                                             | What it asserts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Fails before because                              |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `preload: a module only on SAP keeps a teammate's preload a conflict`            | For `New.controller.js`, `view/Extra.view.xml`, `model/extra.json`, `i18n/i18n_de.properties`: `plan(files, "b1", { ...now, [n]: h("sap-only"), [preload]: h("sap-bundle") }, base)` gives `conflicts` `[preload, n]`, `unbundled` `[n]`, `replaced` `[]`, `upload` `[]`.                                                                                                                                                                                                                                                                                                                                                    | `replaced` is `[preload]`.                        |
| `preload: after the last conflict was pulled, a module only on SAP still blocks` | `base = { index: now, build: "b1", preload: h("sap-bundle") }`, SAP adds `TeammateOnly.js`: `conflicts` holds `preload` and `TeammateOnly.js`, `replaced` `[]`.                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Replaced.                                         |
| `preload: files that are never bundled do not block`                             | One at a time, each only on SAP next to the teammate's `A.js` and preload, planned with `bundleInput("webapp", { exclude: ["ext/"], preloadExclude: ["lib/**"] })` as the last argument (after `undefined` for spec 025's consent parameter once it exists): `img/logo.png`, `controller/Main-dbg.controller.js`, `.Ui5RepositoryIgnore`, `test/x.js`, `localService/m.xml`, `ext/a.js`, `lib/b.js` → `replaced` `[preload]`, `conflicts` `[]`; and `img/logo.png` with only five arguments (the review's probe 035-G.3) → the same.                                                                                         | Passes already (guard against an over-wide rule). |
| `preload: a module SAP already had at the last deployment does not block`        | `base.kept = { "Old.js": h("v1") }`, SAP holds `Old.js` `h("v1")` → replaced; SAP holds `h("v2")` → blocks with `unbundled` `["Old.js"]`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | The second case is replaced.                      |
| `plan: the next baseline records SAP's files outside the project`                | `plan(...).next.kept` equals `{ n: digest }` for every name in `deleted`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `kept` is missing.                                |
| `plan: Full ignores the guard`                                                   | With `full = true` the module case uploads every local file and `unbundled` is `[]`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Passes already (guard).                           |
| `unbundledNote: names at most three modules`                                     | `unbundledNote({ unbundled: [] })` is `""`; with `["a.js","b.js","c.js","d.js","e.js"]` it equals " SAP has modules your project does not have: a.js, b.js, c.js and 2 more. Its Component-preload.js may contain them." (in `test/flow.test.cjs`).                                                                                                                                                                                                                                                                                                                                                                          | `unbundledNote` does not exist.                   |
| `bundleInput: agrees with what snapshot() stages`                                | A temporary project from `test/freestyle` plus `webapp/x.config.js`, `webapp/sub/test/y.js`, `webapp/ext/a.js`, `webapp/lib/b.js`, `webapp/c-dbg.js`, `webapp/.d.js`, `webapp/model/m.json`, `webapp/reuse/Component-preload.js` and `fdm.config.json` `{"exclude":["ext/"],"preloadExclude":["lib/**"]}`; for each of those names `bundleInput("webapp", config)(n)` equals `snapshot(root).files.has(n) && !n.startsWith("lib/")`; and `bundleInput("dist", config)("sub/test/y.js") === true`, `bundleInput("dist", config)("reuse/Component-preload.js") === true`, `bundleInput()("Main-dbg.controller.js") === false`. | `bundleInput` does not exist.                     |

`test/live.test.cjs` (with `first(ed, root)`, `puts(sap)`, `webapp()` as defined there; `bundled` from `../out/build`):

| Name                                                                                                      | What it asserts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Fails before because                                               |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `live: a module only on SAP keeps their preload a conflict until it is pulled; then the preload holds it` | After `first()`: `sap.external("Component.js", "// theirs\n")`, `sap.external("New.controller.js", "sap.ui.define([], function () { return {}; });\n")`, `sap.external("Component-preload.js", "// their preload\n")`, local `Component.js` written as `"// theirs\n"`. `fdm.incremental`: `puts(sap)` empty, a message matches `/^2 files changed on SAP/` and includes "SAP has modules your project does not have: New.controller.js.". `fdm.preview`: the Conflicts row `New.controller.js` has the FR-005 description, and no message is the up-to-date notification. Pull that row (`"Continue"`); `fdm.incremental` with `"Continue"`: Verified, `puts(sap)` `["PUT Component-preload.js"]`, a message matches `/^Overwrite 1 file that changed/`, and `bundled(sap.files.get("Component-preload.js").bytes, "demo/freestyle/New.controller.js")` is true. | The first Incremental replaces the preload.                        |
| `live: a non-bundled file only on SAP still lets their preload be replaced, after the question`           | After `first()`: `sap.external("Component.js", "// theirs\n")`, `sap.external("img/logo.png", <4 PNG bytes>)`, `sap.external("Component-preload.js", "// their preload\n")`, local `Component.js` written as `"// theirs\n"`. `fdm.incremental` answered `"Continue"`: every answer asked, Verified, `puts(sap)` `["PUT Component-preload.js"]`, a message matches `/^Overwrite 1 file that changed/`, no message names "SAP has modules".                                                                                                                                                                                                                                                                                                                                                                                                                        | Passes already (guard against an over-wide rule at command level). |
| `live: pulling an unrelated file does not unlock their preload`                                           | Same SAP state but local `Component.js` unchanged. Preview; pull the `Component.js` conflict; `fdm.incremental`: `puts(sap)` empty, a message matches `/^2 files changed on SAP/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Replaced after the pull (`base.preload`).                          |

Existing tests that must pass unchanged: the three named in FR-007, every other test in `test/core.test.cjs`, every golden trace.

Test hygiene (zero-rework rule 6): new live tests keep `setup()`'s server password, or `crypto.randomUUID()` once spec 028 changed it; `fs.realpathSync.native` wherever real paths are compared. Each row is run red before Phase 3 and the red output is kept in the job record (rule 7).

Gate: `npm run build && node --test test/core.test.cjs test/flow.test.cjs test/live.test.cjs`, then `bash factory/checks.sh`; `git diff test/traces/` empty (inspected line by line, never `UPDATE_TRACES=1`); `node factory/lengths.cjs 120` lists neither `planRows` nor `planFiles` (or `computePlan`); `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch`; with the review probes kept outside the repository (`$PROBES`), `node $PROBES/review-zero-rework-gate.cjs --assert` and `node $PROBES/review-cts-and-preload.cjs` with the checks of SC-004 passing. Factory surface: `code`. The job ends with the handoff report of the execution plan (job and commit, user-visible outcome, changed files and function lengths, criteria → tests → results, SAP mutations: none on a blocked plan, skipped checks, risks and next job `036-A`). No push, merge or version bump.
