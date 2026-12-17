# Stage 8: Intermediate Zoom Out Review

**Target:** `specs/027-ui5-input-fingerprint/spec.md` (full file, lines 1-464) + GoldfishContext + `review/zoom_out_report.md`.
**Reviewer:** egm-zoom-out (zoom-out-standard). Completed. Fresh headless `claude -p` process, Read/Grep/Glob only.
**Note:** in the uninterrupted preset no fixes were applied between Stage 5 and Stage 8, so every Stage 5 item is reported open by design; resolution follows the consolidated report.

## Stage 8: Intermediate Zoom Out review of `specs/027-ui5-input-fingerprint/spec.md` (lines 1-464)

**Mode: REVIEW**, against the Zoom-Out Standard. Nothing was run; every claim comes from reading the spec, the Stage 5 and Stage 7 reports, the owner's review and execution plan, spec 025, and the source.

**Verdict: no Blocker, 7 Major, 4 Nit.**

- Context sufficiency (§0) passes: the Problem Statement and Goals say what is wrong and why.
- All 16 strategic findings of the Stage 5 report are still open. Every passage Stage 5 quoted is still in the text, and no disposition is recorded anywhere in the document. This is by text comparison; I could not diff against the Stage 5 commit.
- The sections do not yet fit together. Five pairs contradict each other (table below).
- F1 and F2 need an owner decision before approval. F3 to F7 are for the author.

### Stage 5 status

| Stage 5 item                                                       | Status | Still-present evidence in the target                                           |
| ------------------------------------------------------------------ | ------ | ------------------------------------------------------------------------------ |
| A-M1 reuse rationale contradicts itself                            | Open   | Alternatives Considered: "minutes for TypeScript projects"                     |
| A-M2 source-folder support serves a layout the product cannot open | Open   | Non-Goals: "`projects()` keeps finding applications by `webapp/manifest.json`" |
| A-M3 three gates for `tsconfig` and `ui5-workspace.yaml`           | Open   | FR-014; Source Traceability: "not only one outside the root (stricter)"        |
| A-M4 watcher is heaviest and least tested                          | Open   | Test Plan: "The fake's watchers still ignore patterns."                        |
| A-M5 `layout()` rebuilds existing checks                           | Open   | Phase 2 step 4 regex; "`must(ok)` below is a local"                            |
| A-N1 plan pinned to code that will change                          | Open   | FR-013 names `refuse()` and `forgetPreview()`                                  |
| A-N2 goal overstates the proof                                     | Open   | Goals: "can name every input of that build"                                    |
| A-N3 non-deterministic build missing                               | Open   | No edge case, assumption or risk row                                           |
| A-N4 "moved unchanged" beside a changed signature                  | Open   | Proposed Architecture: "moved unchanged into a leaf module"                    |
| A-N5 docs name the wrong home for the reader                       | Open   | Phase 5: "read by the subset reader of `ui5deploy.ts`"                         |
| A-N6 unreadable `ui5.yaml` reads the wrong folder                  | Open   | Edge Cases: "fingerprinted from `webapp/` but never reused"                    |
| B-1 known-task segmentation, or corrected rationale                | Open   | Neither adopted nor listed as rejected                                         |
| B-2 separate locating the folder from judging reuse                | Open   | Same edge case as A-N6                                                         |
| B-3 refusal discards the rebuild; unstable output loops            | Open   | FR-013 unchanged; no edge case                                                 |
| B-4 tripwire for the confirmation window                           | Open   | Alternatives: "a full-tree hash is still no proof", with no word on the window |
| B-5 reuse rule enforced by absence of a map entry                  | Open   | Alternatives: "without touching it"                                            |

### Section-fit contradictions

