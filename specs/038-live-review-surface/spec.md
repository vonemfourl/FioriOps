# Feature Specification: Changes to Deploy as a live review surface

**Feature Branch**: `038-live-review-surface`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4, roadmap release 0.5.0, job 050-B: turn Changes to Deploy (`fdm2`) into the daily review surface, extending specs 003, 009 and 011. Every row action carries an opaque preview ID and is validated against the current preview and path membership, so a stale row never acts on a switched target. Native TreeView, QuickPick and diff editors only; existing command IDs kept.

## User Scenarios & Testing

### User Story 1 - A stale row never acts on another target (Priority: P1)

A developer previews `ZAPP` on connection DEV, client 100. They then preview the same folder against client 200 (or another BSP, or build files). A context menu or notification button that was opened on a row of the first preview (Compare with SAP, Open, Pull File from SAP, Pull All Conflicting Files) is clicked after the second preview. Today `rowFile()` (`src/diff.ts`) and `pullRows()` (`src/pull.ts`) check only that the row's folder and file name appear in the current preview, so the action runs against client 200. After this feature the action is refused with "This row belongs to an earlier comparison. Use the current rows in Changes to Deploy." and reads or writes nothing.

**Why this priority**: A pull from the wrong client writes another system's code into the project.

**Independent Test**: Command test in Simulation: preview, keep the row object, preview again with another BSP, invoke `fdm.pullFile` with the old row; assert zero local writes, zero reads of the simulated BSP and the refusal text.

**Acceptance Scenarios**:

1. **Given** a row of preview P1 and a current preview P2 of the same folder, **When** any row command runs with the P1 row, **Then** it is refused, nothing is read or written.
2. **Given** two folders that deploy to BSPs of the same name, **When** a row of folder 1 is used while folder 2's preview is current, **Then** it is refused.
3. **Given** a connection deleted, or edited to another URL or client, **When** a row of a preview of that connection is used, **Then** it is refused and the rows are replaced by "Comparison out of date · preview again".
4. **Given** `fdm.config.json` changed, or the deployment source changed, after a preview, **Then** the preview is marked out of date and its row actions are refused until Preview runs again.
5. **Given** a row of the current preview, **Then** every action works as today.

---

### User Story 2 - The view says what it compared and when (Priority: P2)

Changes to Deploy shows, in the view's own description and message area above the rows (not as rows), the target and the comparison: "DEV · client 100 · ZAPP · ZFIORI · source files" and "Compared with SAP at 14:32" (or "Compared with SAP at 14:32 · local edits since"), with a Refresh action in the view title that previews the same folder again. Groups follow spec 037: Conflicts, Remote changes, Upload, Kept on SAP, Unchanged. Every row has an accessible label that includes its group and note, so a screen reader reads "Main.controller.js, Upload, changed".

**Why this priority**: The developer can judge whether the rows still describe SAP, without guessing.

**Independent Test**: `test/surface.test.cjs` checks the heading texts; `test/commands.test.cjs` checks, through the fake tree view, that a local edit after a preview changes the comparison line and that Refresh previews the same folder.

**Acceptance Scenarios**:

1. **Given** a preview, **Then** the view's description is the target line and its message is the comparison line; the rows are unchanged.
2. **Given** a local edit after the preview, **Then** the comparison line reads "Compared with SAP at HH:MM · local edits since" and the plan rows stay, marked out of date (as spec 011 / `localEdit()` does today).
3. **Given** the preview failed (an error before rows were shown), **Then** the last successful comparison line stays and reads "Last comparison failed · preview again".
4. **Given** Refresh in the view title, **When** a preview is on screen, **Then** `fdm.preview` runs for that folder without asking for the application.

---

### User Story 3 - Review and pull several files at once (Priority: P3)

The developer selects three rows under Remote changes and Conflicts and chooses **Pull File from SAP**. One confirmation lists the three files (existing 20-file and 64 MiB limits); the existing checks for paths, collisions, unsaved editors and newer saves (spec 023) apply to each. A selection that contains a generated file, a build-files row or a tool file pulls the others and reports what was left out, as Pull All Conflicting Files does today. A single-row pull of a tool file is refused as today.

**Why this priority**: Convenience on top of P1 and P2.

**Independent Test**: Command test with three rows passed as the selection argument.

**Acceptance Scenarios**:

1. **Given** three pullable rows selected, **When** Pull runs, **Then** one confirmation lists the three and all three are written.
2. **Given** a selection with `Component-preload.js` and two pullable rows, **Then** the two are pulled and the confirmation says one file cannot be pulled (generated).
3. **Given** 21 selected rows, **Then** the pull is refused by the existing limit and nothing is written.
4. **Given** a selection where one row is stale, **Then** the whole pull is refused (User Story 1).

