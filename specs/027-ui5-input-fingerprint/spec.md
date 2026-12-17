# Feature Specification: A preview's build is reused only when every UI5 input is covered

**Feature Branch**: `027-ui5-input-fingerprint`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4 (finding R10, job 035-E): with build files (`dist`), a project whose `ui5.yaml` sets `resources.configuration.paths.webapp: ui` deploys stale output. After a preview, an edit of `ui/i18n/i18n.properties` passes the preview build's `verify()`, Deploy from the preview builds nothing and uploads the preview's old bytes, and the run is marked Verified. `sources()` and the fingerprint (`inputs()` inside `prepare()` in `src/build.ts`) read `webapp/` and a fixed list of root files; `projects()` and `watchEdits()` in `src/extension.ts` watch `webapp/` only. Custom build tasks and a `tsconfig.json` that `extends` another file are not covered either.

## Problem Statement

Since 0.3.4 the Deploy button of a preview reuses that preview's build when `verify()` finds the sources and build inputs unchanged (`planStage()` in `src/deployment.ts`, CHANGELOG 0.3.4 "Deploy from a preview does not build again"). `verify()` only knows `webapp/` and these root files: `ui5.yaml`, `ui5-local.yaml`, `tsconfig.json` (build files only), `fdm.config.json`, `package.json` and the lockfiles. The UI5 build reads more than that:

- the folder named by `resources.configuration.paths.webapp` in `ui5.yaml`, which need not be `webapp/`;
- whatever a custom build task (`builder.customTasks`) reads, anywhere;
- every file a `tsconfig.json` `extends`, and other `tsconfig*.json` files.

When one of those changes after the preview, the reused build is stale, the review check (`reviewMismatch()`) compares the stale build with itself and passes, and the old bytes are uploaded and verified against themselves. The Changes to Deploy view does not notice the edit either, because the watcher listens to `webapp/` only. The reviewer reproduced this with the real UI5 CLI.

## Goals

- A preview's build is reused only when FioriOps can name every input of that build. Otherwise Deploy from the preview builds again, and the existing review check refuses a changed result with the existing "The deployment plan changed" warning and zero SAP writes.
- The source folder that `ui5.yaml` names is read, fingerprinted and watched for build files, and it must lie inside the project.
- `ui5.yaml` and `tsconfig.json` are read as text by built-in code. No module of the project (`js-yaml`, `@ui5/*`, a task) is loaded into the extension host (SA-07).
- Projects with the standard layout keep the single build from Preview to Deploy, and their build fingerprint stays the same value as in 0.3.4.

## Non-Goals

- Deploying source files (`webapp` mode) from a folder other than `webapp/`. `snapshot()`, `local.ts`, Pull, the Open action of a row (`root + "/webapp/" + n` in `planRows()`) and Import all assume `webapp/`. Such a project is refused in source-files mode with a message that points to build files (Open Decision 1).
- Listing applications whose `manifest.json` exists only in the other source folder. `projects()` keeps finding applications by `webapp/manifest.json` (Open Decision 2).
- Proving what a custom task reads. FioriOps does not try; such a project always builds again.
- Closing the window between the build and the confirmation for inputs FioriOps cannot name (see Risks).

## User Scenarios & Testing

### User Story 1 - An edit in the configured source folder is never deployed stale (Priority: P1)

A developer's `ui5.yaml` sets `resources.configuration.paths.webapp: ui`. The application deploys build files. The developer previews, edits `ui/i18n/i18n.properties`, then clicks the preview's Deploy button.

**Why this priority**: This is the reproduced data-integrity defect: a run marked Verified uploaded bytes that do not match the project.

**Independent Test**: In the test editor with Simulation, preview such a project, edit the file, click Deploy, and count builds, warnings and history entries.

**Acceptance Scenarios**:

1. **Given** a preview of a `dist` project whose source folder is `ui/`, **When** `ui/i18n/i18n.properties` is edited and the Deploy button of the preview is clicked, **Then** the application is built again, the warning "The deployment plan changed. Review the files again." is shown, nothing is written to SAP and no history entry is added.
2. **Given** the same project and no edit, **When** Deploy is clicked, **Then** the preview's build is used (no second build) and the run is Verified.
3. **Given** the same project, **When** `ui/i18n/i18n.properties` is saved, **Then** Changes to Deploy shows "Local files changed since this preview" within the watcher's pause, as it does for `webapp/`.

### User Story 2 - Inputs FioriOps cannot name make Deploy build again (Priority: P1)

A project has a custom build task, a `tsconfig.json` that extends another file, a `ui5-workspace.yaml`, or a `ui5.yaml` that the built-in reader does not read (several documents, anchors, tags). Deploy from the preview builds again and compares.

**Why this priority**: Same defect for inputs that no fingerprint can list.

**Independent Test**: A `dist` project with a custom task that copies a root-level `stamp.txt` into the output: preview, deploy without change, then preview, change `stamp.txt`, deploy.

**Acceptance Scenarios**:

1. **Given** a preview of such a project and no change, **When** Deploy is clicked, **Then** the application is built once more and the run is Verified.
2. **Given** a preview and a change to a file only the custom task reads, **When** Deploy is clicked, **Then** the build runs, the plan differs and the deployment is refused with "The deployment plan changed" and zero writes.
3. **Given** such a preview, **Then** the log says that Deploy from this preview builds again and why, in one fixed sentence.

### User Story 3 - A source folder outside the project is refused (Priority: P2)

`ui5.yaml` names `../outside`, an absolute path, a folder that does not exist, or a link.

**Acceptance Scenarios**:

1. **Given** any of these, **When** Preview runs, **Then** it stops before the build with "ui5.yaml: resources.configuration.paths.webapp must name an existing folder inside the project, reached without links." and nothing is read from that folder.
2. **Given** source files (`webapp` mode) and a source folder other than `webapp/`, **When** Preview runs, **Then** it stops with "The UI5 sources of this project are not in webapp/ (see resources.configuration.paths.webapp in ui5.yaml). Choose Build files (output of ui5 build) instead of source files."

### Edge Cases