| Section A                            | Section B                                       | Conflict                                                                                   |
| ------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Alternatives, "Never reuse"          | Alternatives, "Refuse every layout", and FR-002 | The saving is argued with TypeScript builds, which FR-002 excludes from reuse (F1)         |
| Goals, bullet 2                      | Edge Cases, unreadable `ui5.yaml`               | "must lie inside the project" is not enforced for the file shape the spec calls usual (F3) |
| Alternatives, "Change `planStage()`" | Assumptions                                     | The 150-line reason is removed by spec 025, which the spec assumes lands first (F4)        |
| Goals, bullet 1                      | FR-002                                          | "every input" against a list of three known unknowns (F9)                                  |
| Risks row 1                          | Edge Cases                                      | The mitigation cites an edge case that is not there (F10)                                  |

### Major

### F1. The case for keeping reuse still contradicts itself (Stage 5 A-M1, B-1)

- **Scope**: Alternatives Considered — "it gives up the 0.3.4 saving (one build per deploy, minutes for TypeScript projects)"
- **Problem**:
  - Three bullets later the spec says "TypeScript applications use a custom task (`ui5-tooling-transpile`)".
  - FR-002 makes every `builder.customTasks` build not reusable, and `USER-GUIDE.md` sets up TypeScript projects with exactly that entry.
  - `snapshot()` already forces TypeScript applications into build files.
  - So the slow builds lose the saving, and reuse survives only for plain-JavaScript build-files projects.
  - `Layout.rebuild`, `REBUILD`, `Bundle.reusable`, FR-002, FR-010 and FR-014 all exist to protect that remainder.
  - Risks has no row for TypeScript projects building twice per Preview-to-Deploy, which is a regression against 0.3.4.
- **Recommendation**:
  - Do not cut reuse; the owner's acceptance says to keep the one-build test.
  - Correct the rationale: say which projects keep one build.
  - Add the TypeScript double build to Risks and the CHANGELOG text.
  - Add an Open Decision 4 for the owner: (a) keep reuse for projects without custom tasks, as designed; (b) never reuse; (c) a short table of known tasks with named inputs, deferred.

### F2. The source-folder support is partial and the document does not say so (Stage 5 A-M2)

- **Scope**: User Story 1 — "A developer's `ui5.yaml` sets `resources.configuration.paths.webapp: ui`."
- **Problem**:
  - `projects()` in `src/extension.ts` lists only roots with `webapp/manifest.json`, and `run()` otherwise stops with a warning.
  - The story is therefore reachable only when a second `webapp/` sits beside `ui/`.
  - Only the Test Plan says this: "`webapp/` stays beside `ui/` in the `ui/` fixture so `projects()` still finds the app".
  - FR-004, FR-005, FR-009, Phase 4, the `RelativePattern` fake and the host case serve that two-folder layout only.
  - Goals, User Story 1 and SC-001 read as full support.
- **Recommendation**:
  - Keep the support. The owner's plan asks for the resolved folder to be read and watched, and probe 035-E.1 needs `prepare()` to succeed on `ui/`.
  - State the precondition in User Story 1 and SC-001.
  - Say in Goals that support is limited to projects that also have `webapp/manifest.json`.
  - In Open Decision 2, give the cost of option (b) so the owner chooses on evidence.

### F3. An unreadable `ui5.yaml` switches off the fix the Goals promise (Stage 5 A-N6, B-2)

- **Scope**: Edge Cases — "build files are fingerprinted from `webapp/` but never reused, and source-files mode is not refused, because the folder is unknown"
- **Problem**:
  - Goals bullet 2 says the named folder "is read, fingerprinted and watched for build files, and it must lie inside the project".
  - The spec also calls a two-document `ui5.yaml` "the usual way to define a custom task in the same file".
  - For that file, `layout()` step 1 returns `webapp` at once. Containment (FR-005), the source-files refusal (FR-006), the fingerprint folder (FR-004) and the watcher (FR-009) are all skipped.
  - The `bundle.verify()` after the confirmation in `src/deployment.ts` then reads `webapp/`, so an ordinary edit in the real folder while the dialog is open is uploaded.
  - Risks row 1 limits that window to "A file that only a custom task reads", which understates it.
  - Stage 5 rated this a Nit. Read with Goals and Risks it is Major: the design fails open for the configuration it names as usual.
