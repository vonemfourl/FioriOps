Status: resolved

# Goldfish Annotated Review Report

**Target:** `specs/027-ui5-input-fingerprint/spec.md` (full file; FeatureRange and DetailedRange). Before: commit `caf4d05`, 464 lines. After resolution: 598 lines (including the post-re-audit fixes), `## Detailed Implementation Plan` still the last top-level heading.
**Input:** `consolidated_review_report.md` (C1-C23 Major, N1-N19 Nit; no Blocker).
**Mode:** unattended (the owner asked not to wait). Every PROPOSE FIX was applied. Each ESCALATE item is an owner decision: the spec's recommended default was applied and recorded under Open Decisions as "default applied on 2026-12-17, owner may revisit".

## Evidence gathered before classifying

Each claim a fix depends on was checked against the code or the real UI5 CLI. The CLI runs used a scratch copy outside the repository.

- `tsconfig.json` sets `noUnusedLocals: true`. In `src/ui5deploy.ts`, `fs` and `constants` serve only `readTarget()`, so C20 is valid.
- `factory/lengths.cjs` exits 1 when any function exceeds the limit. At the time of review `planStage` is 150, so C22 is valid. The brief's limit is 115.
- Load order: in a compiled copy, `require("./ui5deploy")` added to `build.js` makes `require(config)` fail with "config_1.FORBIDDEN is not iterable". `config`, `build`, `ui5deploy`, `cts`, `core`, `deployment`, `names`, `local` and `flow` each load first at HEAD.
- `@ui5/project` `Module.js` defaults `kind` to `project`, refuses more than one project document, and reads `paths.webapp` only when it is truthy (`Application.js`).
- Real CLI runs:
  - A two-document `ui5.yaml` with `paths.webapp: ui` and the stamp task built from `ui/` and wrote `stamp=one`.
  - `webapp: ""` built from `webapp/`.
  - `webapp: ~` failed with "must be of type 'string'".
  - The stamp task given in the spec (`taskUtil.getProject().getRootPath()`) works.
- `src/local.ts` imports and calls `localRows()` (from `src/flow.ts`). The build-files label "Local files changed since this preview" is produced in `localEdit()` itself.
- In `test/commands.test.cjs` the existing one-build test pushes four "Continue" answers for a Verified Deploy and none for the refused one, because the refusal comes before the confirmation.
- `test/host.cjs`:
  - It asserts three applications.
  - `exercise()` leaves a build-files preview of `api.history()[0].root` open after `exec("preview", 0, 0, 1, 0, 0)`.
  - In `localEdit()`, `pv.root !== root` returns early.
- The owner's review lists "external configuration" among the inputs to rebuild for, so `ui5-workspace.yaml` traces to it.
- `vscode-fake.cjs` `createFileSystemWatcher` ignores its pattern, and `touch()` reaches every watcher.

## Classification