- `paths.webapp: webapp`, `./webapp` or `webapp/`: the standard layout; nothing changes.
- A CRLF-only or same-length edit of a source file: `verify()` compares raw SHA-256 and byte length (`hash(bytes)`), so it fails and Deploy builds again. Before, `digests()` normalised CRLF and missed it.
- A `ui5.yaml` with two documents (the usual way to define a custom task in the same file) is outside the built-in reader's subset: untrusted, so Deploy builds again. This is the safe result, not an error.
- A `tsconfig.json` with comments, trailing commas, an array `extends`, a package name in `extends`, a cycle or deep chains: FioriOps does not parse it. Any occurrence of the text `"extends"` makes the build untrusted. A `tsconfig.json` larger than 64 KiB, a link or an unreadable one is untrusted too.
- Other `tsconfig*.json` files at the project root (for example `tsconfig.base.json`) are part of the fingerprint for build files, so an edit to them fails `verify()` even without `extends`.
- Windows: the inside-the-project check compares real paths, so `paths.webapp: UI` for a folder named `ui` is refused (the real path differs in case). The message names the rule, not the value.
- `node_modules` is a link in the test fixtures and in some real projects; the real-path rule applies only to the source folder, never to `node_modules`.
- The watcher learns the source folders at start and whenever a `ui5.yaml` is created, changed or deleted. A folder named in a `ui5.yaml` the reader cannot read is not watched; the preview still builds and compares.
- An edit to a file only a custom task reads is not shown in Changes to Deploy. The preview and Deploy still build and compare.
- A `ui5.yaml` the reader cannot read gives no source folder: build files are fingerprinted from `webapp/` but never reused, and source-files mode is not refused, because the folder is unknown. The UI5 build reads its real folder either way.
- A refused Deploy leaves the preview void: clicking its Deploy row or notification again refuses at once ("the preview is not what the preview showed"), without a build.
- An edit during the build itself: `prepare()` already runs `verify()` after the build, so an input that changes while the UI5 CLI runs fails that build ("Sources or tooling changed. Preview again."). With FR-008 this now includes the root `tsconfig*.json` files and `ui5-workspace.yaml`.
- A CRLF-only change in the output of a rebuild: the review check compares the plan's local index, which uses the CRLF-normalised `digest()` like every SAP comparison (`reviewMismatch()` in `src/core.ts`). Such a change is not refused, but the bytes uploaded are the new build's, never the preview's, so nothing stale is deployed; SAP stores text with CRLF anyway.

## Requirements

### Functional Requirements

- **FR-001**: `prepare()` MUST read the project's UI5 layout through a built-in reader that loads no module from the project and runs no project code: the source folder (`resources.configuration.paths.webapp`, default `webapp`) and whether every build input is known.
- **FR-002**: A build MUST be marked not reusable when `ui5.yaml` cannot be read by the built-in reader, does not have `type: application`, lists `builder.customTasks`, when `ui5-workspace.yaml` exists at the project root, or when `tsconfig.json` contains `"extends"` or cannot be read.
- **FR-003**: The Deploy button of a preview MUST reuse that preview's build only when the build is reusable and `verify()` passes. Otherwise it MUST build again; the existing review check then decides, so a changed result is refused with `STALE_PLAN` and zero SAP writes.
- **FR-004**: For build files, the source files read for the fingerprint check MUST be those of the configured source folder.
- **FR-005**: A source folder that is absolute, contains `..` or `.` segments or unsafe characters, does not exist, is not a folder, or is reached through a link MUST stop the run before the build with a fixed `Shown` message that does not echo the configured value.
- **FR-006**: Source files (`webapp` mode) with a source folder other than `webapp` MUST stop before the build with a fixed `Shown` message that points to build files.
- **FR-007**: `verify()` MUST compare the source files by raw SHA-256 and byte length, not by the CRLF-normalised `digest()`.
- **FR-008**: For build files, every regular file at the project root whose name matches `tsconfig*.json` MUST be part of the fingerprint; for both sources, so MUST `ui5-workspace.yaml`. For a project without such extra files and with the standard source folder, the fingerprint value MUST equal the one 0.3.4 computes.
- **FR-009**: The edit watcher MUST also watch each application's configured source folder, MUST update the folder list when a `ui5.yaml` changes, and MUST treat a file in that folder like a file in `webapp/`.
- **FR-010**: A preview of a build that is not reusable MUST log one fixed sentence that names the reason.
- **FR-011**: `require.cache` of the extension host MUST gain no module from the project (`node_modules`, `js-yaml`, `@ui5/*`) during `prepare()` or the watcher's layout reads.
- **FR-012**: Engine files MUST NOT import `vscode`; only `src/extension.ts` creates file watchers.
- **FR-013**: A refused Deploy from a preview (FR-003) MUST void that preview's consent: the refusal goes through the existing `refuse()` of `run()` in `src/deployment.ts`, which calls `forgetPreview()`, so a second click of the same Deploy row or notification refuses again without a build, a transport request, a journal entry or a write.
- **FR-014**: A `tsconfig.json` that `extends` another file MUST make Deploy from the preview build again at command level (not only in `layout()`), and an edit of the extended file after the preview MUST be refused with `STALE_PLAN` (the build fingerprint of FR-008 differs, so `reviewMismatch()` returns `build`).

### Key Entities

- **Layout**: `{ web: string; rebuild?: string }`. `web` is the source folder relative to the project root with `/` separators. `rebuild` is absent when every build input is known, otherwise one of a fixed set of reason texts. Computed per call, never stored.
- **Bundle** (the result of `prepare()`): gains `reusable: boolean` and `rebuild?: string`.

## Success Criteria