- **Recommendation**:
  - Separate the two questions. "Where are the sources" should not depend on "can every input be named".
  - Either locate the single `type: application` document before parsing and apply FR-004 to FR-006 to it, or treat an unknown folder as its own state and refuse source-files mode in it.
  - Until then, reword Goals bullet 2 and Risks row 1 to what is delivered.

### F4. The reuse rule sits in the wrong place, for a reason the spec's own assumption removes (Stage 5 B-5)

- **Scope**: Alternatives Considered — "`planStage()` is at the 150-line gate; storing only reusable builds in `previewEnd()` gives the same result without touching it."
- **Problem**:
  - Assumptions says specs 024 to 026 land first and that spec 025 "moves the reuse block of `planStage()` into `resolveBundle()`".
  - Spec 025 SC-004 puts `planStage` at no more than 110 lines after that move.
  - So when this job runs, the gate that decided the placement no longer binds.
  - The safety rule is then enforced by one writer leaving a map entry out, while the only reader (`kept.bundle.verify()`) never looks at `reusable`.
  - This is a Right Placement defect (standard §3): a lint budget chose the layer, and the budget is gone.
- **Recommendation**:
  - Enforce at the point of use: the reuse block reads `bundle.reusable`, or one getter beside `forgetPreview()` returns nothing for a build that is not reusable.
  - Add a test that puts such a bundle into `Ctx.built` and asserts a rebuild.
  - Replace the Alternatives bullet with the real trade-off.

### F5. One input, several mechanisms (Stage 5 A-M3)

- **Scope**: FR-014 — "the build fingerprint of FR-008 differs, so `reviewMismatch()` returns `build`"
- **Problem**:
  - `Review` in `src/core.ts` has a `build` field, so the FR-008 fingerprint of root `tsconfig*.json` alone refuses an edited base file.
  - The 035-E.3 traceability note says the same: "`reusable: false` alone does not make `verify()` reject".
  - `REBUILD.extends` then adds only an unconditional second build when nothing changed.
  - It is also wider than the owner's plan, which names `extends` outside the root. The table admits this: "(stricter)".
  - FR-014 promises a refusal for "an edit of the extended file", but a base in a subfolder or a package is not fingerprinted. That case is refused only if the output differs.
  - `ui5-workspace.yaml` is both fingerprinted (FR-008) and a rebuild reason (FR-002). No row in Source Traceability asks for it.
- **Recommendation**:
  - One mechanism per input: the fingerprint for root `tsconfig*.json`, the rebuild reason only for an `extends` target that cannot be fingerprinted.
  - Narrow FR-014 to root-level base files, or say that output comparison covers the rest.
  - Trace `ui5-workspace.yaml` to a source item or drop it.

### F6. The watcher is the largest new surface and has the weakest evidence (Stage 5 A-M4)

- **Scope**: Test Plan — "only this case exercises the `RelativePattern` watcher"
- **Problem**:
  - Phase 4 adds a `**/ui5.yaml` watcher, a mutable map, watchers created and disposed per application, and a `ready` promise.
  - `createFileSystemWatcher` in `test/vscode-fake.cjs` takes no argument, so the in-memory tests cannot tell a right pattern from a wrong one.
  - The only real test is the host case, which the spec allows to be recorded "as pending".
  - For build files, the watcher changes one row label: `localEdit()` in `src/local.ts` returns a fixed row for `dist` and reads no file. Correctness rests on `verify()`.
  - The new `ui5.yaml` handler does not apply the `node_modules` filter that the existing `edit` handler has, and refreshes are neither paused nor run one at a time.
- **Recommendation**:
  - Keep FR-009, since the owner's plan asks for it, but choose a design the fake can test.
  - For example: one static watcher whose events pass through `inside()`, with the folder list read in `apply()`, where `projects()` is already awaited.
  - That removes the dynamic watchers, the `ready` promise and the `RelativePattern` fake.