### Edge Cases

- **Late answer**: a comparison started for P1 whose read finishes after P2 was shown is discarded (the existing `c.preview !== pv` check after each `await` stays, and the preview ID is compared too).
- **Preview without uploads or blocked**: still gets an ID (the review record is stored only for deployable previews; the ID is not tied to it).
- **Local-edit rows** (`localRows()` in `src/flow.ts`, no SAP comparison): carry the ID of the preview they were derived from, or none when no preview exists; a row without an ID supports only Open (which reads nothing from SAP) and Preview.
- **The folder is removed from the workspace**: the preview is dropped and Changes to Deploy is emptied.
- **Two windows**: each has its own preview IDs in memory; nothing is shared.
- **File deleted on SAP after the preview**: Compare finds the remote side changed and shows the existing stale-preview message; Pull of that row reads nothing it can write (the existing "SAP no longer has" refusal of `collect()`); the next Preview lists it as a remote removal (spec 037).
- **Partial multi-select pull**: when one selected file fails its pre-rename check (spec 023), the earlier files stay written with their baseline entries advanced, the failed and later files are untouched on disk and in the baseline, and the message offers Preview Again.
- **Offline**: a Refresh that cannot reach SAP leaves the last rows and shows "Last comparison failed · preview again" (User Story 2, scenario 3); the rows stay marked out of date, and nothing is read until the next explicit Preview.
- **Multi-select and single click**: a click still runs the row's own command (Compare or Open); multi-select only changes what context-menu commands receive.

## Requirements

### Functional Requirements

- **FR-001**: Every preview shown in Changes to Deploy MUST get an opaque ID (`randomUUID()`), stored on the in-memory `Preview` record; every file and group row of that preview MUST carry it as `Row.preview`.
- **FR-002**: `fdm.diff`, `fdm.open`, `fdm.pullFile`, `fdm.pullConflicts` MUST refuse a row whose `preview` differs from the current preview's ID, in addition to the existing folder and membership checks; the refusal reads and writes nothing.
- **FR-003**: The current preview MUST be invalidated (dropped, rows replaced by an out-of-date row) when: its connection is deleted or edited; `fdm.config.json` or `ui5-deploy.yaml` of its folder changes; the remembered deployment source of its folder changes; its folder leaves the workspace.
- **FR-004**: Changes to Deploy MUST show the target line as the tree view's `description` and the comparison line as its `message`; no row is added for them.
- **FR-005**: The Changes to Deploy view MUST allow multi-select; Pull File from SAP MUST accept the selected rows and treat them as one pull under the existing limits and checks.
- **FR-006**: Every row MUST have an accessible label: its label, its group name and its note.
- **FR-007**: Existing command IDs, menus and `when` clauses MUST keep working; new menu entries are additive.
- **FR-008**: No SAP request is made by rendering, invalidating or refusing; only Preview, Compare and Pull read from SAP, as today.
- **FR-009**: Compare with SAP MUST label a missing side explicitly: the text diff's title reads "(SAP ↔ Not in project)" as today when the local file is missing, and "(Not on SAP ↔ Local)" when SAP has no such file. Today that side is an empty document with an ordinary title. Binary files keep today's summary (both sizes and SHA-256 values, "no file" for a missing side, Identical or Different).
- **FR-010**: The current preview MUST also be invalidated when the committed target of its folder changes to another BSP, connection or client, for example after a deployment of the same folder to another target. This requires spec 026, which separates the committed target from the wizard's tentative choice. At HEAD, `chooseApp()` writes `sel<root>` before confirmation (`src/deployment.ts`), so the hook is placed on spec 026's committed write; before spec 026 is merged, this FR is deferred.
- **FR-011**: A Compare or Pull whose SAP read finishes after a newer preview was shown MUST show, cache and write nothing. `diff()` and `pull()` in `src/rowcommands.ts` already return when `c.preview !== pv` after their reads; the new test pins that, and the ID check of FR-002 keeps it. Two previews of one window cannot overlap: deployment commands hold the window's `busy` lock (`src/extension.ts:activate()`), so the late answer is always a row command's.

### Key Entities

- **Preview ID**: opaque string, memory only, never persisted, never shown.
- **Comparison line**: time of the last successful preview (local clock, `HH:MM`), whether local edits happened since, whether the last attempt failed.

## Success Criteria