| ID  | Sev   | Raw findings                                                    | Suggestion                                                              | Justification                                                                                                                                                                                                                                                                                                                                                                                                                               | Edit applied (section)                                                                                                                                                                                                                                                                          |
| --- | ----- | --------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | Major | S5-ZO-M1, S5-IC-1, S7-DC-M3, S7-SY-M7, S8-F1                    | PROPOSE FIX + ESCALATE                                                  | The contradiction is real: `USER-GUIDE.md` sets up TypeScript with `ui5-tooling-transpile-task` under `customTasks`, which FR-002 makes not reusable. Whether to keep reuse is the owner's call, and the owner's acceptance keeps the one-build test.                                                                                                                                                                                       | Alternatives "Never reuse" rewritten; new Alternative "table of known custom tasks"; Risks row "Projects with custom tasks … build twice"; CHANGELOG text names TypeScript projects; Open Decision 4, default (a) applied.                                                                      |
| C2  | Major | S5-ZO-M2, S6-CO-1, S7-DC-M6, S8-F2                              | PROPOSE FIX                                                             | The precondition `webapp/manifest.json` was stated only in a test cell. The owner's reproduction ("Keep webapp/ and set the UI5 resource path to ui/") is this layout. Refusing all non-`webapp` folders (S5-ZO-M2 option a) would fail probe 035-E.1, so support stays and is stated as partial.                                                                                                                                           | Input line; Goals bullet 2; User Story 1 (precondition, which manifest gives the id); Non-Goals; Open Decision 2 states the cost of (b).                                                                                                                                                        |
| C3  | Major | S5-ZO-N6, S5-IC-2, S7-DC-M1, S8-F3                              | PROPOSE FIX + ESCALATE                                                  | Valid: the two-document form lost the folder. Fix: `layout()` splits at bare `---`/`...` lines and reads each document; the folder is known when exactly one project document exists (matches `@ui5/project`). The remaining "unknown folder" behaviour is an owner decision. Refusing would block projects that deploy today.                                                                                                              | New FR-016; Edge Cases (two documents, unreadable `ui5.yaml`); Goals bullet 2; Risks row 1 widened; Key Entities `web?`; Phase 3 `layout()` steps 2-3; Open Decision 5, default (a) applied.                                                                                                    |
| C4  | Major | S5-IC-5, S7-DC-M2, S8-F4                                        | PROPOSE FIX                                                             | Valid: no reader checks the flag, and spec 025 moves the reader (`resolveBundle()` takes the `const kept = …` statement verbatim). `keptBuild()` replaces the expression in place with no new line, wherever the statement lives.                                                                                                                                                                                                           | New FR-015; Proposed Architecture item 3; Alternatives "Check `rebuild` only in `previewEnd()`" rejected; Phase 4 `keptBuild()` and the grep rule; test `a stored bundle that is not reusable is never taken`.                                                                                  |
| C5  | Major | S5-ZO-M3, S6-CO-4, S7-DC-N1, S8-F5                              | PROPOSE FIX                                                             | FR-014 overclaimed for bases outside the root. The two mechanisms answer different questions, and the spec now says which. `REBUILD.extends` stays because the owner's plan names `extends` (Trap 2). `ui5-workspace.yaml` is traced to "external configuration".                                                                                                                                                                           | FR-014 narrowed; Proposed Architecture paragraph "Why both mechanisms"; Problem Statement bullets; Source Traceability row for custom task / external configuration.                                                                                                                            |
| C6  | Major | S5-ZO-M4, S7-DC-M7, S8-F6, S9-IR-N4, S9-CB-N6                   | PROPOSE FIX                                                             | Valid: concurrent `sourceDirs()` on one map, no `node_modules` filter on `ui5.yaml`, patterns untestable. The `RelativePattern` design is kept (FR-009 is the owner's Trap 3). Refreshes are now chained, the map is built and swapped in one step, and the fake records patterns so the in-memory editor can assert them. The static `**/*` alternative was considered and rejected: it would re-render the views on every workspace save. | New FR-017; Phase 5 code (`next` map, `refresh()` chain, filter); fake `pattern`/`disposed`/`watchers`; test `the source folder named by ui5.yaml is watched and follows ui5.yaml`; SC-007.                                                                                                     |
| C7  | Major | S5-ZO-M5, S8-F7                                                 | PROPOSE FIX (partly CONTEST)                                            | The segment rule now lives once, as `safeSegment()` in `src/names.ts`, used by `safe()` and `layout()`. The real-path step is kept because `walk()` checks only the last folder for a link and gives generic texts; the spec says what it adds. Sharing a helper with `pull.ts` `inspect()` is not done: that function inspects a file for a pull, with other outcomes.                                                                     | Phase 1 step 1; Phase 3 step 6 explanation; FR-005.                                                                                                                                                                                                                                             |
| C8  | Major | S5-ZO-N3, S5-IC-3, S7-DC-M4, S8-F10                             | PROPOSE FIX                                                             | Valid. Turning a refusal into a new preview (S5-IC-3) is rejected for this job: it changes `run()`'s consent path, which specs 024-026 change first.                                                                                                                                                                                                                                                                                        | Edge case "custom task whose output differs"; Risks row; TROUBLESHOOTING row in Phase 6; Alternative "Turn a refused Deploy into a new preview" rejected.                                                                                                                                       |
| C9  | Major | S5-ZO-N2, S7-DC-M5, S7-SY-M4, S7-SY-M5, S8-F9                   | PROPOSE FIX                                                             | Absolutes replaced by checkable statements, and "standard layout" defined. A corpus test of generator files (S7-DC-M5) is replaced by the differential test (C10); a false "unreadable" only costs a build.                                                                                                                                                                                                                                 | Title; Terms (standard layout); Goals bullets 1 and 4; Risks row "Inputs no rule lists".                                                                                                                                                                                                        |
| C10 | Major | S7-DC-M8, S6-CO-13                                              | PROPOSE FIX + ESCALATE                                                  | Valid: nothing proved that the reader and the CLI agree on `paths.webapp`. Added a differential test against the project's `js-yaml` in a child process. All six Open Decisions now carry the dated default wording.                                                                                                                                                                                                                        | Assumptions; test `layout() reads paths.webapp as the UI5 CLI's js-yaml does`; Risks row; Open Decisions preamble and items 1-3.                                                                                                                                                                |
| C11 | Major | S6-CO-2, -3, -5, -6, -7, -14, -17, S7-SY-M6, S7-SY-N3, S7-SY-N5 | PROPOSE FIX                                                             | Comprehension gaps are not contested.                                                                                                                                                                                                                                                                                                                                                                                                       | New `## Terms` (deployment source, source folder, Bundle, `hash`/`digest`, not reusable, standard layout, SA-07, `$PROBES`); Problem Statement numbered flow with refusal keys; Key Entities "Messages"; User Story 2 scenario 3 quotes the sentence; "not reusable" used throughout.           |
| C12 | Major | S7-SY-M1, -M2, -M3, S7-DC-N3, S6-CO-15                          | PROPOSE FIX                                                             | Valid: planned behaviour was written as fact, and the same-length claim was wrong (`digest()` already catches it).                                                                                                                                                                                                                                                                                                                          | Edge Cases CRLF bullet ("after this job … At 0.3.4 …"); Problem Statement evidence per input; Input "simulated run"; Risks rows name the test and "Named in CHANGELOG" as a plan step.                                                                                                          |
| C13 | Major | S7-SY-M8, S7-SR-5, S7-SR-6                                      | PROPOSE FIX                                                             | Valid.                                                                                                                                                                                                                                                                                                                                                                                                                                      | Status legend; "Covered (added)", "Was Partly" and "in this audit" removed; Gate is now an H3 heading; Spec ref cells point at headings.                                                                                                                                                        |
| C14 | Major | S9-IR-M1, S9-CB-M2, -M3, -M4, S9-SY-M6                          | PROPOSE FIX                                                             | Valid.                                                                                                                                                                                                                                                                                                                                                                                                                                      | Phase 4 step 4: final `fingerprint()` signature with `web`, the exact position of the `"web"` pair, `tsconfigs()` listed on every call, non-regular matches skipped (and made not reusable by `layout()` step 10, so no new hard stop); test for a `tsconfig.x.json` created after `prepare()`. |
| C15 | Major | S9-IR-M2, S9-CB-M5                                              | PROPOSE FIX                                                             | Valid. The host case now edits the application whose build-files preview `exercise()` leaves open, adds no `webapp/manifest.json` (so the count stays 3), restores in `finally`, and asserts a stated label prefix with a precondition.                                                                                                                                                                                                     | Test Plan, `test/host.cjs` paragraph.                                                                                                                                                                                                                                                           |
| C16 | Major | S9-IR-M3, S9-CB-M6, S9-SY-N11, S9-SY-N15, S9-IR-N5              | PROPOSE FIX                                                             | Valid. The fixture is given exactly as run with the real CLI.                                                                                                                                                                                                                                                                                                                                                                               | Test Plan "Fixtures written by tests" (stamp files verbatim, `ui/` and tsconfig fixtures); answer rule for Verified vs refused Deploys; the `webapp/` note moved to the `ui/` fixture.                                                                                                          |
| C17 | Major | S6-CO-8, S9-IR-M4, S9-CB-M9, S9-SY-M7                           | PROPOSE FIX                                                             | Valid.                                                                                                                                                                                                                                                                                                                                                                                                                                      | New Phase 2 (all tests written red on the Phase 1 tree, requires inside test bodies, guard rows named); a check per phase; column renamed "Fails after Phase 1 because"; the `readSmall` table has the column.                                                                                  |
| C18 | Major | S9-IR-M5, S6-CO-9, S9-CB-N9                                     | PROPOSE FIX; CONTEST in part                                            | Anchors now quote the statement, with a grep rule and a stop condition. CONTEST the claim "`localRows()` does not exist at HEAD": `src/local.ts` line 9 imports `localRows` from `./flow` and `localEdit()` calls it (`src/flow.ts` `export function localRows`). The valid part (the build-files label comes from `localEdit()`) is fixed: the test asserts the prefix "Local files changed".                                              | Detailed Implementation Plan preamble; Phase 4 grep steps; Assumptions; watcher test row.                                                                                                                                                                                                       |
| C19 | Major | S9-IR-M6, S9-CB-M8, S9-SY-M1-M4, S5-ZO-N5, S6-CO-11, S8-F11     | PROPOSE FIX                                                             | Valid.                                                                                                                                                                                                                                                                                                                                                                                                                                      | Phase 6 rewritten: ADR text (`src/yaml.ts`), `yaml.ts` row, `build.ts` row, SECURITY wording (search, not parse), CHANGELOG lists every reason with "from a preview" and an evidence label that depends on the host case, the USER-GUIDE paragraph on edits.                                    |
| C20 | Major | S9-CB-M1, S9-IR-N1, S9-SY-N6                                    | PROPOSE FIX                                                             | Verified (`noUnusedLocals`).                                                                                                                                                                                                                                                                                                                                                                                                                | Phase 3 `ui5deploy.ts` step 1 gives the full import list.                                                                                                                                                                                                                                       |
| C21 | Major | S9-CB-M7, S9-IR-N5                                              | PROPOSE FIX                                                             | Valid: `layout()` refuses `..` before any file access, so no outside folder is needed; `JSON.stringify(os.tmpdir())` is absolute on every system.                                                                                                                                                                                                                                                                                           | Unsafe-folder test row.                                                                                                                                                                                                                                                                         |
| C22 | Major | S9-SY-M8, S9-CB-N9                                              | PROPOSE FIX                                                             | Verified. The brief's limit 115 is used everywhere.                                                                                                                                                                                                                                                                                                                                                                                         | Phase checks and Gate step 5 ("exit status 1 is expected … pass means its output names none of …"); Gate step 1 `npx prettier --write`.                                                                                                                                                         |
| C23 | Major | S9-SY-M5                                                        | PROPOSE FIX                                                             | Valid.                                                                                                                                                                                                                                                                                                                                                                                                                                      | `REBUILD` texts in Key Entities and Phase 3.                                                                                                                                                                                                                                                    |
| N1  | Nit   | S9-IR-N3, S9-CB-N1                                              | PROPOSE FIX                                                             | It fails to compile if followed literally.                                                                                                                                                                                                                                                                                                                                                                                                  | Phase 1 step 3 (`const ns` in `output()`).                                                                                                                                                                                                                                                      |
| N2  | Nit   | S9-IR-N2, S9-CB-N2                                              | PROPOSE FIX                                                             | It fails if followed literally.                                                                                                                                                                                                                                                                                                                                                                                                             | Phase 4 step 3 ("directly after `const dist = from === "dist";`").                                                                                                                                                                                                                              |
| N3  | Nit   | S9-CB-N3, S9-CB-N4, S9-SY-N8                                    | PROPOSE FIX                                                             | Behaviour checked with the real CLI.                                                                                                                                                                                                                                                                                                                                                                                                        | `source` naming; step 4 maps `undefined` (empty, `~`, `""`) to `webapp`; every terminating step says "return".                                                                                                                                                                                  |
| N4  | Nit   | S5-ZO-N4, S6-CO-10, S9-CB-N5, S9-SY-N3-N5, N7                   | PROPOSE FIX                                                             |                                                                                                                                                                                                                                                                                                                                                                                                                                             | Proposed Architecture item 1; Phase 3 move list (constants, `Detection`, comment split, `tree()` doc comment, nested helpers, import wording, phase heading).                                                                                                                                   |
| N5  | Nit   | S9-CB-N7, S7-DC-N3                                              | PROPOSE FIX                                                             | Raw comparison in source files is intended (rule 2). No existing test covers a CRLF-only save for `prepare().verify()` (the CRLF pull test covers pull).                                                                                                                                                                                                                                                                                    | FR-007 "for both deployment sources"; edge case; test row `source files: verify() sees a CRLF-only edit`.                                                                                                                                                                                       |
| N6  | Nit   | S9-CB-N8, S9-SY-N10, S9-IR-N5                                   | PROPOSE FIX                                                             | Verified at HEAD.                                                                                                                                                                                                                                                                                                                                                                                                                           | Load-order row renamed, `cwd` given, list includes `names`.                                                                                                                                                                                                                                     |
| N7  | Nit   | S9-IR-N6                                                        | PROPOSE FIX                                                             | Intended.                                                                                                                                                                                                                                                                                                                                                                                                                                   | FR-010 scoped to previews with a Deploy row; edge case; Phase 4 note.                                                                                                                                                                                                                           |
| N8  | Nit   | S7-SR-2, -3, S7-SY-N6                                           | PROPOSE FIX                                                             |                                                                                                                                                                                                                                                                                                                                                                                                                                             | User Story 3 retitled, "Why this priority" and "Independent Test" added.                                                                                                                                                                                                                        |
| N9  | Nit   | S7-SR-4                                                         | PROPOSE FIX                                                             |                                                                                                                                                                                                                                                                                                                                                                                                                                             | SC-006 (refusals) and SC-007 (watcher); the probes moved to SC-008.                                                                                                                                                                                                                             |
| N10 | Nit   | S7-SR-1                                                         | PROPOSE FIX                                                             | Cheap, and matches sibling specs.                                                                                                                                                                                                                                                                                                                                                                                                           | `## Goals & Non-Goals` with H3 children.                                                                                                                                                                                                                                                        |
| N11 | Nit   | S7-DC-N2                                                        | PROPOSE FIX                                                             |                                                                                                                                                                                                                                                                                                                                                                                                                                             | `WEB_OUTSIDE` says "spelled as on disk"; edge case names macOS; TROUBLESHOOTING row.                                                                                                                                                                                                            |
| N12 | Nit   | S7-DC-N4, S6-CO-12                                              | PROPOSE FIX                                                             |                                                                                                                                                                                                                                                                                                                                                                                                                                             | Risks row 3 and CHANGELOG list the source folder; "Incremental" glossed.                                                                                                                                                                                                                        |
| N13 | Nit   | S7-DC-N5                                                        | PROPOSE FIX                                                             |                                                                                                                                                                                                                                                                                                                                                                                                                                             | `reusable` dropped; `rebuild?` only.                                                                                                                                                                                                                                                            |
| N14 | Nit   | S7-DC-N6                                                        | PROPOSE FIX                                                             |                                                                                                                                                                                                                                                                                                                                                                                                                                             | SC-008 marked owner-side evidence; each probe check is mapped to a repository test in Source Traceability.                                                                                                                                                                                      |
| N15 | Nit   | S5-ZO-N1, S8-F8                                                 | DECLINE                                                                 | The project's specs name functions in requirements, and the brief asks for exact signatures and insertion points. FR-013 was reworded to lead with the behaviour.                                                                                                                                                                                                                                                                           | FR-013 reworded only.                                                                                                                                                                                                                                                                           |
| N16 | Nit   | S5-IC-4                                                         | ESCALATE                                                                | An owner decision on scope.                                                                                                                                                                                                                                                                                                                                                                                                                 | Alternative listed as not adopted; Open Decision 6, default (a) applied.                                                                                                                                                                                                                        |
| N17 | Nit   | style nits listed in the consolidated report                    | PROPOSE FIX for most; DECLINE "Given … Then" without When (house style) |                                                                                                                                                                                                                                                                                                                                                                                                                                             | Filler removed, "six modules" corrected to five places, Risks fragment completed, CLI claim versioned, "Factory surfaces" reworded as Reviews, job record named and `factory/*` exclusion narrowed, empty-diff wording.                                                                         |
| N18 | Nit   | S6-CO-14                                                        | PROPOSE FIX                                                             |                                                                                                                                                                                                                                                                                                                                                                                                                                             | Problem Statement explains `ui5-workspace.yaml`; FR-002 and `layout()` step 3 cover a missing or non-application `ui5.yaml`.                                                                                                                                                                    |
| N19 | Nit   | S9-SY-M7, S9-IR-N5                                              | PROPOSE FIX                                                             |                                                                                                                                                                                                                                                                                                                                                                                                                                             | Column added; answer rule stated once.                                                                                                                                                                                                                                                          |
| N20 | Nit   | S7-SY-N4                                                        | PROPOSE FIX                                                             | FR-005 refused a `.` segment while an edge case accepted `./webapp`.                                                                                                                                                                                                                                                                                                                                                                        | FR-005 states the normalisation (one leading `./`, trailing `/`) first.                                                                                                                                                                                                                         |

N20 was missing from the first version of the consolidated report's matrix; it was added there.

## Counts

- PROPOSE FIX applied: 23 Major groups and 18 Nit groups (N1-N14, N17 except its house-style part, N18-N20). Of these, C1, C3 and C10 also carry owner defaults.
- CONTEST: 1 partial (C18, the `localRows()` claim) and 1 partial (C7, sharing with `pull.ts`).
- ESCALATE (owner defaults applied on 2026-12-17): Open Decisions 1-6. Items 4, 5 and 6 are new, from C1, C3 and N16.
- DECLINE: N15 and the "Given … Then" house-style part of N17.
- Remaining unaddressed: none before the re-audit.

## Stage 9 re-audit (the one re-audit allowed, on the resolved spec)

**Target:** DetailedRange lines 269-596 of the resolved spec. **Reviewers:** implementation_readiness, codebase_details (implementation-readiness-standard) and style. All three ran as fresh `claude -p` processes and completed.

| Reviewer                 | Blocker | Major | Nit | Verdict                                                                |
| ------------------------ | ------- | ----- | --- | ---------------------------------------------------------------------- |
| implementation_readiness | 0       | 6     | 9   | Not yet passing the Zero-Decision Rule                                 |
| codebase_details         | 0       | 4     | 13  | No statement about current code contradicted, except the points listed |
| style                    | 0       | 4     | 10  | Prose dry; contradictions found                                        |

The re-audit confirmed that both grep anchors in `src/deployment.ts` occur exactly once at the working tree. It also confirmed the move list, the load-order chain, the 0.3.4 key order, the `build`-before-`local` order of `reviewMismatch()`, and every doc anchor.

No Blocker remains. Under the brief, residual findings are recorded as accepted. Several re-audit Majors would make a step fail if followed literally, so small text fixes were applied for them. These fixes are **not re-audited**; the cap of one re-audit is reached.

### Fixes applied after the re-audit (not re-audited)

| Re-audit finding                                                                                                      | Fix in spec.md                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| IR-M1, CB-M1, SY-1: Phase 3 check "`npm test` passes" cannot hold                                                     | Phase 3 check names the Phase 2 rows that stay red until Phases 4 and 5.                                                                                                                                                                                                                                                                                                                               |
| IR-M2, CB-M2: a linked or folder `ui5-workspace.yaml` became a hard stop in `fingerprint()`                           | `sortOut()` splits the extra inputs: regular files are hashed; a link or folder enters the fingerprint as a fixed marker (so it never stops the run, and its appearance after a preview still fails `verify()`); `layout()`'s rebuild reason also applies. A linked `tsconfig.json` keeps the 0.3.4 stop for build files, as stated. The fingerprint row asserts the linked `ui5-workspace.yaml` case. |
| IR-M3, CB-M3, SY-3, CB-N12: `until` unreachable; host case has no phase and no Gate step; it writes a tracked fixture | `until` moves to module level; host case is written in Phase 5 step 6; Gate step 4 runs `npm run host` or records pending, checks `git status --porcelain test/`, and decides the CHANGELOG label; Test hygiene exemption stated.                                                                                                                                                                      |
| IR-M4, CB-N11: the `node_modules` watcher assertion could not fail                                                    | The step now runs while the `ui/` watcher is live, with a stated wait, a watcher count and a same-object check, for `node_modules` and `.git`.                                                                                                                                                                                                                                                         |
| IR-M6, CB-N8: `layout()` may exceed 115 lines                                                                         | Helpers `documents()`, `folder()` and `tsconfig()` are pre-assigned with signatures. This also gives the `Node` import a use (IR-N6, CB-N7).                                                                                                                                                                                                                                                           |
| CB-M4: commit boundaries                                                                                              | Phase 1 is its own commit with a message; Phases 2-6 are committed after the Gate.                                                                                                                                                                                                                                                                                                                     |
| SY-2: absolute ADR "Why"                                                                                              | Calibrated.                                                                                                                                                                                                                                                                                                                                                                                            |
| SY-4, IR-N1, CB-N1: ARCHITECTURE diagram contradiction                                                                | Scope says the diagram is unchanged.                                                                                                                                                                                                                                                                                                                                                                   |
| CB-N2, SY-8: symbol lists incomplete                                                                                  | `tsconfigs()`, `sortOut()`, `raw` and the imports are listed; Gate step 6 covers every function the job creates or edits.                                                                                                                                                                                                                                                                              |
| CB-N3, SY-6                                                                                                           | `safeSegment` removed from the Phase 2 list.                                                                                                                                                                                                                                                                                                                                                           |
| CB-N4, SY-13 (readSmall)                                                                                              | Flag `constants.O_NOFOLLOW ?? 0`; ENOENT at any step → `"missing"`.                                                                                                                                                                                                                                                                                                                                    |
| IR-N4, CB-N5, SY-13 (markers)                                                                                         | Two regular expressions after `trimEnd()`.                                                                                                                                                                                                                                                                                                                                                             |
| IR-N5, CB-N6, SY-13 (step 10)                                                                                         | Exact name `tsconfig.json`; the first reason ends the step.                                                                                                                                                                                                                                                                                                                                            |
| IR-N7, CB-N9                                                                                                          | Unsafe-folder row compares with the literal text; differential row runs on the `ui/` fixture; red cell covers `a//b`.                                                                                                                                                                                                                                                                                  |
| IR-N8, CB-N10                                                                                                         | `distWorkspace` sets `extensionMode`; `distPreview` passes `{ label: "", root }`.                                                                                                                                                                                                                                                                                                                      |
| IR-N9 (part)                                                                                                          | `$PROBES` unset → step recorded as skipped.                                                                                                                                                                                                                                                                                                                                                            |
| SY-5, SY-9, SY-11, SY-12, SY-14 (prettier)                                                                            | "`values` … unchanged"; thresholds explained in Phase 1; SECURITY sentence scoped; TROUBLESHOOTING "Usually"; one prettier step (Gate step 1).                                                                                                                                                                                                                                                         |

### Residual findings accepted (not fixed)

- **IR-M5 (Major), test coverage of secondary branches.** No row covers: a linked, oversized or non-UTF-8 `ui5.yaml`; a `%` directive and a `--- text` line; `project-shim`; a non-text `paths.webapp`; backslash and drive-letter values; the "other error" branch of `ui5-workspace.yaml`; the `\u` escape; a linked or oversized root `tsconfig*.json`; `ui5-workspace.yaml` and the `web` value in the fingerprint; removal of a root `tsconfig*.json`; source files with an unknown folder not refused (Open Decision 5); a burst of `ui5.yaml` events (FR-017).
  - The main paths of each step are tested. The implementer should add these inputs to the existing `layout:` row and the fingerprint row. The implementer should add them to the job record as the first follow-up.
- **CB-N13, IR-N9, SY-10, SY-14 (Nits).** Open items:
  - insertion points of the new doc rows and of the CHANGELOG entry;
  - the four ADR "Rejected" lines (their reasons are in Alternatives Considered);
  - the job folder name;
  - one list of rebuild conditions shared by USER-GUIDE, CHANGELOG and ARCHITECTURE;
  - the basis of the host case's 1500 ms wait;
  - test-name and cell-format wording;
  - who runs the code and security reviews.
- **CB-N13 (part).** After Phase 3, the 2026-12-15 ADR's sentence "The file is read by a reader in `src/ui5deploy.ts`" is out of date. This plan does not touch that ADR. The owner may correct it together with the `CLAUDE.md` listing (Open Decision 3).
- **SY-13 (part).** The wording "the one function whose body changes" for `tree()` was not adopted. The export list states which names gain `export`.

### Final state

- Spec: 598 lines; Spec Kit sections, EGM sections, `## Source Traceability` (updated) and `## Detailed Implementation Plan` as the last top-level heading.
- No Blocker at any stage or in the re-audit.
- Open Decisions 1-6 carry owner defaults applied on 2026-12-17.

### Re-audit reports (verbatim)

#### implementation_readiness

##### Implementation Readiness Review: `specs/027-ui5-input-fingerprint/spec.md`, lines 269-596

**Mode:** REVIEW. **Standard:** implementation-readiness-standard.md.

**Verdict:** Not yet passing the Zero-Decision Rule. There are no Blockers, 6 Major findings and 9 Nits.

The anchors I checked against the working tree all hold:

- The two grep statements in `src/deployment.ts` each occur exactly once.
- The `inputs()` closure and the `output()` block in `prepare()` match the plan's description.
- The reader symbols listed for the move exist in `src/ui5deploy.ts`.
- `src/names.ts` is a leaf module.
- `noUnusedLocals` and `noUnusedParameters` are on.
- The doc anchors exist in `CHANGELOG.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md` and `ARCHITECTURE.md`.
- The three fixture `ui5.yaml` files are inside the reader's subset, with no `tsconfig*.json` or `ui5-workspace.yaml`, so standard-layout tests and traces should be unaffected.

Nothing was compiled or run; this is a read-only audit.

##### Major

##### M1. Phase 3's check cannot be met

- **Scope:** "Phase 3 - The reader as a leaf module…", Check paragraph.
- **Quote:** "`npm test` passes; traces unchanged."
- **Problem:** Phase 2 commits every Test Plan row as failing. After Phase 3, `prepare()` still does not call `layout()` (the Phase 3 heading says so), and `keptBuild` and the watcher do not exist. The `dist mode: …` rows, the CRLF rows, the fingerprint row and every `test/commands.test.cjs` row are therefore still red. The implementer must either stop the job or ignore the check. Phase 4 words this correctly ("pass except the watcher rows of Phase 2").
- **Recommendation:** Replace with "`npm test` passes except these Phase 2 rows: …" and name them, as Phase 4 does. State the same expectation for Phase 2 itself, since the standard requires each phase to leave a testable tree.

##### M2. A non-regular `ui5-workspace.yaml` gets two contradictory outcomes

- **Scope:** Phase 3 `layout()` step 9 and Phase 4 `src/build.ts` step 4.
- **Quote:** "`ui5-workspace.yaml` missing is skipped by today's ENOENT rule."
- **Problem:** Step 9 turns any existing `ui5-workspace.yaml` (file, link or folder) into `REBUILD.workspace`, meaning "build again". Step 4 then adds the same path to `keys`. Today's loop calls `regular(k)`, which throws `Shown("Expected regular file")` for a link or folder, and only ENOENT is swallowed. So `prepare()` stops Preview, for both deployment sources, with a text the plan never names. This is a new stop for a source-files project that deploys today. `tsconfigs()` explicitly skips non-regular matches; the workspace file has no such rule. A linked `tsconfig.json` in build-files mode behaves the same way, so the `REBUILD.tsconfig` rule is unreachable for it.
- **Recommendation:** Decide and write the outcome: either skip a non-regular `ui5-workspace.yaml` in `fingerprint()` (so `layout()`'s reason governs), or keep the stop and name its message. Add a test row for a linked or folder `ui5-workspace.yaml` in each deployment source.

##### M3. The host case has no phase and no gate step, and its helper is out of reach

- **Scope:** "Test Plan", `test/host.cjs` paragraph; "Gate".
- **Quote:** "wait with the existing `until` helper for a row whose label starts with "Local files changed""
- **Problem:**
  - `until` is a `const` local to `localEdit()` in `test/host.cjs`. A new `sourceFolder(api)` cannot call it; hoisting it or duplicating it is left to the implementer.
  - No phase says when `test/host.cjs` is edited, and no Gate item runs `npm run host`, although the CHANGELOG label in Phase 6 depends on "if the host case ran".
  - The case edits the tracked `test/dist-app/ui5.yaml` and creates `test/dist-app/ui/` in the working tree. That contradicts "No test writes outside its temporary folder", and a killed run leaves the fixture dirty for `test/dist.test.cjs`.
- **Recommendation:** Say "move `until` to module level in `test/host.cjs`" (or give its body). Add the `host.cjs` edit to a named phase. Add a Gate item: "`CODE_BIN` set → `npm run host`; unset → record pending". Exempt the host case from the hygiene sentence, and add a `git status --porcelain test/dist-app` check after it.

##### M4. The `node_modules` watcher assertion cannot fail as written

- **Scope:** "Test Plan", `test/commands.test.cjs` table, row `the source folder named by ui5.yaml is watched and follows ui5.yaml`.
- **Quote:** "A `ui5.yaml` touched below `node_modules` creates no new watcher."
- **Problem:** In the row's order, this step runs after `ui5.yaml` was restored and the `ui/` watcher is gone. A refresh at that point creates no watcher either, so the assertion passes with or without the `node_modules` filter. It also names no wait before concluding "no new watcher". The FR-017 ignore rule is effectively untested.
- **Recommendation:** Move the step to while `ui/` is still watched. Record `ed.watchers.length`, touch `<root>/node_modules/x/ui5.yaml`, wait a stated time (for example the same 50 × 20 ms), and assert that the length is unchanged and the same watcher object is still live. Add the `.git` case.

##### M5. Branches the plan specifies but no Test Plan row covers

- **Scope:** "Test Plan", tables for `test/dist.test.cjs` and `test/commands.test.cjs`.
- **Quote:** "`layout: inputs FioriOps cannot list make the build not reusable`"
- **Problem:** These steps have no assertion, so the implementer must either invent tests or ship them untested:
  - `layout()` step 1: a linked, oversized or non-UTF-8 `ui5.yaml`.
  - Step 2: a `%` directive, and a `--- text` marker line.
  - Step 3: `project-shim`.
  - Step 4: a non-text `paths.webapp` value, which goes to `must(false)`.
  - Step 5: a backslash, and a drive-letter path on non-Windows.
  - Step 9: the "any other error" branch.
  - Step 10: the `\u` escape (FR-002), and a linked or oversized `tsconfig*.json`.
  - Phase 4 step 4: `ui5-workspace.yaml` in the fingerprint (created after the preview, both sources), `values.push("web", web)` (FR-008), and removal of a root `tsconfig*.json` (spec Edge Cases).
  - Open Decision 5: source files with an unknown folder are not refused.
  - FR-017: one refresh at a time, and the folder list replaced in one step.
  - Phase 2 names a `safeSegment` export for tests, but no row uses it.
- **Recommendation:** Add these inputs to the existing `layout:` row, and add fingerprint rows for the workspace file, the `web` value and tsconfig removal. Add one row that fires several `ui5.yaml` touches in a burst and asserts exactly one live `ui/` watcher at the end.

##### M6. The Gate caps `layout()` at 115 lines but the plan gives no decomposition

- **Scope:** "Gate" item 5; Phase 3 "Steps of `layout(root)`".
- **Quote:** "pass means its output names none of `prepare`, `previewEnd`, `watchEdits`, `fingerprint`, `output`, `layout`."
- **Problem:** `layout()` is specified as one function of 11 steps: document split, per-document parse, the path rule, realpath, a `readdir` loop and several try/catch arms. Prettier-formatted, I estimate it lands near or above 115 lines. Other functions get named helpers (`fingerprint`, `output`, `tsconfigs`); `layout()` only gets the local `must`. If it runs over, how to split it and what to name the parts is the implementer's decision.
- **Recommendation:** Pre-assign helpers in `src/ui5project.ts`, for example `documents(source)` for step 2, `folder(root, raw)` for steps 5-6 and `tsconfig(root)` for step 10, each with a signature and doc comment.

##### Nit

##### N1. Target Scope contradicts Phase 6 on ARCHITECTURE

- **Scope:** "Target Scope & File Boundary" versus "Phase 6".
- **Quote:** "`ARCHITECTURE.md` (module table and diagram node)"
- **Problem:** Phase 6 says "The diagram node `Build[...]` is unchanged." The position of the new module-table row is also not given.
- **Recommendation:** Drop "and diagram node" and name the row it follows.

##### N2. Formatting scope would reflow whole docs

- **Scope:** "Phase 6" Check; "Gate" item 1.
- **Quote:** "`npx prettier --write` on every created or changed file."
- **Problem:** `npm run lint` checks only `src` and `test/*.cjs`. The "Setup" table in `TROUBLESHOOTING.md` is unpadded, so `prettier --write` would rewrite every table in that file, a change outside the stated file boundary.
- **Recommendation:** Limit the command to `src/*.ts`, `test/*.cjs` and the new ADR, or state that the docs reflow is accepted.

##### N3. Phase 5 has no pre-edit anchor check

- **Scope:** "Phase 5 - The watcher".
- **Quote:** "Inside `watchEdits()`, before `inside`:"
- **Problem:** The plan's opening rule and the spec's Risks row promise a grep-and-stop for Phase 5. The phase contains none, although earlier jobs change `src/extension.ts`.
- **Recommendation:** Add one, for example: grep `const watcher = v.workspace.createFileSystemWatcher("**/webapp/**");` and `const r = relative(join(root, "webapp"), f);`, each exactly once, else stop.

##### N4. Document-marker rule leaves cases open

- **Scope:** Phase 3, `layout()` step 2.
- **Quote:** "A line equal to `---` or `...`, optionally followed by spaces and a `#` comment, ends the current document."
- **Problem:** A marker followed only by trailing spaces, and `---#c` with no space, fit neither this sentence nor the "unreadable" sentence clearly.
- **Recommendation:** Give the two regular expressions, for example separator `/^(---|\.\.\.)( +(#.*)?)?$/` and unreadable `/^(---|\.\.\.) /` otherwise.

##### N5. Step 10 precedence and name matching are unstated

- **Scope:** Phase 3, `layout()` step 10.
- **Quote:** "For `tsconfig.json`, a Buffer whose `latin1` text contains `"extends"` or `\u` → `REBUILD.extends`."
- **Problem:** It does not say whether the loop stops at the first reason. `tsconfig.json` with `"extends"` sorts before a folder named `tsconfig.x.json`, so "first wins" and "last wins" give different texts. The listing regex is `/i`, but it is not said whether the `tsconfig.json` test is exact-case. Phase 4's `tsconfigs()` uses `.+` with `/i`, so a `TSCONFIG.JSON` on a case-sensitive disk is in neither `names` nor `extra`.
- **Recommendation:** State "the first reason ends the loop" and "the name is compared exactly" (or lower-cased).

##### N6. `Node` import may be unused in `src/ui5project.ts`

- **Scope:** Phase 3, "New `src/ui5project.ts`. Imports:".
- **Quote:** "and from `./yaml`: `Node`, `at`, `readSmall`, `text`, `tree`."
- **Problem:** No step says where `Node` is used. With `noUnusedLocals`, an unused import fails the build, which the plan itself warns about for `ui5deploy.ts`.
- **Recommendation:** State the use (for example `const docs: Node[]`) or drop the import.

##### N7. Two Phase 2 details do not match the instructions

- **Scope:** "Phase 2 - Failing tests first"; `test/dist.test.cjs` table.
- **Quote:** "Generic build-failure text for the first three; the link and `UI` build."
- **Problem:** The same row requires `WEB_OUTSIDE` "inside the test" from a module that does not exist yet. The recorded red reason will be a missing module, not the cell's text.
- **Recommendation:** Compare against the literal text in that row, or change the cell.
- **Related:** In the differential row (`layout() reads paths.webapp as the UI5 CLI's js-yaml does`), the listed `webapp: ui` forms need an existing `<dir>/ui`, or `layout()` throws `WEB_OUTSIDE`. The row should say it uses the `ui/` fixture and where each fragment goes.

##### N8. `distWorkspace` steps and the fake's record are incomplete

- **Scope:** "Test Plan", `test/commands.test.cjs` helper paragraph; Phase 5 step 5.
- **Quote:** "`load(ed)`, `await api.refresh`. It returns `{ ed, root, st, api }`."
- **Problem:** The listed steps omit `ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test`, which `setup()` sets "for api.edits" and which `settled(api)` in the watcher rows needs. "like `setup()`" may cover it, but the explicit list reads as complete. Also, `ed.watchers` will hold string patterns for the two glob watchers, so the row's `pattern.baseUri.fsPath` must skip those; the plan does not say so.
- **Recommendation:** Add the `extensionMode` line to the list, and write the row's check as `w.pattern?.baseUri?.fsPath`.

##### N9. ADR text and two environment names are left open

- **Scope:** "Phase 6", ADR bullet; "Gate" items 7 and 9.
- **Quote:** "Rejected: one line each for"
- **Problem:** Decision and Why are given verbatim; the four Rejected lines are left to compose. `$PROBES` unset and the `<job>` folder name of "the job record" have no stated handling.
- **Recommendation:** Write the four lines. Add "if `$PROBES` is unset, record item 7 as skipped in the handoff". Name the job folder.

#### codebase_details

##### Codebase Details review: `specs/027-ui5-input-fingerprint/spec.md`, lines 269-596

**Mode:** REVIEW, against the Implementation Readiness Standard.

**Verdict:** no Blocker; 4 Major and 13 Nit findings. The plan's statements about current code hold, apart from the points below. Nothing was executed, so every "checked on 2026-12-17" claim in the plan is unverified.

##### Major

##### M1. The Phase 3 checkpoint cannot be met as written

- **Severity:** Major
- **Citation:** "Phase 3 - The reader as a leaf module…", Check: "`npm test` passes; traces unchanged."
- **Problem:** Phase 2 adds every Test Plan row first. `npm test` runs `node --test test/*.test.cjs` (`package.json`), so it includes the rows that only Phase 4 and Phase 5 turn green. Those are the `ui/` source folder, CRLF, tsconfig fingerprint, unsafe folder, `keptBuild` and watcher rows. Phase 4's own check says "pass except the watcher rows of Phase 2", which confirms the Phase 3 wording is wrong. The implementer must guess which red rows are allowed, and the standard requires each phase to end in a defined testable state.
- **Recommendation:** List by name the rows that may still fail after Phase 3, and say that all other tests pass. Do the same for Phase 2.

##### M2. A non-regular `ui5-workspace.yaml` or `tsconfig.json` stops Preview, while `layout()` says it only prevents reuse

- **Severity:** Major
- **Citation:** "Phase 4 - Use the layout in `prepare()`…", `src/build.ts` step 4: "`ui5-workspace.yaml` missing is skipped by today's ENOENT rule."
- **Problem:** The fingerprint loop calls `regular(k)` before hashing (`src/build.ts:79-81`, `321-327`). For a link or a folder it throws `Shown("Expected regular file")`; only ENOENT is skipped. After step 4, a `ui5-workspace.yaml` that is a link or folder therefore makes `prepare()` fail for both deployment sources. Step 9 of `layout()` ("any other error → `REBUILD.workspace`") and the reason text "is present or could not be checked" describe a rebuild, not a refusal. The same conflict exists for `tsconfig.json` itself with build files:
  - It stays in `names`, so `regular()` throws for a link.
  - `tsconfigs()` excludes it through `.+`, so the "non-regular matches are skipped" rule does not cover it.
  - Step 10 of `layout()` nevertheless assigns it `REBUILD.tsconfig`.

  No test row covers either case, and the terse text is not in TROUBLESHOOTING.

- **Recommendation:** Decide and state the outcome for both files: either keep the stop (and document and test it) or skip non-regular files (and rely on the rebuild reason). Add a `prepare()`-level row for each.

##### M3. The `until` helper the host case relies on is not reachable

- **Severity:** Major
- **Citation:** "Test Plan", `test/host.cjs` paragraph: "wait with the existing `until` helper for a row whose label starts with \"Local files changed\""
- **Problem:** `until` is a `const` inside `localEdit(api)` (`test/host.cjs:173-177`). A new top-level `sourceFolder(api)` cannot call it. The plan does not say whether to hoist it, copy it or pass it in.
- **Recommendation:** State the exact edit, for example "move `until` to module level, unchanged, and use it from both functions".

##### M4. Commit boundaries are not defined

- **Severity:** Major
- **Citation:** "Phase 1 - Behaviour-preserving extraction (build green, traces unchanged)"; "Gate" item 9: "job and commit"
- **Problem:** The execution plan (rule under §1.1 and master-prompt item 1) requires that a function of 120 lines or more is first reduced by "a behavior-preserving helper/module extraction commit" before new logic is added. The plan has no commit step in any phase. It is undefined whether Phase 1 is its own commit, whether the red tests of Phase 2 are committed, and what "commit" in the handoff refers to.
- **Recommendation:** Add a commit instruction and message to Phase 1, and say for each later phase whether it commits. Say explicitly that the red Phase 2 state is or is not committed.

##### Nit

##### N1. Target Scope and Phase 6 disagree about the ARCHITECTURE diagram

- **Citation:** "Target Scope & File Boundary": "`ARCHITECTURE.md` (module table and diagram node)"; "Phase 6": "The diagram node `Build[...]` is unchanged."
- **Problem:** One says the node is modified, the other that it is not. The `Config[...]` node names `ui5deploy.ts`, and nothing says whether the new modules appear in the diagram.
- **Recommendation:** Remove "and diagram node" from the scope, or name the node and its new text.

##### N2. The `src/build.ts` symbol list is incomplete

- **Citation:** "Target Scope & File Boundary": "`src/build.ts` (`safe()`, `sources()`, `prepare()`, new `fingerprint()` and `output()`)"
- **Problem:** Phase 4 also adds module-level `tsconfigs()` and `raw`, plus the `./ui5project` import. A write allowlist built from this line would reject them.
- **Recommendation:** Add `tsconfigs()`, `raw` and the import lines.

##### N3. `safeSegment` is not a new export at Phase 2

- **Citation:** "Phase 2 - Failing tests first": "or a new export (`keptBuild`, `safeSegment`)"
- **Problem:** Phase 1 step 1 already adds `safeSegment`. No Test Plan row can fail for its absence.
- **Recommendation:** Drop `safeSegment` from that sentence.

##### N4. `readSmall()` is not exactly "the same steps as today"

- **Citation:** "Phase 3", `src/yaml.ts` step 3: "`open` with `O_RDONLY | O_NOFOLLOW`" and "`lstat` (ENOENT → `\"missing\"`…) … any other error → `\"could not be read\"`"
- **Problem:** Two details differ from the current code:
  - Today the flag is `constants.O_NOFOLLOW ?? 0`, because it is undefined on Windows (`src/ui5deploy.ts:393`).
  - Today ENOENT from any call in the `try`, including `open`, gives the "missing" result (`src/ui5deploy.ts:406-409`). The plan ties ENOENT to `lstat` only, so a file removed between `lstat` and `open` would change `readTarget()`'s note from none to "could not be read".
- **Recommendation:** Quote the flag expression, and state "ENOENT from any step → `\"missing\"`".

##### N5. Document-marker rule leaves a gap

- **Citation:** "Phase 3", `layout()` step 2: "A line equal to `---` or `...`, optionally followed by spaces and a `#` comment"
- **Problem:** A marker followed only by trailing spaces fits neither this rule nor clearly the "followed by a space and anything else" rule. The existing `scan()` trims the end before testing (`src/ui5deploy.ts:66-73`).
- **Recommendation:** Give the two regular expressions, applied after `trimEnd()`.

##### N6. Precedence of the two tsconfig reasons is not stated

- **Citation:** "Phase 3", `layout()` step 10: "a string result → `REBUILD.tsconfig`. For `tsconfig.json`, a Buffer whose `latin1` text contains…"
- **Problem:** Three things are left open:
  - Names are visited sorted, so `tsconfig.base.json` comes before `tsconfig.json`. The plan does not say whether the loop stops at the first reason or which reason wins when both apply.
  - The match is case-insensitive, but "for `tsconfig.json`" does not say whether that comparison is too.
  - The pattern here is `.*` and in `tsconfigs()` it is `.+`; only the latter is explained.
- **Recommendation:** State "the first reason found ends the loop" (or the fixed precedence) and the exact name comparison.

##### N7. An imported name in `src/ui5project.ts` may be unused

- **Citation:** "Phase 3": "and from `./yaml`: `Node`, `at`, `readSmall`, `text`, `tree`"
- **Problem:** `noUnusedLocals` is on (`tsconfig.json:6`). No step of `layout()` requires the type `Node`, so the build fails unless the implementer adds an annotation or drops the import.
- **Recommendation:** Say where `Node` is used, or remove it from the import list.

##### N8. `layout()` has no fallback for the length gate

- **Citation:** "Gate" item 5: "names none of `prepare`, `previewEnd`, `watchEdits`, `fingerprint`, `output`, `layout`"
- **Problem:** `layout()` is specified as one function of eleven steps. If its formatted body exceeds 115 lines, the implementer must design the split. `watchEdits()` grows from 60 to roughly 108 lines by the plan's own code, which leaves little margin.
- **Recommendation:** Name the helpers to split out (for example the document split and the tsconfig scan) in advance.

##### N9. The differential test is underspecified

- **Citation:** "Test Plan", row "`layout() reads paths.webapp as the UI5 CLI's js-yaml does`"
- **Problem:** `layout()` step 6 throws `WEB_OUTSIDE` unless `ui/` exists, but the row does not say the folder is created. The child script is described in prose only, including which document it takes and how it prints an empty value.
- **Recommendation:** State "with `ui/` copied" and give the script text.

##### N10. `distWorkspace()` and `distPreview()` omit two details of the helpers they copy

- **Citation:** "Test Plan": "then like `setup()`: catalogue entry … `load(ed)`, `await api.refresh`" and "run `fdm.preview`"
- **Problem:**
  - `setup()` also sets `ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test` (`test/commands.test.cjs:47`). Without it `api.edits` is absent (`src/extension.ts:631-640`) and `settled(api)` throws in the two watcher rows.
  - `preview()` runs the command with `{ label: "", root }` (`test/commands.test.cjs:56`). Without that argument the single-root run may still work, but the plan does not say.
- **Recommendation:** Add both to the enumerated steps.

##### N11. The "no new watcher" assertion has no stated wait

- **Citation:** "Test Plan", row "`the source folder named by ui5.yaml is watched and follows ui5.yaml`": "A `ui5.yaml` touched below `node_modules` creates no new watcher."
- **Problem:** A refresh is asynchronous and always replaces the watchers. Absence can only be asserted after a defined wait or after awaiting something. The other two steps define a poll; this one does not.
- **Recommendation:** State the wait (for example the same 50 × 20 ms) and the comparison (length of `ed.watchers` unchanged).

##### N12. The host case writes into a tracked fixture

- **Citation:** "Test Plan": "No test writes outside its temporary folder." versus the `test/host.cjs` paragraph: "copy `webapp` to `ui` … append the `ui/` block"
- **Problem:** `npm run host` opens the repository's own `test` folder (`test/run.cjs:23`). `api.history()[0].root` is therefore a tracked fixture that the dist and command tests copy. The case changes its `ui5.yaml` and adds `ui/`. A killed run leaves the fixture changed. The existing `localEdit()` case sets the precedent with one untracked file, but the plan's hygiene sentence does not exempt the host case.
- **Recommendation:** Exempt the host case explicitly, and add a `git status` check for that fixture to the Gate.

##### N13. Phase 6 leaves placements and some wording open, and one untouched ADR becomes inaccurate

- **Citation:** "Phase 6 - Docs and ADR": "three rows", "new module-table row", "one line each for …"
- **Problem:**
  - The position of the new rows in the "Setup" table, of the module-table row and of the CHANGELOG entry under `## Unreleased` is not given.
  - The four "Rejected" lines of the ADR are left to the implementer to write.
  - The 2026-12-15 ADR, marked "Not touched", says "The file is read by a reader in `src/ui5deploy.ts`". After Phase 3 the reader lives in `src/yaml.ts`.
- **Recommendation:** Give the insertion points ("after the row …") and the four lines verbatim. Either allow the one-sentence ADR correction or note the drift for the owner next to the `CLAUDE.md` note.

##### Verified without finding

- `prepare()` is 140 lines and `planStage()` is 150 lines.
- Both grep anchors in `src/deployment.ts` occur exactly once.
- The list of symbols moved to `src/yaml.ts` matches `src/ui5deploy.ts`, and the remaining exports the tests use (`detect`, `readTarget`, `MAX_YAML_BYTES`, `DROPPED`, `logged`) stay.
- The import chain is as described: `config.ts` imports `build.ts`, and `ui5deploy.ts` reads `FORBIDDEN` at load.
- The 0.3.4 fingerprint key order in the test row matches `inputs()`.
- `reviewMismatch()` reports `build` before `local`.
- A configured `source` suppresses the source question.
- The closed-gate patch touches only files listed as "Not touched".
- All doc anchors exist: "For build files", "Changes to Deploy follows your edits.", "Workspace code", table "Setup", `## Unreleased`.

#### style

##### Style review (Mode: REVIEW): `specs/027-ui5-input-fingerprint/spec.md`, lines 269-596

No Blocker. Four Major findings and ten Nits. The prose is dry and free of filler; the findings are contradictions and claims that do not match the plan's own steps or the repository.

##### Major

**1. Phase 3 check claims a green suite that Phase 2 made red.**

- **Affected scope:** "Phase 3 - The reader as a leaf module…", Check: "`npm test` passes; traces unchanged."
- **Rationale:** Phase 2 adds failing rows to `test/dist.test.cjs` and `test/commands.test.cjs`. Most turn green only in Phase 4 (`prepare()`, `keptBuild()`) and Phase 5 (watcher), so `npm test` cannot pass at the end of Phase 3. Phase 4 uses a calibrated form ("pass except the watcher rows of Phase 2").
- **Recommendation:** CALIBRATE. Write "`npm test` fails only in the Phase 2 rows that Phases 4 and 5 turn green", and name those rows.

**2. The ADR makes an absolute claim its own reason does not support.**

- **Affected scope:** "Phase 6 - Docs and ADR", ADR "Why": "A wrong source folder can only cost a build, never a stale upload, because anything not read means no reuse."
- **Rationale:** The "because" covers only the unread case. A folder that the reader reads wrongly leaves `rebuild` unset, and the spec's Risks table lists that case with a test as mitigation, not as impossible. The same table accepts an upload of out-of-date bytes while the confirmation is open when the folder is unknown.
- **Recommendation:** CALIBRATE. For example: "A `ui5.yaml` the reader cannot read costs a build. A misread folder is guarded by the differential test against `js-yaml`. The confirmation window for an unknown folder is accepted (Risks)."

**3. The host case relies on a helper that is out of scope, and no step writes or runs it.**

- **Affected scope:** "Test Plan", `test/host.cjs` paragraph: "wait with the existing `until` helper".
- **Rationale:**
  - `until` is a `const` declared inside `localEdit()` in `test/host.cjs`. A new `sourceFolder(api)` called from `exercise()` cannot reach it.
  - Phase 2 says "Write every row of the Test Plan", but the host case is a paragraph, not a row, and no phase assigns it.
  - The Gate has no `npm run host` step. The Phase 6 CHANGELOG label ("if the host case ran") therefore depends on a result no step produces, and Phase 6 comes before the Gate.
- **Recommendation:**
  - State "move `until` to module level" (or redeclare it).
  - Name the phase that edits `test/host.cjs`.
  - Add a Gate step "`npm run host`, or record pending", and place the choice of CHANGELOG label after it.

**4. Scope and Phase 6 contradict each other on the ARCHITECTURE diagram.**

- **Affected scope:** "Target Scope & File Boundary": "`ARCHITECTURE.md` (module table and diagram node)" against "Phase 6": "The diagram node `Build[...]` is unchanged."
- **Rationale:** One sentence lists a diagram node as modified; the other says it is unchanged. `ARCHITECTURE.md` also has a `Config[...]` node that names `ui5deploy.ts`, and the plan does not say whether the two new modules appear in any node.
- **Recommendation:** Pick one. Either drop "and diagram node" from the scope line, or name the node and its new text in Phase 6.

##### Nit

**5. "`keys` and `values` equal 0.3.4's" is half true.**

- **Affected scope:** "Phase 4", `src/build.ts` step 4.
- **Rationale:** `keys` always gains the `ui5-workspace.yaml` path. Only `values` is equal, because the missing file is skipped.
- **Recommendation:** CALIBRATE to "`values` equals 0.3.4's".

**6. `safeSegment` is listed as a not-yet-existing export.**

- **Affected scope:** "Phase 2 - Failing tests first": "a new export (`keptBuild`, `safeSegment`)".
- **Rationale:** Phase 1 already adds `safeSegment`, so it exists on the tree where Phase 2 runs. No Test Plan row uses it.
- **Recommendation:** Remove `safeSegment` from the parenthesis.

**7. The red-record cell for the unsafe-folder test omits one value.**

- **Affected scope:** "Test Plan", row `dist mode: an unsafe source folder is refused before the build`: "Generic build-failure text for the first three; the link and `UI` build."
- **Rationale:** The row lists six values. The cell gives no expected failure for `a//b`, so the red record for that value cannot be checked.
- **Recommendation:** State what `a//b` does after Phase 1.

**8. New helpers are missing from the scope list and the length check.**

- **Affected scope:** "Target Scope & File Boundary": "new `fingerprint()` and `output()`"; "Gate" step 5: "names none of `prepare`, `previewEnd`, `watchEdits`, `fingerprint`, `output`, `layout`".
- **Rationale:** Phase 4 also adds module-level `tsconfigs()` and `raw` to `src/build.ts`, and Phase 4 adds `keptBuild()`. The two lists read as complete but are not.
- **Recommendation:** Add the missing names to both lists, or write "every function this job creates or edits".

**9. The length thresholds are unexplained.**

- **Affected scope:** "Phase 1": "above the 120-line extraction threshold", then "`node factory/lengths.cjs 115`".
- **Rationale:** The section uses 120 and 115 without relating them, and `factory/checks.sh` gates at 150.
- **Recommendation:** Say once where 115 comes from (the execution plan's pre-edit check) and that 150 remains the gate.

**10. The user-facing lists of rebuild conditions differ between documents.**

- **Affected scope:** "Phase 6", USER-GUIDE bullet: "If the project has custom build tasks, a second document in `ui5.yaml`, a `tsconfig.json` that extends another file, or a `ui5-workspace.yaml`".
- **Rationale:**
  - The CHANGELOG entry adds "a `ui5.yaml` FioriOps cannot read"; the USER-GUIDE and ARCHITECTURE lists omit it.
  - The log reason for a second document is "ui5.yaml defines extensions", a different term from "a second document".
  - The confirmation caveat names only custom-task files, though the spec's Risks row says USER-GUIDE also names the unknown-folder case.
- **Recommendation:**
  - Use one list in the same order in all three texts.
  - CALIBRATE the caveat to include the unreadable-`ui5.yaml` case.
  - RELOCATE the caveat to the USER-GUIDE passage that describes the confirmation dialog.

**11. The SECURITY sentence is broader than what `layout()` does.**

- **Affected scope:** "Phase 6", SECURITY: "Both are read as text of at most 64 KiB, without following links."
- **Rationale:**
  - The limit holds for `layout()` only; `fingerprint()` reads the same files whole with `fs.readFile`.
  - Step 10 also searches for `\u` and reads every root `tsconfig*.json`, which the sentence does not mention.
  - Low confidence: the preceding sentence scopes the claim to "to find the source folder".
- **Recommendation:** CALIBRATE to "For this check, each is read as text of at most 64 KiB…" and name the root `tsconfig*.json` files.

**12. The TROUBLESHOOTING row states one cause as certain.**

- **Affected scope:** "Phase 6", TROUBLESHOOTING: "A custom build task writes different output on every build".
- **Rationale:** The symptom alone does not establish that cause.
- **Recommendation:** CALIBRATE to "Usually a custom build task that writes…".

**13. Several `layout()` and `readSmall()` steps leave a choice open.**

- **Affected scope:** "Phase 3", `layout()` steps 2 and 10, and the `readSmall` step.
- **Rationale:**
  - Step 10 does not say which reason wins when a non-regular `tsconfig*.json` and an `"extends"` both occur, or whether the loop stops at the first.
  - Step 10 does not say whether "For `tsconfig.json`" matches case-insensitively like the `/i` pattern.
  - Step 2: "followed by a space and anything else" also matches the comment form allowed one sentence earlier.
  - `readSmall`: "Same steps as `readTarget()` today" conflicts with "`lstat` (ENOENT → `"missing"`)". Today ENOENT from any step means missing, and the flag is `O_NOFOLLOW ?? 0`.
  - "`tree(...)` is the one changed function" omits that `tree`, `at`, `scalar`, `text`, `Node` and `Unread` gain `export`.
- **Recommendation:** State the precedence, the case rule and "anything other than a comment". Write "ENOENT at any step", and "the one function whose body changes".

**14. Smaller wording and layout points.**

- **Affected scope:** "Test Plan" and "Gate".
- **Rationale and recommendation:**
  - The test name "`the modules on the build path each load first`" is unclear. Prefer "each module on the build path loads on its own in a fresh process".
  - The `layout: inputs FioriOps cannot list…` cell is one sentence with twelve cases. It mixes full objects with bare `REBUILD.x`, so it is unclear whether `web` is asserted. Use a list with one expected value per case.
  - "wait 1500 ms" in the host case has no stated basis. Name what the wait covers.
  - "Phase 6" Check and "Gate" step 1 both run `npx prettier --write`. Keep one.
  - "Gate" step 8, "Reviews: code, plus the factory's `security` surface", does not say who runs what. Name the two factory review steps.

##### Checked and consistent with the repository (KEEP)

- `prepare()` is 140 lines.
- The list of symbols to move matches `src/ui5deploy.ts`.
- Both grep statements occur exactly once in `src/deployment.ts`.
- `noUnusedLocals` is set.
- `config.ts` imports `build.ts`.
- The `node:path` import line matches `src/extension.ts`.
- Both "must pass unchanged" test names exist.
- The 2026-12-15 ADR uses Decision / Why / Rejected.
- The dated "checked on 2026-12-17" statements name their evidence.