### F7. `layout()` duplicates checks the codebase already has (Stage 5 A-M5)

- **Scope**: Phase 2, step 4 — "not `.` or `..`, and does not match `/[\\:%?#\x00-\x1f]/`"
- **Problem**:
  - This is the segment rule and regex of `safe()` in `src/build.ts`.
  - Step 5 repeats the real-path comparison in `src/pull.ts` ("Second opinion on links").
  - `must()` is a local copy of `ensure()`.
  - Once `sources()` takes `web`, `walk()` already refuses a linked top folder. The spec does not say what step 5 adds beyond that.
- **Recommendation**:
  - Move `safe()` to `src/names.ts`, which imports only `node:path`, and call it from both places.
  - Share one containment helper with `pull.ts`, or state in one sentence which cases step 5 catches that `walk()` does not (intermediate links, the case rule).

### Nit

### F8. Requirements and plan sit at code level for functions that will change (Stage 5 A-N1)

- **Scope**: FR-013 — "the refusal goes through the existing `refuse()` of `run()` in `src/deployment.ts`, which calls `forgetPreview()`"
- **Problem**: FR-013 and FR-014 name private functions and return values. Phases 3 and 4 give literal replacement code for `previewEnd()` and `watchEdits()`, although three earlier specs change `deployment.ts` first.
- **Recommendation**: State the requirements as observable behaviour. In the plan, name the seam and leave line-level code to the job.

### F9. The first goal claims more than the mechanism proves (Stage 5 A-N2)

- **Scope**: Goals — "reused only when FioriOps can name every input of that build"
- **Problem**: FR-002 is a list of three known unknowns. Environment variables, user-level UI5 configuration and changed content under `node_modules` are not covered. Alternatives repeats the absolute: "where the fingerprint is complete".
- **Recommendation**: Write "no known unnamed input" and list the residual inputs under Risks.

### F10. Missing states (Stage 5 A-N3, B-3, B-4)

- **Scope**: Risks & Mitigations — "Documented in USER-GUIDE and the edge cases."
- **Problem**:
  - No Edge Cases bullet describes the confirmation window, so this reference points at nothing.
  - No edge case, assumption or risk row covers a custom task with unstable output (a time stamp, a random id). Every Deploy from a preview of such a project rebuilds, differs and is refused, and FR-013 voids the preview each time.
  - The post-confirmation tripwire for builds that are not reusable is neither adopted nor listed as rejected.
- **Recommendation**: Add the confirmation-window bullet. Add the unstable-output edge case with its way out (the Deploy command, if that is intended). Add one Alternatives line for the tripwire.

### F11. The document names the wrong home for the reader (Stage 5 A-N4, A-N5)

- **Scope**: Phase 5 — "the layout keys of `ui5.yaml` are read by the subset reader of `ui5deploy.ts`"
- **Problem**:
  - After Phase 2 the reader lives in `src/yaml.ts`.
  - Proposed Architecture says "moved unchanged", while Phase 2 gives `tree()` a `dropped` parameter and adds `readSmall()`.
  - `ARCHITECTURE.md` gets a row for `ui5project.ts` only.
- **Recommendation**: Name `yaml.ts` in the ADR and SECURITY text, add its module row, and write "moved; `tree()` gains a `dropped` parameter".

### Checked and found sound

- **Leaf module**: `src/yaml.ts` is justified. `ui5deploy.ts` reads `FORBIDDEN` of `config.ts` at load (`DROPPED = [...FORBIDDEN, "destination"]`), and `config.ts` imports `build.ts`.
- **Data flow line**: it matches the code. `planStage()` builds when `Ctx.built` has no entry, and `refuse()` calls `forgetPreview()`.
- **Core idea**: "name the inputs, or rebuild and compare" addresses the root cause and matches the owner's wording for 035-E. The built-in reader meets the no-project-code rule without a child process.