- **SC-001**: Each stale-row case of User Story 1 (another BSP, another client, another source, two folders with one BSP name, deleted connection, changed project file) has a command test with zero reads and zero writes.
- **SC-002**: No golden trace changes (the heading is not a row, and rows only gain fields the trace does not record).
- **SC-003**: `bash factory/checks.sh` passes after every phase.

## Assumptions

- VS Code passes `(clickedItem, selectedItems)` to context-menu commands of a tree view created with `canSelectMany: true` (public API since well before 1.96).
- One editor window holds one current preview (`Ctx.preview`), as today.
- Spec 037's groups exist; without spec 037, the heading and the stale-row protection still apply to today's groups.

## Problem Statement

Rows of Changes to Deploy carry `root` and `file`. The row commands check that the current preview has the same folder and lists the same name (`rowFile()`, `pullRows()`). A new preview of the same folder against another target, source or client lists most of the same names, so an old row (an open context menu, a notification button, a command invoked through the API) acts on the new target. The view also gives no hint of when it last compared with SAP, and its actions work on one file at a time.

## Goals & Non-Goals

**Goals**: stale rows can never act; the view states its target and comparison time; multi-select pull.

**Non-Goals**:

- A webview or custom dashboard (roadmap engineering rules exclude it).
- Automatic background comparison with SAP (spec 011 keeps local badges provisional; SAP is read on explicit command only).
- Deploy Selected (spec 040), merge (spec 039), the state groups themselves (spec 037), the shared status model (spec 026).
- File decorations in the Explorer (spec 011).

## Proposed Architecture

```text
showPlan (deployment.ts): id = randomUUID() (exists today) ──> Preview.id = id; planRows(... preview: id ...)
new src/surface.ts (headless):
  heading(x) -> { description, message }     target line + comparison line (Ui.heading)
  current(c, r) -> Preview | undefined       id + root + membership; refusal notice
  invalidate(c, why, match) -> void          drops preview, shows out-of-date row
rowcommands.ts diff/openLocal/pull/pullMany use current()
extension.ts: createTreeView("fdm2", { canSelectMany: true }); watchers for fdm.config.json and ui5-deploy.yaml;
              connections edits call invalidate(); row commands receive (row, selected[])
```

## Alternatives Considered

1. **Use the review ID of the Deploy button as the preview ID.** Rejected: a review record exists only for unblocked previews with uploads (`previewEnd()`), while conflict rows, which are the ones pulled, belong to blocked previews.
2. **Encode target identity (connection, client, BSP, source) in each row instead of an opaque ID.** Rejected: rows would carry identifiers that must then be compared field by field, and two previews of the same target at different times would still be confused; an opaque ID per preview is both smaller and stricter.
3. **Clear the tree on every target change and rely on that.** Rejected: VS Code keeps a context menu or a notification open after the tree changes, and commands can be invoked with a stored argument; the check must be in the command.
4. **Relative time ("12 minutes ago").** Rejected: it needs a timer that re-renders the tree; an absolute local time is exact and needs none.
5. **Persist preview IDs across restarts.** Rejected: a preview's files live in memory only; after a restart there is nothing for an old row to act on.

## Risks & Mitigations

- **`activate()` is 139/150 lines.** Mitigation: phase 0 extracts the row-command registration into `registerRowCommands()`.
- **Multi-select changes the arguments VS Code passes** (`(clicked, selected[])`). Mitigation: handlers accept both; a single-row call (palette, click, tests) passes only the first.
- **Gate patch drift.** `package.json` gains menu entries. Mitigation: run `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` after the change; if it fails, regenerate the patch hunk in the same commit.
- **Over-invalidation** (an unrelated `fdm.config.json` save drops the preview). Accepted: a preview is cheap to repeat and the out-of-date row says so.

## Open Decisions

- **D1. Invalidate on `ui5.yaml` changes too?** Spec 027 owns the build-input watcher. Recommended: this spec watches `fdm.config.json` and `ui5-deploy.yaml` only and calls the same `invalidate()` from spec 027's watcher once it exists (re-verify after spec 027).
- **D2. Header text for Simulation.** Recommended: "Simulation · ZAPP · $TMP · source files", no client.
- **D3. Generated group.** The roadmap's sketch lists `Component-preload.js` in its own group "Generated · rebuild required". This spec keeps it in the Upload group with its note "generated" (as `planRows()` does today), because a separate group changes every golden trace (SC-002) and hides the rule that the preload goes up last. Recommended: keep it; spec 040 adds the note "generated · rebuilt from your selection".

## Source Traceability