- **SC-001**: The R10 reproduction (source folder `ui/`, edit after Preview, Deploy from the preview) ends in one rebuild, `STALE_PLAN`, zero SAP writes (the Simulation's SAP index unchanged, no baseline saved), no history entry, and a void preview (a second Deploy click refuses with no build), in `test/commands.test.cjs`.
- **SC-002**: The custom-task project builds again on every Deploy from its preview, deploys unchanged output and refuses changed output.
- **SC-003**: The existing test "Deploy from a preview uses the preview's build; a local edit builds again and is refused" passes unchanged: zero second builds for the standard layout.
- **SC-004**: `node --test test/dist.test.cjs` shows no project module in `require.cache` after `prepare()` with a non-standard layout.
- **SC-005**: All golden traces in `test/traces/` are unchanged.
- **SC-006**: Run from the repository root after the job, `node $PROBES/review-build-isolation.cjs --assert` exits 0: SA-07, 035-E.1, 035-E.2, 035-E.3 and 035-E.4 print PASS (050-D.1 stays INFO until job 050-D). `node $PROBES/review-zero-rework-gate.cjs --assert` exits 0 and no longer warns about `prepare`.

## Assumptions

- UI5 Tooling (the fixtures use `@ui5/cli` 4.1.0) reads an application's sources from `resources.configuration.paths.webapp` and runs custom tasks defined in `ui5.yaml`. Verified with the real CLI in a scratch copy of `test/dist-app`: a custom task that appends a root-level file to `i18n/i18n.properties` changed the build output.
- The subset reader of `src/ui5deploy.ts` (block YAML, one document; moved to `src/yaml.ts`) is enough for the `ui5.yaml` of a standard application; anything it does not read is treated as untrusted, never guessed.
- Specs 024, 025 and 026 (jobs 035-B, 035-C, 035-D) land before this job. They change `src/deployment.ts`, including `previewEnd()` and `planStage()`. Steps that touch `deployment.ts` are marked "re-verify after spec 026". Spec 025's draft moves the reuse block of `planStage()` into `resolveBundle()`; this job edits neither, and the reuse rule still holds because it rests on what `previewEnd()` stores in `Ctx.built`.

## Proposed Architecture

1. A new headless module `src/ui5project.ts` exports `layout(root)`. It reads `ui5.yaml` and `tsconfig.json` as bounded text (64 KiB, regular file, never through a link) and parses `ui5.yaml` with the existing subset reader of `src/ui5deploy.ts`, moved unchanged into a leaf module `src/yaml.ts` so that `build.ts` can use it without a load-order cycle through `config.ts`. It returns the source folder and, when an input cannot be named, the reason.
2. `prepare()` calls `layout()` first. It refuses unsafe source folders and source-files mode with another folder, reads the configured folder for build files, adds the extra root files to the fingerprint, compares raw hashes in `verify()`, and returns `reusable` and `rebuild`.
3. `previewEnd()` stores the preview's build in `Ctx.built` only when it is reusable and otherwise logs the reason. `planStage()` is not changed: without a stored build it builds again, and `reviewMismatch()` compares the new plan's local index with the reviewed one, as it did before 0.3.4. This keeps `planStage()` (150 lines) untouched.
4. `watchEdits()` in `src/extension.ts` keeps its `**/webapp/**` watcher, adds a `**/ui5.yaml` watcher and one `RelativePattern` watcher per application whose source folder is not `webapp/`, and filters events with the same folder list.

Data flow for Deploy from a preview: run() → planStage(): `Ctx.built` has no entry for a non-reusable build → `prepare()` builds → `plan()` → `reviewOf()` → `reviewMismatch(review, now)` → `local` differs → `refuse("local")` → STALE_PLAN, no transport request, no write.

## Alternatives Considered

- **Parse `ui5.yaml` with the project's `js-yaml` in a child Node process** (as `preloadConfig()` does for exclusions). Rejected: it starts a process on every `prepare()` and on every watcher refresh, and it cannot tell what a custom task reads either, so the rule "custom tasks are untrusted" is still needed. The subset reader already exists, runs no project code and is covered by `test/ui5deploy.test.cjs`.
- **Never reuse the preview's build.** Rejected: it gives up the 0.3.4 saving (one build per deploy, minutes for TypeScript projects) for the standard layout, where the fingerprint is complete; the existing one-build test pins that saving.
- **Fingerprint every file in the project folder.** Rejected: a custom task can read files outside the project, environment variables or the network, so a full-tree hash is still no proof; it also costs a full read of the project on every check and invalidates on unrelated files such as notes or editor settings.
- **Ask the UI5 CLI which files it read.** Rejected: the CLI has no stable output that lists the files a build read, and custom tasks read files outside its resource model.
- **Refuse every layout FioriOps cannot fingerprint.** Rejected: TypeScript applications use a custom task (`ui5-tooling-transpile`) and would all be refused. Refusal is kept for the cases that are unsafe whatever is built: a source folder outside the project or behind a link.
- **Build again after the confirmation for untrusted layouts.** Rejected: every deployment of such a project would build twice, and a refusal would come after the user already confirmed. The remaining window is listed under Risks.
- **Change `planStage()` to read a reuse flag.** Rejected: `planStage()` is at the 150-line gate; storing only reusable builds in `previewEnd()` gives the same result without touching it.

## Risks & Mitigations

| Risk                                                                                                                                                                                                         | Mitigation                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A file that only a custom task reads changes while the confirmation is open. The post-confirmation `verify()` does not see it, and the bytes built just before the confirmation are uploaded.                | Window of one dialog; the build itself ran after the preview. Documented in USER-GUIDE and the edge cases. A later spec can rebuild after confirmation if the owner wants it. |
| The subset reader treats valid YAML as unreadable (two documents are common with custom tasks).                                                                                                              | Unreadable means untrusted: Deploy builds again. Never a refusal, never a guess.                                                                                              |
| Projects with `tsconfig.base.json` or `ui5-workspace.yaml` get a new fingerprint value after the update, so their next Incremental uploads `Component-preload.js` once (`build !== base.build` in `plan()`). | Named in CHANGELOG. Standard projects keep the same value (FR-008, tested).                                                                                                   |
| A `ui5.yaml` change between the watcher's refresh and an edit.                                                                                                                                               | The watcher reads `ui5.yaml` again on each change event; the preview always reads it again.                                                                                   |
| A source folder reached through a link inside the project is refused although it may be harmless.                                                                                                            | Same rule as `snapshot()` and `walk()` (links stop the run); the message says so.                                                                                             |
| The extension host loads project code by accident in a later change.                                                                                                                                         | FR-011 test inspects `require.cache`.                                                                                                                                         |

## Open Decisions

1. **Source files with another source folder.** Options: (a) refuse with a message pointing to build files; (b) teach `snapshot()`, `local.ts`, Pull, row Open and Import to use the configured folder. Recommended default: (a). Option (b) touches six modules and every pull guarantee; it should be its own spec.
2. **Listing applications without `webapp/manifest.json`.** Options: (a) keep `projects()` as it is; (b) read every `ui5.yaml` during discovery. Recommended default: (a); a project with only `ui/` is not listed today and this job does not change that.
3. **ADR for reading `ui5.yaml` with the built-in reader.** Constitution I says YAML parsing resolves `js-yaml` from the project's UI5 CLI; ADR 2026-12-15 already lets the built-in reader read `ui5-deploy.yaml`. Options: (a) a new ADR that extends that decision to the layout keys of `ui5.yaml`, constitution unchanged; (b) amend the constitution. Recommended default: (a). The plan below writes the ADR; listing it in `CLAUDE.md` is left to the owner.

## Source Traceability

Sources: **Review** = the owner's 0.3.4 review ("FioriOps", section 035-E, the release table, "Engineering rules for every job", "Verification and handoff", "Reproduce the review"); **Plan** = "Zero-Rework Execution Plan for Claude" (§1.1 budget table, §1.2 the 8 rules, job 035-E, §5 master prompt); **Scripts** = "Additional Verification & Gate Test Scripts" (gap matrix, Script 4 `review-build-isolation.cjs`, Script 7 `review-zero-rework-gate.cjs`, per-job command sequence). Probe results at HEAD `e1d65b9`: SA-07 PASS, 035-E.1 FAIL, 035-E.2 PASS, 035-E.3 FAIL, 035-E.4 PASS, 050-D.1 INFO.

| Source  | Item                                                                                                                                   | Spec ref                                                   | Status               | Note                                                                                                                                                                                                                                                                                                                                                             |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review  | "Resolve the actual UI5 source root"                                                                                                   | FR-001, FR-004, `layout()`                                 | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Review  | "watch it"                                                                                                                             | FR-009, Phase 4, host case                                 | Covered              | Host case added in this audit; the fake ignores watcher patterns.                                                                                                                                                                                                                                                                                                |
| Review  | "include relevant inputs in the fingerprint"                                                                                           | FR-008                                                     | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Review  | Custom task, external configuration, nonstandard layout: "rebuild and compare … or explicitly refuse"                                  | FR-002, FR-003, FR-005, FR-006                             | Covered              | Rebuild for untrusted inputs; refusal for unsafe folders and source files from another folder.                                                                                                                                                                                                                                                                   |
| Review  | "Turn review-cache.cjs into a regression in test/commands.test.cjs"                                                                    | Test `build files from ui/: an edit after the preview …`   | Covered              | Same scenario: real UI5 CLI, `ui/` root, edit after Preview, Deploy from the preview.                                                                                                                                                                                                                                                                            |
| Review  | "A changed output must invalidate consent and cause zero mutations"                                                                    | FR-013, SC-001, test `… a refused Deploy writes nothing …` | Covered (added)      | Was Partly: only `history` empty was asserted. Now SAP index, baseline and a void preview.                                                                                                                                                                                                                                                                       |
| Review  | "Keep the one-build test for proven standard inputs"                                                                                   | SC-003                                                     | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Review  | "Add a custom task reading a root-level file"                                                                                          | SC-002, test `build files with a custom task …`            | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Review  | "an extended tsconfig"                                                                                                                 | FR-014, test `build files with an extended tsconfig …`     | Covered (added)      | Was Partly: `layout()` unit only. Now at command level.                                                                                                                                                                                                                                                                                                          |
| Review  | "and a normal edit"                                                                                                                    | SC-003 (existing test), `ui/` test                         | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Review  | "Avoid executing project modules in the editor process"                                                                                | FR-011, dist test, command-level assertion                 | Covered (added)      | Command-level `require.cache` assertion added.                                                                                                                                                                                                                                                                                                                   |
| Review  | 0.3.5 exit evidence "Unsupported preview reuse stops safely"                                                                           | FR-003, US2                                                | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Review  | Engineering rules: `vscode` only in `extension.ts`, headless engine, `node:test` on `out/*.js`                                         | FR-012, Proposed Architecture                              | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Review  | Keep `fdm.*` commands, source and build modes compatible                                                                               | FR-006, Open Decision 1                                    | Deliberately departs | `snapshot()` in `src/build.ts` reads only `webapp/` while the UI5 build reads the configured folder, so source files from another folder already deployed sources and a preload of different folders. Standard projects are unchanged.                                                                                                                           |
| Review  | Preview causes zero SAP mutations; every mutation needs consent                                                                        | SC-001, FR-013                                             | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Review  | Typed `Shown` / `ensure()` messages, no raw server text                                                                                | FR-005, FR-006                                             | Covered              | Fixed texts; the configured value is never echoed.                                                                                                                                                                                                                                                                                                               |
| Review  | Focused test, then the full gate; traces reviewed line by line; editor behaviour with `npm run host` or pending                        | Gate, host case                                            | Covered (added)      |                                                                                                                                                                                                                                                                                                                                                                  |
| Review  | Handoff report after each job                                                                                                          | Gate                                                       | Covered (added)      |                                                                                                                                                                                                                                                                                                                                                                  |
| Plan    | §1.1: `prepare()` 140/150, extract before adding lines                                                                                 | Phase 1                                                    | Covered              | Target ≤ 120 lines, also clears Script 7's ≥ 135 warning.                                                                                                                                                                                                                                                                                                        |
| Plan    | §1.1: `planStage()` 150/150 lists 035-E                                                                                                | Phase 3 (`previewEnd()` only)                              | Covered              | `planStage()` gains no line.                                                                                                                                                                                                                                                                                                                                     |
| Plan    | Rule 1 / SA-07: never load workspace `js-yaml` or `@ui5/*` in the host                                                                 | FR-001, FR-011                                             | Covered              | Built-in reader; no new child process, so the child-process bounds of rule 1 are not needed.                                                                                                                                                                                                                                                                     |
| Plan    | Rule 2: build-artifact reuse compares raw SHA-256 and byte length                                                                      | FR-007                                                     | Covered              | Fingerprint inputs were already hashed raw (`hash()`).                                                                                                                                                                                                                                                                                                           |
| Plan    | Rule 2 on the rebuild path                                                                                                             | Edge case "CRLF-only change in the output"                 | Deliberately departs | `reviewMismatch()` in `src/core.ts` compares the CRLF-normalised plan index by design; after a rebuild the uploaded bytes are the new build's, so no stale artifact can be deployed.                                                                                                                                                                             |
| Plan    | Rule 3: coupled docs (8 files) and the closed-gate patch                                                                               | Phase 5, Not touched                                       | Covered (added)      | README and PUBLISHING now say why they stay; patch check added to the gate.                                                                                                                                                                                                                                                                                      |
| Plan    | Rule 4: protected files, no push or merge                                                                                              | Not touched, Gate                                          | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Plan    | Rule 5: `Shown` only for reviewed text                                                                                                 | FR-005, FR-006                                             | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Plan    | Rule 6: `crypto.randomUUID()`, `fs.realpathSync.native`, `--sync=off`                                                                  | Test hygiene                                               | Covered (added)      | `test/run.cjs` is not touched.                                                                                                                                                                                                                                                                                                                                   |
| Plan    | Rule 7: failing-first recorded red; no blind `UPDATE_TRACES=1`                                                                         | Test Plan, Gate, SC-005                                    | Covered (added)      |                                                                                                                                                                                                                                                                                                                                                                  |
| Plan    | Rule 8: evidence labels                                                                                                                | Phase 5 CHANGELOG text                                     | Covered              | "Tested with the real UI5 CLI and in the test editor with Simulation"; no live SAP claim.                                                                                                                                                                                                                                                                        |
| Plan    | Trap 1: `sources()`, `inputs()`, `watchEdits()` hardcode `webapp/`                                                                     | FR-004, FR-008, FR-009                                     | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Plan    | Trap 1: `projects()` hardcodes `webapp/manifest.json`                                                                                  | Non-Goals, Open Decision 2                                 | Deliberately departs | `projects()` in `src/extension.ts` lists only roots with `webapp/manifest.json`; a project with sources only in `ui/` is never offered, so it cannot deploy stale bytes. The watcher reads the folder of every listed project.                                                                                                                                   |
| Plan    | Trap 2: untrusted for reuse: `customTasks`, non-standard YAML, `tsconfig` `extends`                                                    | FR-002, FR-003                                             | Covered              | Any `"extends"` is untrusted, not only one outside the root (stricter).                                                                                                                                                                                                                                                                                          |
| Plan    | Trap 2: unresolvable resource paths untrusted, rebuild                                                                                 | FR-005                                                     | Deliberately departs | Refused instead, before the build, with a text that names the rule. At HEAD the UI5 CLI already fails for `../outside`, an absolute path and a missing folder, but only with the generic build-failure text of `buildFailure()` in `src/build.ts`, after a full build attempt; a linked folder inside the project builds. The Review allows "explicitly refuse". |
| Plan    | Trap 3: watch the resolved folder; stay inside `root`, no `..` or link escape                                                          | FR-005, FR-009                                             | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Plan    | Test: real `@ui5/cli`, `paths.webapp: "ui"`, edit, Deploy → `STALE_PLAN`, zero writes                                                  | SC-001                                                     | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Plan    | Test: custom task + extended `tsconfig.json` → rebuilds, refuses changed output                                                        | SC-002, FR-014                                             | Covered (added)      |                                                                                                                                                                                                                                                                                                                                                                  |
| Plan    | Test: standard `webapp/` project keeps 1 build                                                                                         | SC-003                                                     | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Plan    | Test: `require.cache` has zero `js-yaml` entries                                                                                       | FR-011, SC-004                                             | Covered              |                                                                                                                                                                                                                                                                                                                                                                  |
| Plan    | Factory surfaces `code`, `security`                                                                                                    | Gate                                                       | Covered (added)      |                                                                                                                                                                                                                                                                                                                                                                  |
| Plan    | §5 master prompt: context read, lengths check, fresh-eyes review, return list, no live SAP / bump / push                               | Gate                                                       | Covered              | Context reading and the self-review are factory steps (`factory/jobs/<job>/`).                                                                                                                                                                                                                                                                                   |
| Scripts | Script 4 `SA-07 host process loads zero workspace/npm modules into require.cache`                                                      | FR-011                                                     | Covered              | PASS at HEAD; must stay PASS.                                                                                                                                                                                                                                                                                                                                    |
| Scripts | Script 4 `035-E.1 verify() detects edit inside custom ui5.yaml paths.webapp ('ui/')`                                                   | FR-004                                                     | Covered              | FAIL at HEAD.                                                                                                                                                                                                                                                                                                                                                    |
| Scripts | Script 4 `035-E.2 paths.webapp='../outside' traversal rejected or disabled from cache reuse`                                           | FR-005                                                     | Covered              | PASS at HEAD because the UI5 CLI build fails for `../outside` (checked: generic "Preload build or source validation failed" text); after the job `prepare()` rejects with `WEB_OUTSIDE` before the build.                                                                                                                                                        |
| Scripts | Script 4 `035-E.3 verify() detects drift in extended tsconfig.base.json`                                                               | FR-008                                                     | Covered              | FAIL at HEAD. Passes only through the root `tsconfig*.json` fingerprint: `reusable: false` alone does not make `verify()` reject.                                                                                                                                                                                                                                |
| Scripts | Script 4 `035-E.4 ui5.yaml mutation invalidates cache`                                                                                 | FR-008 (existing `ui5.yaml` input)                         | Covered              | PASS at HEAD; must stay PASS.                                                                                                                                                                                                                                                                                                                                    |
| Scripts | Script 4 `050-D.1 partial-selection preload leak sentinel`                                                                             | —                                                          | Not this job         | INFO until job 050-D adds `prepareSelected()`.                                                                                                                                                                                                                                                                                                                   |
| Scripts | Script 7 (zero deps, `vscode` boundary, ≤ 150 lines, `plain()`, no raw `e.message` in `Shown`, patch, `"pw"`, `realpathSync`, R8 docs) | Gate, Test hygiene                                         | Covered (added)      | 0 FAIL at HEAD; warnings on `prepare` go with Phase 1.                                                                                                                                                                                                                                                                                                           |
| Scripts | Keep `review-*.cjs` outside tracked commits                                                                                            | Gate (`$PROBES`)                                           | Covered (added)      |                                                                                                                                                                                                                                                                                                                                                                  |
| Scripts | Acceptance: `node $PROBES/review-build-isolation.cjs --assert` and `review-zero-rework-gate.cjs --assert` exit 0                       | SC-006                                                     | Covered (added)      | Every recorded check of Script 4 can pass under this design; none tests a function this spec removes.                                                                                                                                                                                                                                                            |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `src/ui5project.ts`
- `src/yaml.ts`
- `docs/adr/2026-12-17-ui5-yaml-layout-is-read-by-the-built-in-reader.md`

Modified:

- `src/build.ts`
- `src/ui5deploy.ts`
- `src/deployment.ts` (only `previewEnd()`)
- `src/extension.ts` (only `watchEdits()` and the import lines)
- `test/dist.test.cjs`
- `test/commands.test.cjs`
- `test/ui5deploy.test.cjs`
- `test/vscode-fake.cjs`
- `test/host.cjs` (one watcher case for the configured source folder)
- `CHANGELOG.md` (under `## Unreleased`)
- `USER-GUIDE.md` (section "Source files or build files")
- `TROUBLESHOOTING.md` (table "Setup")
- `SECURITY.md` (paragraph "Workspace code")
- `ARCHITECTURE.md` (module table)

Not touched: `README.md` (its requirement "A UI5 project with `webapp/manifest.json`" stays true: `projects()` is unchanged), `PUBLISHING.md`, `package.json`, `src/cts.ts`, `test/sap.test.cjs`, `specs/020-reliability-0.3.3/close-transport-gate.patch`, `planStage()`, `src/local.ts`, `src/pull.ts`, `factory/*`, `.specify/memory/constitution.md`, `CLAUDE.md`, `test/traces/*`.

### Phase 1 - Behaviour-preserving extraction in `src/build.ts` (build green, traces unchanged)

`prepare()` is 140 lines. Move two blocks out, unchanged in behaviour:

1. Replace the `inputs` closure with a module-level function placed directly above `prepare()`:

   ```ts
   /** The build fingerprint: Node version, source, and the files that steer the build. */
   async function fingerprint(
     root: string,
     dist: boolean,
     from: Source,
     version: string,
     tool: string[],
   ) {
     /* the body of inputs(), with `keys = [...tool, ...names.map(...)]` */
   }
   ```

   In `prepare()`: `const inputs = () => fingerprint(root, dist, from, version, [pkg, cli]);`. The order of `keys` and `values` stays exactly as today, so the fingerprint value is unchanged.

2. Move the lines from `const built = dist ? await stage(dest, config) : undefined;` to the `ensure(!leaked.length, …)` call into

   ```ts
   /** The finished build's preload, checked; for build files also the staged files. */
   async function output(
     dest: string,
     dist: boolean,
     id: string,
     config: DeployConfig,
     files: Files,
     skipped: string[],
   ): Promise<{ built?: Awaited<ReturnType<typeof stage>>; data: Buffer }>;
   ```

   and call it as `const { built, data } = await output(dest, dist, id, config, files, skipped);`.

3. Check: `node factory/lengths.cjs 120` no longer lists `prepare`; `npm test` passes; `git diff test/traces/` is empty.

### Phase 2 - The reader as a leaf module, and `src/ui5project.ts` (new code, not yet called)

Load order decides the module layout. `build.ts` will import `ui5project.ts`; if that reached `ui5deploy.ts`, which reads `FORBIDDEN` of `config.ts` while it loads, then loading `out/config.js` first (as `test/config.test.cjs` does) would fail with "config_1.FORBIDDEN is not iterable" (checked on 2026-12-17 in a copy of `out/` with `require("./ui5deploy")` added to `build.js`). So the YAML subset reader moves into a leaf module that imports nothing of the engine.

New `src/yaml.ts` (imports only `node:fs/promises` and `node:fs`):

1. Move from `src/ui5deploy.ts`, unchanged: `MAX_DEPTH`, `MAX_VALUE`, `MAX_YAML_BYTES`, the types `Scalar`, `Node`, `Row`, the class `Unread`, and the functions `fail`, `scan`, `dash`, `tail`, `ESCAPES`, `quoted`, `plain`, `flow`, `inline`, `entry`, `tree`, `at`, `scalar`, `NOT_TEXT`, `text`, with the header comment that describes the subset. Export `MAX_YAML_BYTES`, `Node`, `Unread`, `tree`, `at`, `scalar`, `text`.
2. `tree(text: string, dropped: readonly string[] = [])`: the only change; `map()` tests `!dropped.includes(e.key.toLowerCase())` instead of `DROPPED`.
3. New, with the bounded read moved out of `readTarget()`:

   ```ts
   /** A small regular file, read without following a link; or why not. */
   export async function readSmall(
     file: string,
   ): Promise<
     | Buffer
     | "missing"
     | "not a regular file"
     | "larger than 64 KiB"
     | "could not be read"
   >;
   ```

   with the same steps as today (lstat, `open` with `O_NOFOLLOW`, `stat`, read at most `MAX_YAML_BYTES + 1` bytes, close in `finally`). ENOENT gives `"missing"`.

`src/ui5deploy.ts`:

1. `import { MAX_YAML_BYTES, Node, Unread, at, readSmall, scalar, text, tree } from "./yaml";` and `export { MAX_YAML_BYTES };` (so `require("../out/ui5deploy").MAX_YAML_BYTES` keeps working). `DROPPED`, `DEPLOY_TASK`, `HOST_RE`, `READ`, `ignored`, `detect`, `logged`, `readTarget` stay.
2. `detect()` calls `tree(source, DROPPED)`.
3. `readTarget()` becomes: `const r = await readSmall(path.join(root, DEPLOY_FILE)); if (r === "missing") return { notes: [] }; if (typeof r === "string") return ignored(r);` followed by the existing UTF-8 decode and `detect()`. Notes and their order stay identical. The `constants` import goes.

`src/ui5project.ts` (new, headless, imports only `node:fs/promises`, `node:path`, `Shown` from `./names` and `./yaml`; never `./build`, `./config` or `./ui5deploy`, for the load order above). `must(ok)` below is a local `if (!ok) throw new Shown(WEB_OUTSIDE)`:

```ts
export type Layout = { web: string; rebuild?: string };
export const WEB_OUTSIDE =
  "ui5.yaml: resources.configuration.paths.webapp must name an existing folder inside the project, reached without links.";
export const REBUILD = {
  yaml: "ui5.yaml could not be read by FioriOps",
  app: "ui5.yaml does not describe an application",
  tasks: "ui5.yaml has custom build tasks",
  workspace: "ui5-workspace.yaml is present",
  extends: "tsconfig.json extends another configuration",
  tsconfig: "tsconfig.json could not be read",
} as const;
export async function layout(root: string): Promise<Layout>;
```

Steps of `layout(root)`, in this order:

1. `r = await readSmall(join(root, "ui5.yaml"))`. If `r` is a string, or decoding with `new TextDecoder("utf-8", { fatal: true })` throws, or `tree(text)` throws, return `{ web: "webapp", rebuild: REBUILD.yaml }` at once.
2. If `text(at(doc, "type"))` throws or is not `"application"`: `{ web: "webapp", rebuild: REBUILD.app }`.
3. `node = at(at(at(at(doc, "resources"), "configuration"), "paths"), "webapp")`. `undefined` or `null` gives `web = "webapp"`. Otherwise `raw = text(node)`; a throw or `undefined` stops with `must(false)`.
4. Normalise `raw`: remove one leading `./`, then trailing `/` characters. `must()` that the result is not empty, contains no `\`, does not start with `/`, does not match `/^[a-zA-Z]:/`, and that every `/`-separated segment is not empty, not `.` or `..`, and does not match `/[\\:%?#\x00-\x1f]/`. If it equals `webapp`, skip step 5.
5. `real = await fs.realpath(join(root, ...segments)).catch(() => "")`; `must(real === join(await fs.realpath(root), ...segments) && (await fs.lstat(real)).isDirectory())`. `fs.realpath` of `node:fs/promises` is the native implementation, as `fs.realpathSync.native` in tests.
6. Tasks: `t = at(at(doc, "builder"), "customTasks")`; `rebuild = REBUILD.tasks` unless `t` is `undefined`, `null` or an empty array.
7. If no reason yet: `await fs.lstat(join(root, "ui5-workspace.yaml"))` succeeds → `REBUILD.workspace` (ENOENT → none; any other error → `REBUILD.workspace`).
8. If no reason yet: `s = await readSmall(join(root, "tsconfig.json"))`; `"missing"` → none; another string → `REBUILD.tsconfig`; a Buffer whose `latin1` text contains `"extends"` → `REBUILD.extends`.
9. Return `{ web, rebuild }` (omit `rebuild` when none).

### Phase 3 - Use the layout in `prepare()`, and the reuse rule

`src/build.ts`:

1. Import `layout` from `./ui5project`.
2. `sources(root)` becomes `sources(root: string, web: string)` and walks `path.join(root, ...web.split("/"))`; doc comment: "Build inputs for build files: every file under the UI5 source folder, unfiltered."
3. In `prepare()`, directly after the `pinned` check: `const lay = await layout(root);` then
   `ensure(dist || lay.web === "webapp", "The UI5 sources of this project are not in webapp/ (see resources.configuration.paths.webapp in ui5.yaml). Choose Build files (output of ui5 build) instead of source files.");`
   and `read` uses `sources(root, lay.web)`.
4. `fingerprint()` gets a sixth parameter `extra: string[]` (absolute paths) appended after the fixed names and before the hash loop; `prepare()` passes `[...(dist ? tsconfigs : []), path.join(root, "ui5-workspace.yaml")]`, where `tsconfigs` are the sorted names in `await fs.readdir(root)` that match `/^tsconfig.+\.json$/i` (so `tsconfig.json` itself, already in the list, is not added twice), mapped with `path.join(root, n)`; and when `lay.web !== "webapp"` it pushes `"web", lay.web` onto `values` before hashing. Missing files are skipped as today (ENOENT), so FR-008 holds.
5. Add `const raw = (f: Files) => JSON.stringify([...f].map(([n, b]) => [n, hash(b), b.length]));` and in `verify` compare `raw(files) === raw((await read()).files)` instead of the two `digests()` calls.
6. The returned object adds `reusable: !lay.rebuild, rebuild: lay.rebuild`.

`src/deployment.ts` (re-verify after spec 026), `previewEnd()`: replace `x.c.built?.set(canon, { id, bundle });` with

```ts
if (bundle.reusable) x.c.built?.set(canon, { id, bundle });
else
  ui.log(
    "Deploy from this preview builds the application again: " +
      bundle.rebuild +
      ".",
  );
```

`planStage()` is not edited: without a `Ctx.built` entry it builds again, as its existing comment says ("Otherwise the build runs again and the review check below decides").

### Phase 4 - The watcher (`src/extension.ts`, `test/vscode-fake.cjs`)

1. `import { basename } from "node:path"` (add to the existing path import) and `import { layout } from "./ui5project";`.
2. Inside `watchEdits()`, before `inside`:

   ```ts
   // Each application's UI5 source folder other than webapp/, by root.
   const dirs = new Map<string, string>();
   let extra: v.FileSystemWatcher[] = [];
   const below = (d: string, f: string) => {
     const r = relative(d, f);
     return r !== "" && !r.startsWith("..") && !isAbsolute(r);
   };
   async function sourceDirs() {
     dirs.clear();
     for (const root of await projects()) {
       const web = await layout(root).then(
         (l) => l.web,
         () => "webapp",
       );
       if (web !== "webapp") dirs.set(root, join(root, ...web.split("/")));
     }
     for (const w of extra) w.dispose();
     extra = [...dirs.values()].map((d) => {
       const w = v.workspace.createFileSystemWatcher(
         new v.RelativePattern(v.Uri.file(d), "**/*"),
       );
       w.onDidCreate(edit);
       w.onDidChange(edit);
       w.onDidDelete(edit);
       return w;
     });
   }
   let ready = Promise.resolve();
   ```

   `inside(root, f)` becomes `below(join(root, "webapp"), f) || (dirs.has(root) && below(dirs.get(root)!, f))`.

3. `apply()` starts with `await ready;`.
4. After the existing watcher: `const yaml = v.workspace.createFileSystemWatcher("**/ui5.yaml");` with one handler for create, change and delete: `(u) => { if (u.scheme === "file" && basename(u.fsPath) === "ui5.yaml") ready = sourceDirs().catch(() => undefined); }`. Then `ready = sourceDirs().catch(() => undefined);` once. Push `yaml` and `{ dispose: () => extra.forEach((w) => w.dispose()) }` onto `ctx.subscriptions`.
5. `test/vscode-fake.cjs`: add `class RelativePattern { constructor(base, pattern) { this.baseUri = typeof base === "string" ? Uri.file(base) : base; this.pattern = pattern; } }` and export it in the `vscode` object. The fake's watchers still ignore patterns.
6. Check `node factory/lengths.cjs 120` does not list `watchEdits`.

### Phase 5 - Docs and ADR

- `CHANGELOG.md`, under `## Unreleased`: "**Deploy from a preview builds again when it cannot check every input.** With build files, the UI5 source folder named in `ui5.yaml` (`resources.configuration.paths.webapp`) is checked and watched like `webapp/`; a folder outside the project is refused. Projects with custom build tasks, a `tsconfig.json` that extends another file or a `ui5-workspace.yaml` build again when Deploy is clicked, and a changed result is refused as before. Source files from another folder are refused with a pointer to build files. Projects with a `tsconfig.base.json` or `ui5-workspace.yaml` upload `Component-preload.js` once after the update. Tested with the real UI5 CLI and in the test editor with Simulation."
- `USER-GUIDE.md`, "For build files" list, new bullet: "FioriOps reads the source folder from `resources.configuration.paths.webapp` in `ui5.yaml` (default `webapp/`); it must be a folder inside the project. If the project has custom build tasks, a `tsconfig.json` that extends another file, or a `ui5-workspace.yaml`, Deploy from a preview builds again and stops if the result differs from the preview. Changes made while the confirmation is open to files only a custom task reads are not detected."
- `TROUBLESHOOTING.md`, table "Setup", two rows: the `WEB_OUTSIDE` text → "Point `paths.webapp` to a folder inside the project, without links, or remove the setting."; "The UI5 sources of this project are not in webapp/" → "Choose **Build files (output of ui5 build)**, or move the sources to `webapp/`."
- `SECURITY.md`, paragraph "Workspace code", append: "`ui5.yaml` and `tsconfig.json` are also read as bounded text by the built-in YAML subset reader to find the source folder and the build inputs; nothing of the project is loaded for that."
- `ARCHITECTURE.md`, module table: new row `ui5project.ts` — "The UI5 layout of a project: source folder from `ui5.yaml`, and whether a build can be reused (no custom tasks, no `tsconfig.json` `extends`, no `ui5-workspace.yaml`). Reads text only."
- ADR `docs/adr/2026-12-17-ui5-yaml-layout-is-read-by-the-built-in-reader.md`: Decision (the layout keys of `ui5.yaml` are read by the subset reader of `ui5deploy.ts`; unreadable means untrusted; the project's `js-yaml` stays limited to the preload rewrite in a child process), Why (R10; no project code in the host), Rejected (the alternatives above, one line each).

### Test Plan (failing first: write and run each against the Phase 1 tree before Phase 3/4)

`test/dist.test.cjs` (fixture `test/dist-app` copied by the existing `fixture(t)`):

| Name                                                                                      | What it asserts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Fails before the fix because                                   |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `dist mode: the source folder named in ui5.yaml is the build input`                       | Copy `webapp/` to `ui/`, append `\nresources:\n  configuration:\n    paths:\n      webapp: ui\n` to `ui5.yaml`; `prepare(dir, "dist")` succeeds with `reusable === true`; append `\nx=1\n` to `ui/i18n/i18n.properties`; `verify()` rejects with a `Shown` matching `/^Sources or tooling changed/`.                                                                                                                                                                                                                                                           | `sources()` reads `webapp/`, `verify()` passes.                |
| `dist mode: a source folder outside the project, absolute, missing or linked is refused`  | For `../outside` (folder created next to the project), `/tmp`, `nope`, and `ui-link` (a `junction` link to `ui/`): `prepare(dir, "dist")` and `prepare(dir)` reject with a `Shown` whose message equals `WEB_OUTSIDE`. Checked at HEAD on 2026-12-17: for `../outside`, an absolute path and `nope` the UI5 CLI itself fails and `prepare()` rejects with the generic "Preload build or source validation failed. …" text after reading `webapp/`; `ui-link` builds and succeeds.                                                                              | Wrong text for three cases; the link is built from.            |
| `source files: another source folder is refused with a pointer to build files`            | `paths.webapp: ui`; `prepare(dir, "webapp")` rejects with the FR-006 text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Succeeds today.                                                |
| `layout: inputs FioriOps cannot name make the build not reusable`                         | `layout()` on copies with: a two-document `ui5.yaml` with a custom task → `REBUILD.yaml`; a one-document `ui5.yaml` with `builder.customTasks: [{name: x, afterTask: replaceVersion}]` → `REBUILD.tasks`; `ui5-workspace.yaml` present → `REBUILD.workspace`; `tsconfig.json` `{ "extends": "./tsconfig.base.json" }` → `REBUILD.extends`; `type: library` → `REBUILD.app`; the plain fixture → `{ web: "webapp" }` without `rebuild`.                                                                                                                         | `src/ui5project.ts` does not exist.                            |
| `dist mode: verify() sees a CRLF-only and a same-length edit`                             | After `prepare(dir, "dist")`: replace `\n` with `\r\n` in `webapp/view/Main.view.xml` → `verify()` rejects; restore, then change one character keeping the length → rejects.                                                                                                                                                                                                                                                                                                                                                                                   | `digests()` normalises CRLF.                                   |
| `dist mode: root tsconfig files are fingerprinted, the standard fingerprint is unchanged` | `tsconfig.base.json` edit after `prepare()` → `verify()` rejects; and `(await prepare(dir, "dist")).build` of the plain fixture equals `hash(JSON.stringify(values))` rebuilt in the test from the 0.3.4 rule: `values = [process.version, "dist"]`, then for each existing file of `[require.resolve("@ui5/cli/package.json", { paths: [dir] }), <its bin.ui5 path>, ui5.yaml, ui5-local.yaml, tsconfig.json, fdm.config.json, package.json, package-lock.json, npm-shrinkwrap.json, yarn.lock, pnpm-lock.yaml]` (absolute paths) the path and `hash(bytes)`. | `tsconfig.base.json` is not in the list.                       |
| `the layout and the build load no project module into this process`                       | Snapshot `Object.keys(require.cache)`; run `layout()` and `prepare(dir, "dist")` on the `ui/` fixture; no new key contains `/node_modules/` (either separator), `js-yaml` or `@ui5`.                                                                                                                                                                                                                                                                                                                                                                           | Passes already; guard for FR-011.                              |
| `every engine module loads as the first module`                                           | For each of `config`, `build`, `ui5project`, `yaml`, `ui5deploy`, `cts`, `core`, `deployment`: `execFileSync(process.execPath, ["-e", "require(\"./out/" + m + "\")"])` exits 0.                                                                                                                                                                                                                                                                                                                                                                               | `ui5project` does not exist; guards the load order of Phase 2. |

`test/ui5deploy.test.cjs`:

| Name                                                                                      | What it asserts                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readSmall: missing, folder, link, too large and readable files` (requires `../out/yaml`) | `"missing"`, `"not a regular file"` for a folder and for a link, `"larger than 64 KiB"` for `MAX_YAML_BYTES + 1` bytes, a Buffer otherwise. Existing `readTarget` tests stay unchanged. |

`test/commands.test.cjs` — add a helper `distWorkspace(change)` that copies `test/dist-app` into a new `fs.mkdtempSync` workspace, links `node_modules` like `workspace()`, writes `fdm.config.json` `{"source":"dist"}`, calls `change(root)`, then prepares the editor like `setup()` (catalogue entry ZREVIEW in `$TMP`, `remote` from `prepare(root, "dist")` with `"Component.js"` set to `"teammate-1"`), and a `distPreview(ed, root)` that answers `"Simulation", "$TMP", BSP` (no source question: the configuration sets it):

| Name                                                                                    | What it asserts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Fails before the fix because                   |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `build files from ui/: an edit after the preview builds again and is refused`           | Preview; append to `ui/i18n/i18n.properties`; run the Deploy row: one `^Building ` progress, `STALE` shown, `history` empty.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Zero builds, deployed, Verified.               |
| `build files with a custom task: Deploy builds again; changed task input is refused`    | Fixture: `lib/stamp.js` (appends `stamp=<content of ../stamp.txt>` to `/resources/demo/distapp/i18n/i18n.properties` through `workspace.byPath`/`setString`/`write`), `stamp.txt` = `one`, two-document `ui5.yaml` defining task `fdm-test-stamp` after `replaceVersion`. Workspace A: preview; Deploy row answered `"Continue"`: one build, `Verified`; the log holds "Deploy from this preview builds the application again: ui5.yaml could not be read by FioriOps.". A fresh `distWorkspace` B with the same fixture (after a Verified deploy, A is up to date and has no Deploy row): preview; write `two` to `stamp.txt`; Deploy row answered `"Continue"`: one build, `STALE`, `history` empty. `webapp/` stays beside `ui/` in the `ui/` fixture so `projects()` still finds the app. | No build at Deploy; B uploads `stamp=one`.     |
| `build files from ui/: a refused Deploy writes nothing and voids the preview`           | Same start as the first row, with `before = st.get(remoteKey)` taken after the preview: after the refused Deploy, `st.get(remoteKey)` deep-equals `before`, `st.get(key({ ...target }, root))` is `undefined` (no baseline), the log holds "Deploy from the preview refused: the local is not what the preview showed. Nothing was sent."; then the same Deploy row again: zero further `^Building ` progress, `STALE` shown again, `history` still empty.                                                                                                                                                                                                                                                                                                                                    | Deployed and Verified on the first click.      |
| `build files with an extended tsconfig: Deploy builds again; an edited base is refused` | Fixture: `tsconfig.json` = `{"extends":"./tsconfig.base.json"}`, `tsconfig.base.json` = `{"compilerOptions":{"target":"ES2022"}}` (the probe's 035-E.3 files). Workspace A: preview; Deploy row answered `"Continue"`: one build, `Verified`, the log holds "Deploy from this preview builds the application again: tsconfig.json extends another configuration.". Fresh workspace B: preview; rewrite `tsconfig.base.json` to `{"compilerOptions":{"target":"ES2020","strict":true}}`; Deploy row: one build, `STALE`, the log names `build`, `history` empty, `st.get(remoteKey)` unchanged.                                                                                                                                                                                                | No build at Deploy; B deploys and is Verified. |
| `an edit in the source folder named by ui5.yaml updates Changes to Deploy`              | `ui/` fixture; preview; append to `ui/i18n/i18n.properties`; `ed.touch("change", file)`; `settled(api)`; the first row label is "Local files changed since this preview" (re-verify the label after spec 026, which changes `localRows()`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `inside()` only knows `webapp/`.               |

The custom-task row also asserts FR-011 at command level: `Object.keys(require.cache)` taken before the first preview gains no key containing `/node_modules/` (either separator), `js-yaml` or `@ui5` by the end of the test.

`test/host.cjs` (real editor, `npm run host`): one case next to "The editor's own file watcher": a copy of the fixture with `ui/` as source folder; a file created in `ui/` shows under Changes to Deploy. The fake's watchers ignore patterns, so only this case exercises the `RelativePattern` watcher. Without a desktop editor in `CODE_BIN`, record the case as pending in the job's review record; a loopback or fake-editor pass does not stand in for it.

Test hygiene (zero-rework rule 6): new tests create folders with `fs.mkdtempSync`, compare real paths with `fs.realpathSync.native` (never bare `fs.realpathSync`), and use `crypto.randomUUID()` for any secret. Each row is written and run red before Phase 3/4 and the red output is kept in the job record (rule 7).

Existing tests that must pass unchanged: `Deploy from a preview uses the preview's build; a local edit builds again and is refused`, `dist mode: inputs are verified again after the build`, every `test/ui5deploy.test.cjs` case, every golden trace.

Gate: `npm run build && node --test test/dist.test.cjs test/commands.test.cjs test/ui5deploy.test.cjs`, then `bash factory/checks.sh`; `git diff test/traces/` empty (inspected line by line, never `UPDATE_TRACES=1`); `node factory/lengths.cjs 120` lists neither `prepare` nor `watchEdits`; `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch`; then, with the review probes kept outside the repository (`$PROBES`), `node $PROBES/review-zero-rework-gate.cjs --assert` and `node $PROBES/review-build-isolation.cjs --assert` (SC-006). Factory surfaces: `code` and `security` (route the security review: SA-07, path containment). The job ends with the handoff report of the execution plan (job and commit, user-visible outcome, changed files and function lengths, criteria → tests → results, SAP mutations, skipped checks such as the host case, risks and next job `035-F`). No push, merge or version bump.
