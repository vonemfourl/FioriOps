# Feature Specification: Deploy a coherent selection

**Feature Branch**: `040-coherent-selection`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4, roadmap release 0.5.0, job 050-D: "A developer changes controllers A and B but selects only A. Filtering B from the HTTP upload list still leaks B if the preload was built from the whole working tree." Partial selection builds an isolated temporary tree so unselected edits never reach `Component-preload.js`; proven by marker tests.

## User Scenarios & Testing

### User Story 1 - Deploy only controller A while B is still in progress (Priority: P1)

A developer edited `controller/A.controller.js` (ready) and `controller/B.controller.js` (half done). From Changes to Deploy they run **Preview Selected Files…**, tick A only and confirm. FioriOps builds a temporary copy of the project in which A carries the new bytes and B carries the bytes of the last deployment, builds `Component-preload.js` from that copy, and shows a plan with A and the rebuilt preload. **Deploy 2 files** writes exactly those. Afterwards SAP holds A new and B old, both in the file and inside the preload; B is still listed as a local change.

**Why this priority**: Without it the only safe choice is to stash B, which developers skip; the preload then ships half-finished code.

**Independent Test**: `test/selection.test.cjs` builds the selection with a real UI5 build from a copy of `test/freestyle` with two controllers carrying unique markers, and compares the preload byte for byte with a clean reference build of "A new, B old".

**Acceptance Scenarios**:

1. **Given** A and B modified locally with markers `MARKER_A_NEW` and `MARKER_B_NEW`, **When** only A is selected, **Then** the preload contains `MARKER_A_NEW`, does not contain `MARKER_B_NEW`, and equals the preload of a clean build of the reference tree with A replaced.
2. **Given** that plan, **When** Deploy runs, **Then** the uploaded bodies are A and `Component-preload.js` (last); no uploaded body contains `MARKER_B_NEW`.
3. **Given** the deployment verified, **Then** the baseline for B still holds B's old digest, and the next Preview lists B as a local change.
4. **Given** an unselected new local file C, **Then** C is absent from the temporary tree, from the preload and from the upload list, and stays local.

---

### User Story 2 - A selection that cannot be isolated is refused before anything is written (Priority: P1)

The developer selects A, but B's old bytes cannot be found (no stored common content, not in Git `HEAD` with the deployed digest), or SAP changed B since the last deployment, or the project uses custom build tasks or build files. FioriOps refuses the selection with one message that names the reason and the file, and offers **Preview Deployment** (all changes) instead. Nothing is built from guessed bytes and nothing is sent.

**Why this priority**: A selection that silently includes or reverts other work is worse than no selection.

**Independent Test**: Unit tests of the isolation step for each refusal reason; zero calls to the build and zero writes.

**Acceptance Scenarios**:

1. **Given** B modified locally and no verified source for B's baseline bytes, **Then** the message is "Cannot deploy a selection: the deployed version of controller/B.controller.js is not available here. Commit it in Git or deploy all changes."
2. **Given** a remote change, conflict or unknown state (spec 037 verdicts) on any bundle-eligible file, **Then** the selection is refused: "Cannot deploy a selection: SAP changed <file> since your last deployment. Preview all changes first."
3. **Given** build files mode (`dist`), a `ui5.yaml` or `ui5-local.yaml` with `customTasks`, or a resource path for `webapp` other than `webapp`, **Then** the selection is refused with "Selected files can only be deployed from source files with the standard UI5 build."
4. **Given** a selected file whose `sap.ui.define` dependencies name a module that exists only as an unselected local addition, or a selected XML view or fragment whose `controllerName` or `fragmentName` names such a module, **Then** the selection is refused and names both files.
5. **Given** no baseline for the target, **Then** the selection is refused: "Cannot deploy a selection without a deployment record here."
6. **Given** a TypeScript project (`tsconfig.json` at the root or `.ts` files under `webapp/`), **Then** the selection is refused with the source-files message (FR-010).

---

### User Story 3 - A stale selection cannot write (Priority: P2)

After the selection preview, the developer edits A again, or edits B, or SAP changes. Clicking the old **Deploy 2 files** button is refused with the existing stale-plan message and sends nothing.

**Why this priority**: The review binding is what makes the preview's promise hold.

**Independent Test**: Command tests in Simulation: change after the selection preview, click the button, assert zero writes and `STALE_PLAN`.

**Acceptance Scenarios**:

1. **Given** a selection preview, **When** A is edited again, **Then** Deploy is refused (`STALE_PLAN`), zero writes.
2. **Given** a selection preview, **When** B (unselected) is edited again, **Then** Deploy still deploys (B is not part of the selection; its reference bytes are unchanged), and the uploaded preload still lacks every B marker.
3. **Given** a selection preview, **When** the button's selection argument is altered (another list than the review's), **Then** Deploy is refused.

### Edge Cases