Sources: **Review** = the 0.3.4 code review and development plan to 1.0 (job 050-B with its view sketch, engineering rules, verification table); **Plan** = the zero-rework execution plan (§1 guardrails and length budget, §4 module map for 0.5.0); **Scripts** = the additional review test scripts (Scripts 1 and 7). Status: Covered, Fixed (added or completed in this revision), Departs (with the reason), N/A.

| Source                            | Item                                                                                                                              | Spec ref                                            | Status  | Note                                                                                                                                                        |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review 050-B                      | Extend specs 003, 009 and 011; reuse `fdm0` to `fdm3`; native TreeView, QuickPick and diff editors; keep command IDs              | Input, FR-007, Non-Goals                            | Covered |                                                                                                                                                             |
| Review 050-B, engineering rules   | No webview or custom dashboard duplicating native views                                                                           | Non-Goals                                           | Covered |                                                                                                                                                             |
| Review 050-B                      | Context-aware actions and accessible text labels in `package.json`                                                                | FR-006, FR-007, phase 3                             | Covered |                                                                                                                                                             |
| Review 050-B sketch               | Target line "system · client · BSP · package · source"                                                                            | US2, FR-004                                         | Covered |                                                                                                                                                             |
| Review 050-B sketch               | "Compared 12 minutes ago · local edits since"                                                                                     | US2, FR-004                                         | Departs | Absolute local time (Alternatives 4): a relative time needs a timer that re-renders the tree, and `src/extension.ts` `View` renders on events only          |
| Review 050-B sketch               | Groups Local, Remote, Conflicts, Unchanged                                                                                        | US2 (spec 037 groups)                               | Covered |                                                                                                                                                             |
| Review 050-B sketch               | Group "Generated · rebuild required"                                                                                              | D3                                                  | Departs | The preload stays in Upload with its "generated" note (`src/flow.ts:planRows()`); a separate group changes every golden trace and hides preload-last        |
| Review 050-B sketch               | Refresh, Review changes, Pull selected; Deploy selected disabled while a conflict exists                                          | US2 scenario 4, US3, Non-Goals                      | Covered | Review changes is the existing Compare per row; Deploy selected is spec 040                                                                                 |
| Review 050-B item 1               | Extend the debounced `watchEdits()` and `localEdit()`; a local badge is provisional                                               | US2 scenario 2, phase 3 (`localEdit()`)             | Covered |                                                                                                                                                             |
| Review 050-B item 1               | Invalidate on configuration, source mode, connection, client, root or BSP change                                                  | FR-003, FR-010                                      | Fixed   | BSP or target change without a new preview was missing; the hook needs spec 026's committed target                                                          |
| Review 050-B item 1               | Refresh SAP on explicit command and before deployment                                                                             | US2 scenario 4, FR-008                              | Covered | Deploy re-plans and checks the review as today                                                                                                              |
| Review 050-B item 1               | Show the last successful comparison time and the offline or stale state                                                           | US2 scenarios 1 to 3, edge case "Offline"           | Fixed   | Offline case named                                                                                                                                          |
| Review 050-B item 1               | Ignore late responses for earlier previews                                                                                        | Edge case "Late answer", FR-011, test               | Fixed   | Draft had no test                                                                                                                                           |
| Review 050-B item 2, Plan §4      | Bind row actions to an opaque preview ID and validated path membership                                                            | FR-001, FR-002, phase 1                             | Covered |                                                                                                                                                             |
| Review 050-B item 2               | Reuse `src/diff.ts` and `src/pull.ts`                                                                                             | Proposed Architecture                               | Covered |                                                                                                                                                             |
| Review 050-B item 2               | Text side by side; binary sizes and hashes; explicit missing-side labels                                                          | FR-009                                              | Fixed   | Binary summary exists (`src/diff.ts:compare()`); the text title lacked "Not on SAP"                                                                         |
| Review 050-B item 2               | Multi-select with the 20-file and 64 MiB limits                                                                                   | FR-005, phase 4 tests                               | Fixed   | 64 MiB test added                                                                                                                                           |
| Review 050-B item 2               | Generated and `dist` pulls disabled; tool-file skip report for batches; refuse individual unsafe pulls                            | US3 scenario 2, `canPull`                           | Covered |                                                                                                                                                             |
| Review 050-B item 2               | Keep path, collision and dirty-buffer checks                                                                                      | US3 (spec 023 checks)                               | Covered |                                                                                                                                                             |
| Review 050-B item 3               | Tests: two roots sharing a BSP name; same system, different clients; profile deletion; switch to build output; stale menu actions | SC-001, phases 1 and 2                              | Covered |                                                                                                                                                             |
| Review 050-B item 3               | Tests: late refresh, remote deletion, partial pull                                                                                | Phases 1, 2 and 4 tests                             | Fixed   |                                                                                                                                                             |
| Review 050-B item 3               | Never let a stale row operate on a new target                                                                                     | US1, SC-001                                         | Covered |                                                                                                                                                             |
| Plan §1.1                         | `activate()` 139/150: extract registration first                                                                                  | Phase 0                                             | Covered |                                                                                                                                                             |
| Plan §1.1                         | `pull()` budget                                                                                                                   | Phase 4 (`pullNames()`)                             | Fixed   | `pull()` is 115 lines at HEAD after job 023                                                                                                                 |
| Plan §1.1                         | `planRows()` 130/150                                                                                                              | Phase 0 (spec 037's extraction)                     | Covered |                                                                                                                                                             |
| Review engineering rules          | No SAP request from rendering, invalidating or refusing                                                                           | FR-008                                              | Covered |                                                                                                                                                             |
| Plan §1.2 rule 3                  | `package.json` menu changes: patch check in the same commit                                                                       | Risks, phase 5                                      | Covered |                                                                                                                                                             |
| Plan §1.2 rule 7                  | Golden traces unchanged                                                                                                           | SC-002                                              | Covered | `test/trace.cjs` records no row `args`, so the preview ID never reaches a trace                                                                             |
| Review 10/10 table                | Actionable failures: every refusal names what happened and the next action                                                        | `STALE_ROW`, out-of-date row "… · preview again"    | Covered |                                                                                                                                                             |
| Plan §1, Review engineering rules | Every-job rules                                                                                                                   | Detailed Implementation Plan › Every-job guardrails | Fixed   |                                                                                                                                                             |
| Scripts, Script 7                 | `review-zero-rework-gate.cjs --assert` passes                                                                                     | Every-job guardrails                                | Fixed   | `activate` leaves the hotspot list after phase 0                                                                                                            |
| Scripts, Script 1                 | `review-pull-matrix.cjs --assert` still passes after the ID check                                                                 | Every-job guardrails                                | Fixed   | The probe takes its rows from the rendered tree, so they carry the ID; a probe or test that builds a row by hand without `preview` gets "Run Preview again" |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `src/surface.ts`
- `test/surface.test.cjs`

Modified:

- `src/deployment.ts` (`Preview.id`, `Preview.canon`, `showPlan()` passes the id and sets the heading; `run()` marks a failed comparison; `replace()` exported as `dropPreview`)
- `src/flow.ts` (`Row.preview`, `Row.aria`; `planRows()` and `localRows()` stamp rows)
- `src/diff.ts` (`rowFile()` takes the id)
- `src/pull.ts` (`pullRows()` takes the id; new `pullMany()` selection helper)
- `src/rowcommands.ts` (`diff`, `openLocal`, `pull` use `current()`; selected rows)
- `src/local.ts` (`localEdit()` updates the heading to "local edits since")
- `src/ui.ts` (`Ui.heading`)
- `src/connections.ts` (calls `invalidate()` after delete and edit)
- `src/extension.ts` (`registerRowCommands()` extraction, `createTreeView` for `fdm2`, accessibility, watchers, `fdm.refreshChanges`)
- `package.json` (command `fdm.refreshChanges` "Refresh Changes" with icon `$(refresh)`, `view/title` entry for `fdm2`, `commandPalette` hide)
- `test/vscode-fake.cjs` (`window.createTreeView`)
- `test/commands.test.cjs`, `test/live.test.cjs`, `test/flow.test.cjs`, `test/diff.test.cjs`, `test/pull.test.cjs`, `test/names.test.cjs`
- `USER-GUIDE.md`, `CHANGELOG.md` (Unreleased), `ARCHITECTURE.md` (module table, "State" memory row)

### Phase 0 · Extraction

1. `src/extension.ts`: move the block from `const open = (r?: Row) => openLocal(cx, r);` to the end of the `for (const [command, action] of Object.entries(rowCommands))` loop into `function registerRowCommands(ctx, cx, edits, refresh, fail, busy: { get(): boolean; set(b: boolean): void })`; `activate()` calls it. The `busy` flag becomes a small object shared by both registrations.
2. Gate green, traces identical. Commit.

- `src/flow.ts` `planRows()` is 130 lines. This spec's edits to it rely on spec 037's phase 0 extraction of `fileRow()`; when spec 037 is not merged, do that step first, exactly as spec 037 defines it (behaviour-preserving, traces identical).

### Phase 1 · Preview ID and stale-row refusal

`src/deployment.ts`: `Preview` gains `id: string`. In `showPlan()` the existing `const id = randomUUID();` is passed to `replace(x.c, { ...pulls, id, ... })` and to `planRows({ ..., preview: id })`.

`src/flow.ts`: `Row` gains `preview?: string` and `aria?: string`. `planRows()` takes `preview: string` and sets `preview` on every row built by the file builder and on group rows that carry `context`. `localRows()` takes `preview?: string` and sets it on file rows when given.

`src/diff.ts` `rowFile(pv, r)`: additionally requires `(r as { preview?: unknown }).preview === pv.id` (`Previewed` gains `id: string`).
`src/pull.ts` `pullRows(pv, r, all)`: same requirement (`Pullable` gains `id: string`).

Existing unit fixtures that build preview records and rows by hand (`test/diff.test.cjs` `rowFile` cases, `test/pull.test.cjs` and `test/names.test.cjs` `pullRows` cases) gain `id: "p1"` on the record and `preview: "p1"` on every row they pass; their assertions stay as they are. Command tests take rows from the rendered tree, which carry the id.

`src/surface.ts`:

```ts
export const STALE_ROW =
  "This row belongs to an earlier comparison. Use the current rows in Changes to Deploy.";
export function current(c: Ctx, r: unknown): Preview | undefined; // c.preview when id, root match; else undefined
export function refuseStale(c: Ctx): void; // c.ui.notify("warn", STALE_ROW)
```

`src/rowcommands.ts`: `diff()`, `openLocal()` and `pull()` call `current(c, r)` first; when undefined and `r` has a `preview` field, `refuseStale(c)` and return; when undefined without that field keep today's `outdated(c)`. After each `await`, keep the `c.preview !== pv` check.

Tests (failing first):

- `test/diff.test.cjs` "rowFile: a row of another preview id is refused even with the same root and name".
- `test/commands.test.cjs` "Compare of a file that SAP does not have labels the missing side" (FR-009; title contains "Not on SAP ↔ Local").
- `test/pull.test.cjs` "pullRows: a row of another preview id is refused".
- `test/commands.test.cjs` "a row of an earlier preview of another BSP cannot pull or compare" — Simulation; keep the row from `ed.views[2]`, preview BSP `ZREVIEW2` for the same folder, run `fdm.pullFile` and `fdm.diff` with the old row; assert `STALE_ROW`, no file changed (compare `fs.readFileSync` before and after), no new `ed.executed` diff.
- `test/commands.test.cjs` "two folders with the same BSP name: a row of one does not act on the other" — two workspaces in one editor (`workspace()` twice), same BSP, preview both in turn.
- `test/commands.test.cjs` "a Compare whose SAP read finishes after a new preview shows and caches nothing" (FR-011; a `Simulator` subclass holds the body read of the Compare until a second preview of another BSP has shown its rows; afterwards no diff was opened and the `fdm-sap` cache is empty).
- `test/live.test.cjs` "a row of a preview of client 100 is refused after a preview of client 200" — one `serve()` loopback server and two saved profiles `c1` (client 100) and `c2` (client 200) with the same URL; the fake ignores `sap-client`, so both previews list the same names and only the id check can refuse; assert no `GET` in `seen` after the refused command.

### Phase 2 · Invalidation

`src/surface.ts`:

```ts
export function invalidate(
  c: Ctx,
  why: string,
  match: (p: Preview) => boolean,
): void;
```

When `c.preview && match(c.preview)`: `forgetPreview(c, canon)` is not possible without the canonical path, so the `Preview` record gains `canon: string` (set in `showPlan()` from `x.canon`); `invalidate` calls `forgetPreview(c, c.preview.canon)`, sets `c.preview` through `replace(c, undefined)` (export `replace` from `src/deployment.ts` as `dropPreview`), `c.planned = undefined`, and `c.ui.changes([{ label: "Comparison out of date", description: why + " · preview again", icon: "warning", command: "fdm.preview", args: [{ label: "", root }] }])`.

Callers:

- `src/connections.ts` `forget()` (called on delete and on an edit, which gives the connection a new id): replace `if (c.preview?.conn === conn) c.preview = undefined;` with `invalidate(c, "connection changed or removed", (p) => p.conn === conn);`. The rest of `forget()` (cache, reviews, comparisons) is unchanged.
- `src/extension.ts`: a `createFileSystemWatcher("**/{fdm.config.json,ui5-deploy.yaml}")`; on create/change/delete of a file whose folder is `c.preview.root`: `invalidate(cx, "project settings changed", ...)`. Not while busy: queued like `watchEdits()` edits (reuse its `busy()` check; apply on `flush`).
- `src/deployment.ts`: where `state.update("src" + k, source)` stores a new source different from `c.preview.source` for the same root: invalidate with "deployment source changed".
- Workspace folders: `v.workspace.onDidChangeWorkspaceFolders`: when the preview's root is no longer under a folder, invalidate and show no rows.
- `src/deployment.ts` (after spec 026 only): where spec 026 stores the committed target of a root, when the stored connection, client or BSP differs from `c.preview`'s for the same root: invalidate with "target changed" (FR-010). Without spec 026 this caller is not added, because `sel<root>` is also written by a cancelled wizard.

Tests (failing first), `test/commands.test.cjs`:

- "deleting the connection of the preview on screen makes its rows refuse and shows the out-of-date row".
- "a change of fdm.config.json after a preview makes its rows refuse" (write the file, `await api.edits()`).
- "switching to build files makes the source-files preview's rows refuse".
- "a deployment of the folder to another BSP makes the earlier preview's rows refuse" (FR-010; after spec 026).
- "a file deleted on SAP after the preview: Compare reports the stale preview, Pull writes nothing".

### Phase 3 · Heading and accessibility

`src/surface.ts`:

```ts
export function heading(x: {
  system: string;
  client?: string;
  bsp: string;
  pkg: string;
  source: Source;
  at: number;
  edited: boolean;
  failed: boolean;
}): { description: string; message: string };
```

`description` = `[system, client && "client " + client, bsp, pkg, SOURCES[source].short].filter(Boolean).join(" · ")`. `message` = `failed ? "Last comparison failed · preview again" : "Compared with SAP at " + time + (edited ? " · local edits since" : "")`, where `time = new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })`. Simulation: `system = "Simulation"`, no client.

`src/ui.ts`: `heading(h: { description: string; message: string } | undefined): void` (undefined clears both).
`src/extension.ts`: the adapter sets `tree.description` and `tree.message` of the `fdm2` tree view (phase 4 creates it with `createTreeView`; phase 3 moves that one call forward: `fdm2` is created with `w.createTreeView("fdm2", { treeDataProvider: view })` here and gains `canSelectMany` in phase 4).
`src/deployment.ts`: `Preview` gains `head: Parameters<typeof heading>[0]`. `showPlan()` builds it (`at: Date.now()`, `edited: false`, `failed: false`) and calls `ui.heading(heading(head))` after `ui.changes(rows)`; `c.planned` is unchanged (rows only, so `localEdit()`'s `planned.rows.slice(1)` keeps working). `run()`: wrap the `planStage(...)` call in `try { ... } catch (e) { if (c.preview?.root === root) ui.heading(heading({ ...c.preview.head, failed: true })); throw e; }`. `dropPreview()`/`invalidate()` call `ui.heading(undefined)`.
`src/local.ts` `localEdit()`: when `pv` exists and the rows shown are not the planned rows unchanged, `ui.heading(heading({ ...pv.head, edited: true }))`; when the planned rows are shown again (files back to the preview), `ui.heading(heading(pv.head))`.
`src/rowcommands.ts` `diff()`: the title's left part becomes `"Not on SAP ↔ "` (Simulation: `"Not on simulated SAP ↔ "`) when `Object.hasOwn(pv.index, name)` is false and nothing was read; otherwise unchanged (FR-009).
`src/flow.ts`: every row built by `planRows()` and `localRows()` gets `aria = [label, group, note].filter(Boolean).join(", ")` where `group` is the group label without the count.
`src/extension.ts` `View.getTreeItem()`: `item.accessibilityInformation = { label: r.aria ?? [r.label, r.description].filter(Boolean).join(", ") }`.
`package.json`: command `fdm.refreshChanges` ("Refresh Changes", icon `$(refresh)`), `view/title` entry `{ command: "fdm.refreshChanges", when: "view == fdm2", group: "navigation" }`, hidden in `commandPalette`. Registered in the `rowCommands` table of `registerRowCommands()` (not locking, so the guard "every contributed command is handled" in `test/commands.test.cjs` covers it): `async () => { const root = cx.preview?.root ?? cx.planned?.root; await v.commands.executeCommand("fdm.preview", root ? { label: "", root } : undefined); }`.
`test/vscode-fake.cjs`: `window.createTreeView(id, { treeDataProvider })` stores the provider in `trees[id]` (as `registerTreeDataProvider` does) and returns an object `{ dispose() {}, selection: [], description: undefined, message: undefined }` kept in a new `treeViews` map exported on the editor object (`ed.treeViews`).

Tests (failing first):

- `test/surface.test.cjs` "heading: live, Simulation, failed and edited variants".
- `test/flow.test.cjs` "planRows: every row has an accessible label with its group".
- `test/commands.test.cjs` "after a preview the view names the target and the comparison; an edit marks local edits since" (reads `ed.treeViews.fdm2.description` and `.message`; matches the time with `/\d{1,2}:\d{2}/`).
- `test/commands.test.cjs` "Refresh Changes previews the folder on screen without asking for the application".
- Traces: unchanged (the heading is not part of `trace()`); any trace change is a defect.

### Phase 4 · Multi-select pull

`src/extension.ts`: the `fdm2` tree view created in phase 3 gains `canSelectMany: true, showCollapseAll: true`; other views keep `registerTreeDataProvider`. Row command handlers become `(arg?: Row, selected?: Row[]) => action(arg, selected)`.
`src/pull.ts`: `export function pullMany(pv: Pullable | undefined, rows: unknown[])` returns `{ names, left }` where every row must pass the id and root check (else `undefined`, the whole pull is stale), `names` are rows with `canPull`, `left` counts generated, build-files and tool-file rows.
`src/rowcommands.ts` `pull(c, all, r, selected?)`: when `selected?.length > 1`, use `pullMany`; reuse `collect()` (enforces `MAX_PULL_FILES` and `MAX_PULL_BYTES`), `detail()` with `left`, `write()`, `advance()` exactly as the conflicts path does. `pull()` is 115 lines at HEAD: the choice of names (`pullRows()` or `pullMany()`, and the stale refusal) goes into a new helper `pullNames(c, all, r, selected)` in `src/rowcommands.ts`, so `pull()` does not grow.

Tests (failing first):

- `test/pull.test.cjs` "pullMany: stale row refuses all; generated and tool rows are counted as left".
- `test/commands.test.cjs` "pull of three selected rows: one confirmation, three files written".
- `test/commands.test.cjs` "pull of 21 selected rows is refused by the limit; nothing written".
- `test/commands.test.cjs` "pull of selected rows over 64 MiB in total is refused; nothing written" (a `Simulator` body cap raised in the test, or `collect()` with three files of 22 MiB).
- `test/commands.test.cjs` "partial multi-select pull: file 2 saved locally during the confirmation; file 1 written with its baseline advanced, files 2 and 3 untouched".

### Phase 5 · Docs

`USER-GUIDE.md` (Changes to Deploy: target and comparison lines, Refresh, out-of-date rows, multi-select pull), `ARCHITECTURE.md` (module table row `surface.ts`; State table "Memory only" adds preview IDs), `CHANGELOG.md` Unreleased. Run `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch`.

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
  npm run build && node --test test/surface.test.cjs test/diff.test.cjs test/pull.test.cjs test/flow.test.cjs test/commands.test.cjs test/live.test.cjs
  bash factory/checks.sh
  node "$PROBES/review-zero-rework-gate.cjs" --assert
  node "$PROBES/review-pull-matrix.cjs" --assert
  ```

  The zero-rework gate must report 0 failures and no new hotspot warning for a function this job touched.

- **Handoff**: the roadmap's seven-part report (job and commit; outcome; files and decisions; criteria → tests → results; SAP mutations and local data; skipped checks and evidence still needed; risks and next job).

### Test Plan summary

| File                                           | Test                                                                                     | Asserts                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------- |
| `test/diff.test.cjs`, `test/pull.test.cjs`     | id check in `rowFile`, `pullRows`, `pullMany`                                            | stale rows refused                 |
| `test/commands.test.cjs`, `test/live.test.cjs` | other BSP, two folders, other client                                                     | zero reads and writes, `STALE_ROW` |
| `test/commands.test.cjs`                       | connection deleted, config changed, source switched, target changed, file deleted on SAP | invalidation, FR-010               |
| `test/commands.test.cjs`                       | late Compare read discarded; missing side labelled                                       | FR-011, FR-009                     |
| `test/surface.test.cjs`, `test/flow.test.cjs`  | heading, accessibility                                                                   | phase 3                            |
| `test/commands.test.cjs`                       | heading after preview and edit; Refresh                                                  | phase 3                            |
| `test/commands.test.cjs`, `test/pull.test.cjs` | multi-select pull, 20-file and 64 MiB limits, partial pull                               | phase 4                            |