- **Selected file deleted locally**: a selected local removal is not supported in the first version (deployments never delete on SAP); refused with "Select changed or new files only."
- **Unselected local deletion of a baseline file**: the reference bytes are restored into the temporary tree, so the preload keeps the module.
- **Line endings**: a reference file is accepted only when `digest(bytes)` equals the baseline digest. The bytes are used as found (a Git blob or a stored copy), so the preload of the selection and the reference build in the test are built from identical bytes; SAP's CRLF storage is irrelevant because nothing is read from SAP for the build.
- **Selection of every local change**: allowed; the result equals an ordinary Incremental.
- **Preload only change**: nothing to select; the command is not offered.
- **SAP-only files** (on SAP, never in the project): untouched by a selection deployment and required unchanged by its final verification (FR-013).
- **Cancel during a selection deployment**: the journal keeps the selection (FR-014); Continue Deployment rebuilds the selection, never the whole tree.
- **An excluded file in the project** (`exclude` in `fdm.config.json`): absent from the staged build's uploads and preload exactly as in an ordinary build (FR-012).
- **Very large projects**: the temporary tree is a full copy of `webapp/`; memory and disk equal one more snapshot. The temp folder is removed in `finally`, also on cancel.

## Requirements

### Functional Requirements

- **FR-001**: The first selectable mode MUST be source files (`webapp`) with a standard UI5 build; build files, custom tasks and a non-default `webapp` path MUST refuse selection.
- **FR-002**: The temporary tree MUST contain: every baseline path with its reference bytes, except selected paths, which carry the local bytes; selected local additions; the project's `ui5.yaml`, `ui5-local.yaml`, `package.json`, lock files and `fdm.config.json` copied as they are; `node_modules` linked to the project's own folder. Unselected local additions MUST be absent.
- **FR-003**: Reference bytes MUST come, in this order, from: the local file when its digest equals the baseline digest; the common-content store of spec 039 when enabled and its entry's digest equals; `git show HEAD:<path>` when its digest equals. Nothing is ever read from SAP for the build. Otherwise the selection is refused.
- **FR-004**: Every unselected bundle-eligible path MUST have verdict `unchanged` or `local` (spec 037) against the current SAP inventory; anything else refuses.
- **FR-005**: The plan MUST be computed from the selection's staged files, so upload, final verification and the new baseline all describe the selection, never the dirty working tree.
- **FR-006**: `Review` MUST bind the selection (sorted names) and the generated reasons; `reviewMismatch()` compares both.
- **FR-007**: The rebuilt preload MUST be listed with the note "generated · rebuilt from your selection"; it uploads last, as today.
- **FR-008**: No code or configuration from SAP is ever executed or written into the temporary tree.
- **FR-009**: The selection never changes local files; the temporary folder is outside the project and removed afterwards.
- **FR-010**: A TypeScript project MUST refuse selection with the source-files message of User Story 2: a `tsconfig.json` at the project root, or any `.ts` file under `webapp/`. Its inputs are transpiled by a build task whose input set this spec does not isolate. The existing Incremental stays the reviewed whole-build delta for such projects, and for `dist` and custom tasks.
- **FR-011**: The selection MUST never expand silently. The upload list of a selection plan is a subset of the selection plus the generated artifacts listed with a reason (`Review.generated`). When the staged build changes any other output, the selection is refused with "Cannot deploy a selection: the build also changed <file>. Preview all changes." and nothing is written.
- **FR-012**: Exclusions MUST be kept. `fdm.config.json` `exclude` and `preloadExclude` and the built-in skip of tool files apply to the staged tree exactly as `prepare()` applies them to the project, because `fdm.config.json` is copied into it. A selected path that is excluded from deployment is refused with "Select changed or new files only."
- **FR-013**: `Review` MUST also bind the byte size of every uploaded path (`sizes`). The expected before and after digests are the existing `remote` and `local` fields, with `local` computed from the staged files, not the working tree. The expected end state is the reviewed remote inventory overlaid with the uploads, so the final verification also requires every SAP-only path of the review to be unchanged ("SAP extras survive").
- **FR-014**: A selection deployment MUST be pinned to its journal. Its history entry records `selection`, and Continue Deployment of that entry (spec 024's pinned retry) rebuilds the same selection with the same reference rules before it plans. A retry never replans from the working tree, and refuses with the User Story 2 messages when the isolation no longer holds.
- **FR-015**: Preview Selected Files MUST validate its row like every row action (spec 038's `current(c, r)` with the preview ID); a stale row is refused with spec 038's message.
- **FR-016**: The staged-tree checks of `verify()` MUST compare raw SHA-256 and byte length (`hash()`), not `digest()`. Reference bytes are accepted against the baseline by `digest()`, the only form the baseline holds.

### Key Entities

- **Selection**: sorted list of BSP-relative paths chosen by the user, each a local change of the current preview.
- **Reference**: path → bytes whose `digest()` equals the baseline digest, with its source (`local`, `store`, `git`).

## Success Criteria

- **SC-001**: In the marker test, `MARKER_B_NEW` is absent from every uploaded body and from the preload; the preload is byte-identical to the reference build.
- **SC-002**: Every refusal of User Story 2 sends zero requests that change SAP and starts no UI5 build when the refusal is decidable before it.
- **SC-003**: After a selection deployment, an Incremental of the remaining changes uploads B and the preload only.
- **SC-004**: `bash factory/checks.sh` passes after every phase. The 050-D scenario of `review-build-isolation.cjs` passes as the named test "prepareSelected: the probe's scenario" (with a linked `node_modules` and a baseline). The probe itself cannot pass unchanged (see the probe note below).

## Assumptions

- The project's own `@ui5/cli` builds deterministically: the same input tree gives the same `Component-preload.js` bytes (the marker test relies on it and would show otherwise).
- Git, when present, is on `PATH` (the deployment already runs `git rev-parse` with a timeout).
- A selection is rare compared with ordinary deployments, so one extra full build per selection preview is acceptable.

## Problem Statement

The upload list can be filtered, but `Component-preload.js` is generated by `prepare()` in `src/build.ts` from every file in `webapp/`. A partial deployment that filters the list therefore ships unselected edits inside the preload, where the runtime loads them in place of the individual files. The current product has no selection at all, which is safe but forces "all or nothing".

## Goals & Non-Goals

**Goals**: a selection deployment whose every uploaded byte, the preload included, is what a clean build of "baseline plus selected edits" produces; refusals with reasons when that cannot be proven.

**Non-Goals**:

- Selection in build-files mode, TypeScript projects or projects with custom tasks (roadmap: "offer a reviewed whole-build delta only"; that is the existing Incremental).
- Deleting on SAP (constitution IV).
- Multi-select in the tree (spec 038 adds it; this spec uses a multi-pick list and works with or without spec 038).
- Static dependency analysis beyond the first `sap.ui.define` array of selected `.js` files and the `controllerName` and `fragmentName` attributes of selected XML views and fragments.

## Proposed Architecture

```text
fdm.previewSelected (extension.ts, command table) ──> selectFiles(c, row)       rowcommands.ts
   picks among c.preview.uploads (minus preload) with Ui.pickMany
   ──> run(c, "preview", { root, selection })                                   deployment.ts
         planStage ──> resolveBundle(x, review, arg)
                         └─ arg.selection ? prepareSelected(root, source, selection, refs) : prepare(...)
                                              build.ts ── isolate() in selection.ts (pure decisions + fs staging)
         reviewOf(... selection, generated ...) ; previewEnd stores the review
   Deploy button arg { root, review, selection } ──> run(c, "deploy", arg) ──> reviewMismatch incl. selection
```

`src/selection.ts` owns the decisions (`isolate()`: which bytes go into which path, or the refusal) and the staging (`stageTree()`). `src/build.ts` exports `prepareSelected(root, source, selected, opts)`, the name the review probe already calls; it stages, runs `prepare()` on the temporary root (pinned source), and returns the bundle with its own `verify()`.

## Alternatives Considered

1. **Filter the upload list and keep the full-tree preload.** Rejected: that is the leak this spec exists to prevent.
2. **Rebuild the preload by editing the existing bundle (replace module A's text inside SAP's preload).** Rejected: the preload format (`sap.ui.require.preload` with minified or raw content, `-dbg` variants, string escaping) is the UI5 tooling's business; patching it by hand is unverifiable and breaks with tooling changes.
3. **Use SAP's current file bytes as the reference for unselected files.** Rejected: the roadmap forbids executing code fetched from SAP in the build; SAP stores text with CRLF, so the bytes differ from the developer's; and a remote drift would be built in silently.
4. **Use `git stash` on the developer's working tree.** Rejected: it mutates the developer's workspace, can conflict, and loses unsaved editor state; the temporary tree changes nothing local.
5. **Place the temporary tree inside the project.** Rejected: the file watcher (`watchEdits`) and Git would see it; an interrupted run would leave it in the repository.

## Risks & Mitigations

- **Reference not found** (no Git, edits not committed, store off). Mitigation: a clear refusal naming the file and the way out; no guessing.
- **Git `HEAD` differs from the deployed version.** Mitigation: Git bytes are accepted only when their digest equals the baseline digest.
- **Hidden dependency** (A needs a new unselected C through a path the scan does not read: manifest routing targets, `sap.ui.require` calls at run time, string-built names). Mitigation: the scan covers `sap.ui.define` and the `controllerName`/`fragmentName` attributes of selected XML views and fragments; other references are a documented limitation; the build output is still a real build, so a missing module fails at runtime the same way it would after a partial commit. Listed in USER-GUIDE.
- **Tooling resolution from the temporary root.** Mitigation: `node_modules` is linked to the project's own folder (a junction on Windows), so the project's own `@ui5/cli` runs, as in `test/commands.test.cjs`'s `workspace()`.
- **Function length.** `planStage` is 150/150 and `prepare` 140/150. Mitigation: phase 0 extraction; `prepareSelected` calls `prepare()` unchanged.

## Open Decisions

- **D1. Git as a reference source.** Options: (a) accept `git show HEAD:<path>` when the digest matches (recommended; most developers commit before deploying, and the digest check makes it safe); (b) only the spec 039 store. The plan implements (a).
- **D2. Where the command lives.** Options: (a) `fdm.previewSelected` on the Upload group and on upload rows of Changes to Deploy, plus the Command Palette (recommended); (b) a mode in the existing Deploy wizard. (b) would add a branch to `modeOf()` and `modeChoices()`, both near the length limit, for a rarely used path. The plan implements (a).
- **D3. Spec 037's verdicts.** This spec requires them (FR-004). If spec 037 is not built first, FR-004 is implemented with the conflict expression of today's `plan()` (refuse when `remote[n] !== base[n]` for any unselected bundle-eligible path); marked "re-verify after spec 037".

## Source Traceability

Sources: **Review** = the 0.3.4 code review and development plan to 1.0 (job 050-D, milestone 0.5.0, engineering rules, verification table); **Plan** = the zero-rework execution plan (§1 guardrails and length budget, §4 module map for 0.5.0); **Scripts** = the additional review test scripts (Script 4 with the 050-D partial-bundle sentinel, Script 7). Status: Covered, Fixed (added or completed in this revision), Departs (with the reason), N/A.

| Source                                    | Item                                                                                                                              | Spec ref                                                 | Status  | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review 050-D, milestone 0.5.0             | Filtering B from the upload list still leaks B through a whole-tree preload; a selected deployment cannot leak an unselected edit | Problem Statement, US1, SC-001                           | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 1                       | First selectable mode: reproducible `webapp/` inputs                                                                              | FR-001                                                   | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 1, Plan §4              | Clean temporary project from trusted local tooling, verified reference inputs and selected edits                                  | FR-002, FR-003, phase 1                                  | Covered | The build runs through `prepare()`, which starts the project's UI5 CLI as a child process; nothing from the workspace loads into the host                                                                                                                                                                                                                                                                                                           |
| Review 050-D item 1                       | Exclude unselected local modifications and additions                                                                              | FR-002, US1 scenario 4                                   | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 1                       | Never execute code or build configuration fetched from SAP                                                                        | FR-003, FR-008                                           | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 1                       | Preserve exclusions                                                                                                               | FR-012, test                                             | Fixed   |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 1                       | Refuse unresolved dependencies, unknown reference bytes, unreviewed remote drift, build tasks whose inputs cannot be isolated     | US2, FR-001, FR-003, FR-004                              | Covered | XML `controllerName` and `fragmentName` now scanned too                                                                                                                                                                                                                                                                                                                                                                                             |
| Review 050-D item 2                       | Rebuild with `src/build.ts`; complete changed output set                                                                          | FR-005, phase 1                                          | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 2                       | Required generated artifacts added visibly, with reasons; preload last                                                            | FR-007, FR-006                                           | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 2, Plan §4              | `dist`, TypeScript and custom tasks: reviewed whole-build delta only                                                              | FR-001, FR-010                                           | Fixed   | TypeScript refusal was missing                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Review 050-D item 2                       | Never silently expand a selection                                                                                                 | FR-011, test                                             | Fixed   |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 3                       | Bind selection, expected before and after digests, sizes and generated reasons to the immutable review                            | FR-006, FR-013, phase 2                                  | Fixed   | `sizes` added; before and after are `Review.remote` and `Review.local` (`src/core.ts:Review`) from the staged files                                                                                                                                                                                                                                                                                                                                 |
| Review 050-D item 3                       | Expected end state = outputs overlaid on the reviewed remote inventory                                                            | FR-013, `deploy()` final check                           | Fixed   | SAP extras required unchanged                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Review 050-D item 3                       | Verification and baseline advancement never use the whole dirty tree                                                              | FR-005                                                   | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 3                       | Preserve unrelated history and unselected edits                                                                                   | FR-009, US1 scenario 3                                   | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 4, Plan §4              | Unique A and B markers; generated bytes equal a clean reference build of A plus old B                                             | US1 scenario 1, SC-001, phase 1 marker test              | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 4, Plan §4              | The new B marker is absent from every uploaded artifact                                                                           | US1 scenario 2, phase 2 commands test                    | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 4                       | B remains locally modified                                                                                                        | US1 scenario 3                                           | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 4                       | SAP extras survive                                                                                                                | FR-013, commands test                                    | Fixed   |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 4                       | A stale selection cannot write                                                                                                    | US3, phase 2 tests                                       | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review 050-D item 4                       | Block selection if the proof fails                                                                                                | US2, `verify()`                                          | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Plan §2 (035-B), Review engineering rules | A retry is pinned to its journal and never replans from another state                                                             | FR-014, test                                             | Fixed   | Draft let Continue Deployment replan from the dirty tree                                                                                                                                                                                                                                                                                                                                                                                            |
| Plan §4 (050-B)                           | Every row action validates the preview ID                                                                                         | FR-015                                                   | Fixed   |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Plan §1.2 rule 2                          | Build-reuse checks use raw SHA-256 and length                                                                                     | FR-016, test                                             | Fixed   | `verify()` used `digest()`                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Plan §1.2 rule 1                          | No workspace package loaded into the extension host                                                                               | FR-008, phase 1                                          | Covered | `ui5.yaml` read as text by `layoutRefusal`; spec 027's layout reader once merged                                                                                                                                                                                                                                                                                                                                                                    |
| Plan §1.1                                 | `planStage()` 150/150 and `prepare()` 140/150                                                                                     | Phase 0, `prepareSelected()` calls `prepare()` unchanged | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Review verification table                 | Planner: selection fixture, mutation counts, stale consent                                                                        | Phases 1 and 2                                           | Covered |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Spec 039 interface                        | The store's `get(scope, want)` with package and app check                                                                         | Phase 1 reference function                               | Fixed   | Draft called `get(want)`                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Review 10/10 table                        | Actionable failures: every refusal names what happened and the next action                                                        | US2 texts, FR-011                                        | Covered | Each refusal names the file and the way out (commit in Git, preview all changes, deploy all changes)                                                                                                                                                                                                                                                                                                                                                |
| Plan §1, Review engineering rules         | Every-job rules                                                                                                                   | Detailed Implementation Plan › Every-job guardrails      | Fixed   |                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Scripts, Script 7                         | `review-zero-rework-gate.cjs --assert` passes                                                                                     | Every-job guardrails                                     | Fixed   | `planStage` and `prepare` must not reach the hotspot list again                                                                                                                                                                                                                                                                                                                                                                                     |
| Scripts, Script 4                         | `review-build-isolation.cjs --assert` passes, including the 050-D.1 sentinel                                                      | SC-004, probe note, phase 1 test "the probe's scenario"  | Departs | The sentinel calls `prepareSelected(root, "webapp", ["Component.js"])` on a copy without `node_modules` and without a baseline. This design refuses that (no deployment record; the UI5 CLI is not resolvable), and the throw makes the probe exit 1, although its 035-E checks, which run first, still print PASS. The scenario is covered by the named test with `node_modules` linked and `{ base }`; the probe needs that change from its owner |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `src/selection.ts`
- `test/selection.test.cjs`

Modified:

- `src/build.ts` (new export `prepareSelected`; `prepare()` untouched)
- `src/core.ts` (`Review` type, `reviewMismatch()` unchanged in logic: it already compares every key; add the comparison rule for array keys)
- `src/flow.ts` (`reviewOf()` input and output, `Row.selection`, preload note in `planRows()`)
- `src/core.ts` also `deploy()` (final check of SAP extras for a selection plan) and `Journal`/`Entry` field `selection` (`src/deployment.ts`)
- `src/deployment.ts` (`Preview.uploads`, `resolveBundle()` selection branch (extraction per spec 025 when not yet done), `run()` passes `arg` to `resolveBundle`, `previewEnd()` button argument)
- `src/rowcommands.ts` (new `selectFiles()`)
- `src/local.ts` (`localEdit()`: a selection preview compares only the selected files)
- `src/ui.ts` (`Ui.pickMany`)
- `src/extension.ts` (adapter `pickMany`, command `fdm.previewSelected` in the row command table)
- `package.json` (command `fdm.previewSelected` "Preview Selected Files…", menus on `view == fdm2 && viewItem =~ /^file/` and the Upload group, `commandPalette`)
- `test/vscode-fake.cjs` (`window.showQuickPick` with `canPickMany` answers)
- `test/commands.test.cjs`, `test/core.test.cjs`, `test/flow.test.cjs`
- `USER-GUIDE.md`, `README.md` (feature list line), `CHANGELOG.md` (Unreleased), `ARCHITECTURE.md` (module table)

Check after editing `README.md` and `package.json`: `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` (run by `test/package.test.cjs`); if it fails, regenerate the hunk in the same commit.

### Phase 0 · Extraction

1. When spec 025 is merged, `resolveBundle(x, review)` exists; add a third parameter `arg: Row | undefined` (unused yet) and pass it from `planStage()`. When it is not, do spec 025's phase 1 extraction of `resolveBundle()` first, exactly as that spec defines it, then add the parameter.
2. `src/deployment.ts`: move the remote inventory block of `planStage()` (the `ui.progress({ title: live ? "Reading " + bsp ... }, ...)` statement that yields `remoteIndex`) into a top-level `async function inventoryOf(x: Pick<PlanIn, "c" | "live" | "bsp">, repo: RepositoryAdapter): Promise<Index>` with the identical body (behaviour-preserving).
3. `src/flow.ts` `planRows()` is 130 lines. This spec's edits to it rely on spec 037's phase 0 extraction of `fileRow()`; when spec 037 is not merged, do that step first, exactly as spec 037 defines it (behaviour-preserving, traces identical).
4. Gate green, traces byte-identical. Commit.

### Phase 1 · Isolation decisions (pure) and staging

`src/selection.ts`:

```ts
export type RefSource = "local" | "store" | "git";
export type Isolation =
  | {
      ok: true;
      tree: Map<string, { bytes: Buffer; from: RefSource | "selected" }>;
    }
  | { ok: false; reason: string };
export async function isolate(x: {
  local: Files; // snapshot(root).files, without the preload
  base: Index; // baseline digests (Base.index)
  remote: Index; // current SAP inventory of the preview
  selected: string[];
  ns: string; // app id with "/" (manifest sap.app.id)
  excluded: (n: string) => boolean; // fdm.config.json exclude rules and tool files (FR-012)
  reference: (
    n: string,
    want: string,
  ) => Promise<{ bytes: Buffer; from: RefSource } | undefined>;
}): Promise<Isolation>;
export async function stageTree(
  root: string,
  tree: Isolation & { ok: true },
): Promise<string>; // temp root path
export function defineDeps(js: string, ns: string): string[]; // BSP paths of same-namespace deps
export function xmlDeps(xml: string, ns: string): string[]; // controllerName / fragmentName of the app namespace
export function layoutRefusal(
  ui5yaml: string[],
  source: Source,
  ts: boolean, // tsconfig.json at the root or a .ts file under webapp/ (FR-010)
): string | undefined;
/** Paths the build changed beyond the selection and the preload (FR-011). */
export function expansion(
  files: Files,
  base: Index,
  selected: string[],
): string[];
```

`isolate()` rules, in order, each returning `{ ok: false, reason }` with the exact texts of User Story 2:

1. Every selected name passes `safe()`, is in `local`, is not `Component-preload.js`, and differs from `base` (else "Select changed or new files only.").
2. For every bundle-eligible path `n` (spec 037 `bundleEligible`) of `base ∪ remote` not selected: `remote[n] === base[n]` (verdict unchanged or local); otherwise the remote-change refusal naming `n`. Re-verify after spec 037: replace with `classify(base[n], local[n], remote[n])` and refuse on `remote`, `conflict`, `unknown`.
3. Tree: for each `n` in `base` except `Component-preload.js` (generated; the build makes it): selected → local bytes; else `reference(n, base[n])`, refuse when undefined (reason names `n`). For each selected `n` not in `base` (addition): local bytes. Unselected additions are skipped.
4. For each selected `.js`: `defineDeps(text, ns)`; for each selected `*.view.xml` and `*.fragment.xml`: `xmlDeps(text, ns)` (`controllerName` and `fragmentName` attribute values that start with `ns + "."`, mapped to `controller/…controller.js` and `…fragment.xml` paths). A dep that is a local file not in `base` and not selected refuses with "Cannot deploy a selection: <A> needs <C>, which is new and not selected."
5. Every selected path passes the exclusion rules of `fdm.config.json` (FR-012); an excluded one refuses with "Select changed or new files only."

`defineDeps`: find the first `sap.ui.define(` and the following `[`…`]` (bounded to 64 KiB of text), take string literals (`"…"` or `'…'`) that start with `ns + "/"`, map to `rest + ".js"`.

`layoutRefusal`: returns the dist/custom-task refusal text when the project is TypeScript (FR-010: `tsconfig.json` at the root or a `.ts` file under `webapp/`, passed in as `ts: boolean`), when `source === "dist"`, or when any given YAML text matches `/^\s*customTasks\s*:/m` or `/^\s*webapp\s*:\s*(?!["']?webapp["']?\s*$)/m` under `paths:`. When spec 027 is merged, `layoutRefusal` takes the result of its `layout(root)` (`src/ui5project.ts`) instead of YAML text and refuses when `source !== "webapp"`, when the layout's source folder is not `webapp`, or when it reports custom tasks or another rebuild reason; the patterns above are the fallback before spec 027 only.

`stageTree`: `fs.mkdtemp(join(tmpdir(), "fiori-sel-"))`; `webapp/` written from the tree (create folders, `writeFile` with `flag: "wx"`); copy `ui5.yaml`, `ui5-local.yaml`, `package.json`, `package-lock.json`, `npm-shrinkwrap.json`, `yarn.lock`, `pnpm-lock.yaml`, `fdm.config.json` when present as regular files (`lstat`, never follow links); `fs.symlink(join(root, "node_modules"), join(tmp, "node_modules"), process.platform === "win32" ? "junction" : "dir")`.

Reference function (in `src/build.ts` `prepareSelected`, passed to `isolate`):

1. Local file bytes when `digest(bytes) === want` → `local`.
2. `opts.store?.get(opts.scope, want, { pkg, app })` (spec 039's `ContentStore.get(scope, want)` with its package and application check; `opts.scope = scopeKey({ root, url, client, bsp, source })` of the target) when `digest === want` → `store`. Absent until spec 039: `opts.store` undefined.
3. `execFile("git", ["show", "HEAD:" + relToRepo], { cwd: root, timeout: 10000, maxBuffer: 16 * 1024 * 1024, encoding: "buffer" })` where `relToRepo` is `git rev-parse --show-prefix` + `webapp/` + `n` (prefix read once, same timeout); accepted when `digest === want` → `git`. Any git failure → undefined.

`src/build.ts`:

```ts
export async function prepareSelected(
  root: string,
  source: Source,
  selected: string[],
  opts: {
    base?: Index;
    remote?: Index;
    scope?: string;
    pkg?: string;
    app?: string;
    store?: {
      get(
        scope: string,
        d: string,
        o: { pkg?: string; app?: string },
      ): Promise<Buffer | undefined>;
    };
    signal?: AbortSignal;
  } = {},
);
```

- Refuse via `ensure()` with `layoutRefusal(...)` before anything else; refuse without `opts.base` ("…without a deployment record here.").
- `snapshot(root)` for `local` and `id`; `isolate(...)`; `ensure(r.ok, r.reason)`.
- `stageTree`, then `prepare(tmp, "webapp", true, opts.signal)`; in `finally` `fs.rm(tmp, { recursive: true, force: true })` after the bundle is returned (the bundle holds buffers, no paths).
- Return `{ ...bundle, selection: [...selected].sort(), verify }` where `verify` re-runs `isolate()` (no build) and compares every tree entry's raw `hash()` and byte length and the selected local files' raw hashes and lengths with the first run (`ensure(..., "Sources or tooling changed. Preview again.")`; FR-016).
- After the build: `expansion(bundle.files, opts.base, selected)` lists every path of `bundle.files` whose digest differs from `opts.base` and that is neither selected nor `Component-preload.js`; a non-empty list refuses with the FR-011 message naming the first path (no silent expansion).
- The `build` fingerprint returned is the one `prepare()` computed for the temporary root plus `hash(JSON.stringify(sorted selection))`.

Tests, `test/selection.test.cjs` (failing first: module and export missing):

- "isolate: unselected modified file gets its reference bytes; unselected addition is absent; selected addition present".
- "isolate: missing reference refuses and names the file".
- "isolate: remote drift on an unselected bundled file refuses; on an unselected png it does not".
- "isolate: selecting the preload, an unchanged file or a deleted file refuses".
- "defineDeps: same-namespace deps only, quotes of both kinds, bounded".
- "isolate: a selected controller depending on an unselected new module refuses".
- "layoutRefusal: dist, customTasks, custom webapp path, TypeScript".
- "xmlDeps: controllerName and fragmentName of the app namespace only"; "isolate: a selected view naming an unselected new controller refuses".
- "isolate: a selected excluded file refuses; the staged build keeps `exclude` and `preloadExclude`" (FR-012; the preload of a tree with an `preloadExclude` module lacks it, as in an ordinary build).
- "expansion: a changed output outside the selection and the preload is listed; selected paths and the preload are not" (FR-011; pure, on hand-built `Files` and `Index`).
- "prepareSelected: verify() notices a CRLF-only change of a reference file" (FR-016; same `digest()`, other raw hash).
- "prepareSelected: the probe's scenario" — the 050-D sentinel of `review-build-isolation.cjs` reproduced with the conditions this design needs: a copy of `test/freestyle` with `node_modules` linked, a baseline of the unmodified copy passed as `base`, `Component.js` appended with `MARKER_SELECTED_A`, a new unselected `ExtraUnselected.js` holding `MARKER_UNSELECTED_B`, selection `["Component.js"]`. Assert: the preload contains `MARKER_SELECTED_A` and not `MARKER_UNSELECTED_B`, and `files` has no `ExtraUnselected.js`.
- "prepareSelected: marker leak — real UI5 build" — copy `test/freestyle` to a temp workspace, link `node_modules` (as `workspace()` in `test/commands.test.cjs`), add `webapp/controller/A.controller.js` and `B.controller.js` (`sap.ui.define([], function () { return "MARKER_A_OLD"; });` and `..._B_OLD`), commit nothing; compute `base` = `digests()` of that tree; then write `MARKER_A_NEW` into A and `MARKER_B_NEW` into B; `reference` resolves from an in-memory map of the old bytes (store stub). Assert: preload includes `MARKER_A_NEW` and `MARKER_B_OLD`, excludes `MARKER_B_NEW` and `MARKER_A_OLD`; `files.get("controller/B.controller.js")` is the old bytes; `files` has no extra paths; a clean `prepare()` of a second copy containing A new and B old yields a byte-identical preload.
- "prepareSelected: git reference accepted only with the baseline digest" — temp Git repo (`git init`, commit old bytes), edit, select A: B comes from git; then amend the commit with other B bytes: refused.
- "prepareSelected: the temporary folder is gone after success, refusal and cancel".

### Phase 2 · Review binding and flow

`src/deployment.ts` `planStage()`: after `plan(...)`, `p.selection = bundle.selection` when the bundle came from `prepareSelected()` (`plan()`'s result type gains `selection?: string[]`, `undefined` otherwise), so `deploy()` and `newJournal()` see it.
`src/core.ts`: `Review` gains `selection: string[]`, `generated: Record<string, string>` and `sizes: Record<string, number>` (byte length of each uploaded path); `reviewMismatch()` compares `selection` like `upload` (JSON of the array), and `generated` and `sizes` by `JSON.stringify` of sorted entries. `deploy()` final check for a selection plan (`p.selection` set): every planned path as today, plus `end[n] === p.remote[n]` for every path of `p.remote` that is not in `p.next.index` (SAP extras unchanged; FR-013).
`src/flow.ts`: `reviewOf()` takes `selection: string[]` (default `[]`) and `generated` (`{ "Component-preload.js": "rebuilt from your selection" }` when the selection is non-empty and the preload is in `upload`, else `{}`). `Row` gains `selection?: string[]`. In `planRows()` the preload note is "generated · rebuilt from your selection" when `x.selection?.length`.
`src/deployment.ts`:

- `Preview` gains `uploads: string[]` (`p.upload` without the preload) set in `showPlan()`.
- `resolveBundle(x, review, arg, sel?: { base: Index | undefined; remote: Index })`: when `arg?.selection?.length`, `ensure(x.source === "webapp", "Selected files can only be deployed from source files with the standard UI5 build.")` and return the result of `prepareSelected(x.root, x.source, arg.selection, { base: sel?.base, remote: sel!.remote, store: x.c.content, signal })` inside the same build progress as today (spec 039's `Ctx.content` or `undefined`); otherwise the existing body.
- `planStage()` order: `const selecting = Boolean(arg?.selection?.length); let remoteIndex = selecting ? await inventoryOf(x, repo) : undefined; const bundle = await resolveBundle(x, review, arg, selecting ? { base: base?.index, remote: remoteIndex! } : undefined); remoteIndex ??= await inventoryOf(x, repo);`. For ordinary runs the order (build, then inventory) and every trace are unchanged; for a selection the inventory comes first because the isolation needs it.
- `reviewOf({... selection: arg?.selection ?? [] ...})` in `planStage()`.
- `previewEnd()`: the Deploy button argument becomes `{ label: "", root, review: id, selection: x.selection }` when non-empty; `planRows` Deploy row the same.
- `run()`: when `arg.selection` is present without `arg.review`, the run is forced to `Preview` mode (a selection is always previewed before it deploys). Exception: a pinned retry (`op === "retry"` with `arg.journal`, spec 024) is not forced to Preview. It takes `selection` from the journal entry, never from the argument. Like every retry it plans, checks spec 025's consent and asks for confirmation before writing (FR-014).
- `Entry` gains `selection?: string[]`, set by `newJournal()` from the plan. A pinned retry of such an entry (spec 024 resolves the entry before any prompt) passes `entry.selection` as `arg.selection` to `resolveBundle()`, so the retry rebuilds the selection; when the isolation now refuses, the retry stops with that message before `chooseWriter()` (FR-014).

`src/deployment.ts`: `Preview` gains `selection?: string[]` (set in `showPlan()` from `arg.selection`).
`src/local.ts` `localEdit()`: the check that brings back the preview's rows becomes `pv && planned && (pv.selection ? pv.selection.every((n) => files.get(n)?.equals(pv.files.get(n)!)) : sameFiles(files, pv.files, preloadName))`: an edit of an unselected file keeps the selection preview's rows and Deploy row (its reference bytes do not come from the working tree); an edit of a selected file marks it out of date as today. Test (failing first), `test/commands.test.cjs`: "selected files: an edit of an unselected file keeps the Deploy row; an edit of a selected file removes it".

`src/rowcommands.ts` `selectFiles(c, r?)`: requires `current(c, r)` (spec 038; before spec 038, `c.preview` for `r?.root`), refusing a stale row with spec 038's message (FR-015) and a missing preview with `outdated`; items = `c.preview.uploads`; `const chosen = await c.ui.pickMany(items, { title: "Choose the files to deploy" })`; empty or undefined → return; `await run(c, "preview", { label: "", root: c.preview.root, selection: chosen })`.
`src/ui.ts`: `pickMany<T>(items: readonly T[], o: { title: string }): PromiseLike<T[] | undefined>`.
`src/extension.ts`: adapter `pickMany` = `w.showQuickPick(items, { title, canPickMany: true, ignoreFocusOut: true })`; `"fdm.previewSelected": (r) => selectFiles(cx, r)` in `rowCommands`, added to `locking`.

Tests (failing first):

- `test/core.test.cjs` "reviewMismatch: another selection or generated reason is a mismatch".
- `test/flow.test.cjs` "reviewOf: selection and generated reason recorded; empty for ordinary previews".
- `test/commands.test.cjs` (Simulation with a real build, `workspace()` fixture plus A/B controllers, baseline from a first Full): "selected files: only A and the preload are written; no uploaded body contains B's new marker; B stays a local change" — reads `Simulator` bodies from workspace state to check bodies.
- `test/commands.test.cjs` "selected files: an edit of A after the selection preview refuses Deploy; an edit of B does not".
- `test/commands.test.cjs` "selected files: a tampered selection argument is refused".
- `test/commands.test.cjs` "selected files: build files mode refuses with the source-files message, nothing built".
- `test/commands.test.cjs` "selected files: a file only on SAP survives and the final verification requires it unchanged" (FR-013).
- `test/commands.test.cjs` "selected files: cancel after A; Continue Deployment rebuilds the selection and uploads no byte with B's new marker" (FR-014; asserts that the retry reaches its confirmation and writes, not a preview, and that a `selection` put into the retry argument by hand is ignored in favour of the journal's).
- `test/commands.test.cjs` "selected files: a row of an earlier preview is refused" (FR-015).
- `test/core.test.cjs` "reviewMismatch: other sizes are a mismatch".
- Existing golden traces must stay byte-identical (ordinary runs do not change order).

### Phase 3 · Docs

`USER-GUIDE.md` new section "Deploy selected files" (what is rebuilt, where old versions come from, refusals, limitation of XML view references); `README.md` feature line; `ARCHITECTURE.md` module table row `selection.ts | The temporary tree of a selection: reference bytes, refusals, staging`; `CHANGELOG.md` Unreleased.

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
  npm run build && node --test test/selection.test.cjs test/core.test.cjs test/flow.test.cjs test/commands.test.cjs
  bash factory/checks.sh
  node "$PROBES/review-zero-rework-gate.cjs" --assert
  node "$PROBES/review-build-isolation.cjs"   # diagnostic only: its 035-E checks must print PASS; the 050-D sentinel throws by design (see the probe note)
  ```

  The zero-rework gate must report 0 failures and no new hotspot warning for a function this job touched.

- **Handoff**: the roadmap's seven-part report (job and commit; outcome; files and decisions; criteria → tests → results; SAP mutations and local data; skipped checks and evidence still needed; risks and next job).

### Test Plan summary

| File                                       | Test                                                                                     | Asserts                                                                      |
| ------------------------------------------ | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `test/selection.test.cjs`                  | isolate rules (6 cases), defineDeps, xmlDeps, layoutRefusal incl. TypeScript, exclusions | phase 1 refusal texts and tree contents, FR-010, FR-012                      |
| `test/selection.test.cjs`                  | no silent expansion; raw-hash verify; the probe's scenario                               | FR-011, FR-016, SC-004                                                       |
| `test/selection.test.cjs`                  | marker leak, real UI5 build                                                              | preload has A new, B old, not B new; byte-identical to clean reference build |
| `test/selection.test.cjs`                  | git reference, temp folder cleanup                                                       | phase 1                                                                      |
| `test/core.test.cjs`, `test/flow.test.cjs` | review binding                                                                           | phase 2                                                                      |
| `test/commands.test.cjs`                   | selection deploy, stale edit, tampered argument, dist refusal                            | phase 2                                                                      |
| `test/commands.test.cjs`                   | SAP extras survive; pinned retry of a selection; stale row                               | FR-013 to FR-015                                                             |
| `test/core.test.cjs`                       | sizes bound in the review                                                                | FR-013                                                                       |

Probe note: `review-build-isolation.cjs` calls `prepareSelected(root, "webapp", ["Component.js"])` on a copy of `test/freestyle` without `node_modules` and without a baseline. With this design it is refused ("without a deployment record here", and the UI5 CLI is not resolvable from that copy). The refusal is thrown, and the probe's `run().catch` sets exit code 1, so after this job the whole probe exits 1 with or without `--assert`. Its 035-E checks run first and must still print PASS. The probe must link `node_modules` and pass `{ base }` (as the named test "prepareSelected: the probe's scenario" does); report this to the probe's owner rather than weakening the refusal.
