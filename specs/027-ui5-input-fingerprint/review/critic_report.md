# Stage 7: Critic Review

**Target:** `specs/027-ui5-input-fingerprint/spec.md` FeatureRange (lines 1-217) + GoldfishContext.
**Reviewers:** egm-design (design_critic, feature-spec-standard), egm-structural (feature-spec-standard), egm-style (no standard). All three completed; single pass (uninterrupted mode). Each ran as a fresh headless `claude -p` process with Read/Grep/Glob only.

## Part A: egm-design

### Design Critic review: `specs/027-ui5-input-fingerprint/spec.md`, lines 1-217

**Verdict: no Blocker; 8 Major and 6 Nit findings.** The spec has every section the standard asks for, and the alternatives are rejected for concrete reasons. The Major findings are gaps in the safety argument: the design fails open in the configuration the spec itself calls usual, and several limits are not in Risks.

I checked the spec against `src/build.ts`, `src/deployment.ts`, `src/extension.ts`, `src/ui5deploy.ts`, `src/core.ts`, `src/local.ts`, the 2026-12-15 ADR, the constitution, the owner's 035-E section and the execution plan. Nothing was run.

---

### Major

### M1. An unreadable `ui5.yaml` with a non-standard folder gets none of the protections

- **Scope**: Goals, Edge Cases, Risks & Mitigations; `layout()`, `prepare()`, `watchEdits()`.
- **Citation**: Edge Cases — "build files are fingerprinted from `webapp/` but never reused, and source-files mode is not refused, because the folder is unknown"
- **Problem**: The spec says a two-document `ui5.yaml` is "the usual way to define a custom task in the same file". For that file, with `paths.webapp` set, four things fail together:
  - **Containment**: FR-005 is never evaluated, which contradicts the Goal "it must lie inside the project". Adding a second document or an anchor switches the rule off.
  - **Fingerprint and watcher**: both use `webapp/`, a folder the build does not read.
  - **Source-files mode**: FR-006 does not fire, so the defect named in the traceability table ("already deployed sources and a preload of different folders") continues silently.
  - **Confirmation window**: the bare `bundle.verify()` after the confirmation in `src/deployment.ts` reads `webapp/`. An edit to the real source folder while the dialog is open is uploaded and marked Verified. Risks row 1 limits this window to "A file that only a custom task reads", which understates it.
- **Recommendation**: Do not fall back to `webapp` when the reader fails. Treat the folder as unknown and decide on that state explicitly:
  - Refuse source-files mode when it cannot be proven that the folder is `webapp/`.
  - For build files, either refuse, or find the folder with a narrow, bounded text scan for a `paths:` / `webapp:` key in any document.
  - Rewrite Goal 2 and Risks row 1 to state what is really guaranteed.

### M2. The reuse rule is enforced by one writer, against code that three earlier specs will change

- **Scope**: Proposed Architecture item 3, Alternatives Considered, Assumptions; `previewEnd()`, `planStage()`, `Ctx.built`.
- **Citation**: Alternatives Considered — "storing only reusable builds in `previewEnd()` gives the same result without touching it"
- **Problem**: The safety property "a non-reusable build is never reused" holds only because nothing is stored. The reader in `planStage()` (`kept.bundle.verify()`) trusts whatever is in `Ctx.built`. Any later writer or reader reuses an untrusted build with no test failing; the spec names candidates itself (`resolveBundle()` from spec 025, `prepareSelected()` from job 050-D).
  - Assumptions says specs 024-026 change `previewEnd()` and `planStage()`, and that spec 025 moves the reuse block. The claim "the reuse rule still holds" is not verified against that code.
  - The only reason given for rejecting a check at the reader is a 150-line lint budget. Spec 025 is expected to remove that constraint.
  - This dependency is missing from Risks.
- **Recommendation**: Enforce at the point of use. For example, give the Bundle one method that answers "may this be reused now?" and returns false when `rebuild` is set, and have the reuse block call it in place of `verify()` (no added lines). Add a Risks row for the 024-026 ordering, with a concrete re-validation step: a test that puts a non-reusable bundle into `Ctx.built` and asserts a rebuild.

### M3. The saving used to justify reuse is lost for the projects named as beneficiaries

- **Scope**: Alternatives Considered, Goals, Risks & Mitigations.
- **Citation**: Alternatives Considered — "it gives up the 0.3.4 saving (one build per deploy, minutes for TypeScript projects)"
- **Problem**: Two bullets later the spec says "TypeScript applications use a custom task (`ui5-tooling-transpile`)". Under FR-002 every such project is not reusable and builds twice from Preview to Deploy. `snapshot()` already forces TypeScript applications into build-files mode, so the reuse path survives mainly for plain JavaScript projects.
  - The rejection of "Never reuse" therefore rests on a benefit this design removes.
  - The performance regression for TypeScript and custom-task users is not in Risks, and the remaining value of reuse is not quantified.
  - An obvious alternative is absent: an allowlist of well-known tasks whose inputs can be named (the transpile task with its Babel and tsconfig files).
- **Recommendation**: State which project classes keep one build. Add the regression to Risks. Add the allowlist alternative with a reason for rejecting or deferring it, and re-argue "Never reuse" on the real remaining benefit.

### M4. Rebuild-and-compare assumes deterministic builds; this is unstated

- **Scope**: User Story 2, Assumptions, Risks & Mitigations.
- **Citation**: User Story 2 — "the application is built once more and the run is Verified"
- **Problem**: This holds only if two builds of unchanged inputs give identical output. A custom task that writes a time, a build id or the temporary output path makes every Deploy from a preview end in "The deployment plan changed". The message tells the user to preview again, which loops.
  - 0.3.4's reuse hid this for such projects; this spec brings it back for exactly the custom-task class.
  - It is not listed in Edge Cases, Assumptions or Risks.
- **Recommendation**: Add the assumption and a Risks row. Give the user a way out: a fixed log sentence that says the two builds of unchanged inputs differ, a TROUBLESHOOTING row, and the supported path (a direct Deploy without a preview, if that is intended).

### M5. "Every build input is known" is an unproven deny-list

- **Scope**: Goals, FR-001, FR-002, Assumptions.
- **Citation**: Goals — "A preview's build is reused only when FioriOps can name every input of that build."
- **Problem**: A build is reusable when three markers are absent (custom tasks, a workspace file, `extends`). That is "no known unknown", not "every input named". The Assumptions verify only `paths.webapp` and one custom task. Nothing shows that:
  - the stock application tasks read only the source folder and the listed root files;
  - installed `node_modules` content matches the lockfiles (only lockfiles and the CLI's `package.json` and bin are hashed);
  - other `ui5.yaml` keys, the user-level UI5 CLI configuration and UI5 environment variables cannot redirect inputs.

  The claim that the subset reader "is enough for the `ui5.yaml` of a standard application" has no evidence either. A false "unreadable" (a quoted multi-line value, a flow mapping) silently loses Goal 4 with only a log line.

- **Recommendation**: Either reword the goal to what is delivered ("no known unlisted input"), or add an enumerated input model for the pinned UI5 CLI version. Add a corpus test that feeds generator-produced `ui5.yaml` samples to the reader. List residual inputs (installed modules, environment, user-level configuration) under Risks.

### M6. The P1 story depends on a precondition it does not state

- **Scope**: User Story 1, Non-Goals, Open Decision 2; `projects()`, `run()`.
- **Citation**: User Story 1 — "A developer's `ui5.yaml` sets `resources.configuration.paths.webapp: ui`."
- **Problem**: `projects()` lists only roots with `webapp/manifest.json`, and `run()` otherwise warns to open a project with one. The story is reachable only when a second `webapp/` sits beside `ui/`. That matches the owner's reproduction ("Keep webapp/"), but the story, its acceptance scenarios and SC-001 never say it.
  - The common real layout (only `ui/`) stays undeployable, and that is recorded only as a Non-Goal.
  - A reader cannot tell that FR-004, FR-005 and FR-009 protect a two-folder layout only.
  - With two folders, the application id comes from one manifest and discovery from the other; the spec does not say what happens when they differ.
- **Recommendation**: State the precondition in User Story 1 and SC-001. Say plainly who benefits. Define the behaviour for differing manifests in the two folders. In Open Decision 2, give the cost of option (b) so the owner can decide on evidence.

### M7. The `ui5.yaml` watcher has no bounds

- **Scope**: Proposed Architecture item 4, Risks & Mitigations; `watchEdits()`.
- **Citation**: Risks & Mitigations — "The watcher reads `ui5.yaml` again on each change event"
- **Problem**: A `**/ui5.yaml` watcher also matches files below `node_modules` (UI5 libraries and task packages ship one) and build output. The existing `edit` handler filters those paths; the new one is not required to.
  - Each event re-runs `projects()` (a workspace-wide search) and one `layout()` per application. No debounce or serialisation is specified. Phase 4 confirms overlapping refreshes mutate the shared folder map and watcher list across awaits.
  - An `npm install` or branch switch can cause hundreds of concurrent refreshes, leaked watchers or a stale folder list.
  - A stale list makes the Changes to Deploy view miss an edit. The build check still catches it.
  - There is no limit on the number of recursive watchers in a workspace with many applications.
- **Recommendation**: Add requirements for the watcher:
  - ignore `node_modules`, `.git`, `dist` and `coverage`;
  - coalesce events with the existing pause and run refreshes one at a time, the latest winning;
  - state the watcher-count limit;
  - test a burst of events.

### M8. Extending the built-in reader to a safety decision is asserted, not argued

- **Scope**: Open Decision 3, Goals, Assumptions; constitution principle I, ADR 2026-12-15.
- **Citation**: Open Decision 3 — "ADR 2026-12-15 already lets the built-in reader read `ui5-deploy.yaml`"
- **Problem**: That ADR's reasoning is specific to proposals: "A proposal that is missing costs a few typed characters". Here the reader's output decides containment, the fingerprint scope and build reuse, and a second parser (the CLI's own) reads the same file for the build. The two can disagree on YAML the subset reader accepts.
  - Duplicate keys are rejected by the reader, which is good. Type coercion and quoting differences are not analysed.
  - The file's own header says its reader throws away credential-key values, and the plan generalises that for a new caller. The spec does not say whether `ui5.yaml` values need the same treatment.
  - All three Open Decisions are unresolved while FR-001 to FR-014 already assume the recommended defaults.
- **Recommendation**: In the architecture, state the invariant "any value the reader returns is one the CLI would read identically; anything else throws", and name the test that proves it against the project's `js-yaml` in a child process. Mark the Open Decisions as gating approval, or resolve them before the plan.

---

### Nit

### N1. The tsconfig clause has no stated stale path

- **Scope**: Problem Statement, FR-002, FR-014.
- **Citation**: Problem Statement — "every file a `tsconfig.json` `extends`, and other `tsconfig*.json` files"
- **Problem**: The spec shows no build without a custom task that reads `tsconfig.json`. With a custom task the project is already untrusted, so the clause looks redundant with `builder.customTasks`. FR-014 also promises a refusal for "an edit of the extended file", but only root files matching `tsconfig*.json` are fingerprinted. An edit to a base file in a subfolder or a package is refused only if the output changes. The text test for `"extends"` misses an escaped key.
- **Recommendation**: Say which tool reads the file and when. Narrow FR-014 to root-level bases, or say that output comparison covers the rest.

### N2. The case-mismatch refusal gives a misleading message

- **Scope**: Edge Cases, FR-005.
- **Citation**: Edge Cases — "The message names the rule, not the value."
- **Problem**: A project that builds today on Windows with a folder name differing only in case is refused with a text about existence, containment and links. None of those is the cause. Only Windows is named; the macOS default file system is also case-insensitive, and names in a different Unicode normal form may fail the real-path comparison too.
- **Recommendation**: Add "spelled exactly as on disk" to the message or to the TROUBLESHOOTING row. Cover macOS in the edge case.

### N3. The CRLF edge case overstates the earlier gap

- **Scope**: Edge Cases, FR-007.
- **Citation**: Edge Cases — "Before, `digests()` normalised CRLF and missed it."
- **Problem**: `digest()` hashes content, so a same-length edit was already caught; only the CRLF-only edit was missed. FR-007 also applies to source-files mode, which the spec does not say. There a line-ending-only change while the confirmation is open now stops the run.
- **Recommendation**: Correct the sentence and state the scope of FR-007.

### N4. Risks row 3 omits a fingerprint change

- **Scope**: Risks & Mitigations.
- **Citation**: Risks & Mitigations — "Projects with `tsconfig.base.json` or `ui5-workspace.yaml` get a new fingerprint value after the update"
- **Problem**: Projects with a non-standard source folder also get a new value, per Phase 3 step 4, and upload the preload once.
- **Recommendation**: Add them to the row and to the CHANGELOG text.

### N5. `reusable` and `rebuild` say the same thing twice

- **Scope**: Key Entities.
- **Citation**: Key Entities — "gains `reusable: boolean` and `rebuild?: string`"
- **Problem**: Two fields that must always agree can drift.
- **Recommendation**: Keep `rebuild` only, or derive `reusable` from it.

### N6. SC-006 cannot be reproduced from the repository

- **Scope**: Success Criteria.
- **Citation**: Success Criteria — "`node $PROBES/review-build-isolation.cjs --assert` exits 0"
- **Problem**: The probes are deliberately kept outside tracked commits, so a fresh engineer cannot run this criterion. The traceability note for 035-E.3 shows that part of the fingerprint design exists to satisfy the probe.
- **Recommendation**: Mark SC-006 as owner-side evidence. Make sure each probe check has an in-repository test, and name it.

---

### Standard compliance

| Standard item           | Result                                                                                                                                                                                         |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem Statement       | Present                                                                                                                                                                                        |
| Goals & Non-Goals       | Present; Goal 1 and Goal 2 are worded more strongly than the design delivers (M1, M5)                                                                                                          |
| Proposed Architecture   | Present; reuse enforcement and watcher bounds are weak (M2, M7)                                                                                                                                |
| Alternatives Considered | Present, seven options with concrete reasons and no unlinked maintainer attribution; one rejection contradicts the spec (M3), one rests on a lint budget (M2), one alternative is missing (M3) |
| Risks & Mitigations     | Present; missing the 024-026 dependency, non-deterministic builds, the TypeScript regression, the unreadable-file window and watcher limits (M1-M4, M7)                                        |

## Part B: egm-structural

### Structural review (REVIEW mode): `specs/027-ui5-input-fingerprint/spec.md`, lines 1-217

No Mode was passed; I treated this as REVIEW. Verdict: **no Blockers, no Majors, six Nits.**

### Baseline

- **Standard compliance:** all five areas the feature-spec standard names are present as H2 sections in the range: Problem Statement, Goals and Non-Goals (as two sections), Proposed Architecture, Alternatives Considered, Risks & Mitigations.
- **Alternatives Rule:** seven rejected options, each with a concrete technical or scope reason. None attributes a rejection to a maintainer.
- **Risks & Limits:** the table has six rows and covers failure modes, the security implication (project code in the host) and the fingerprint-change cost.
- **Heading hierarchy:** one H1, then H2, then H3 only under "User Scenarios & Testing" and "Requirements". No skipped levels, no duplicate headings.
- **Markdown:** both tables (Risks, Source Traceability) are well formed with consistent column counts. No unclosed code fences. No hyperlinks in the range, so no link defects.
- **Tooling:** nothing under `factory/` matches on spec heading names, so heading deviations break no gate.
- **Spot-checked quotes:** the CHANGELOG 0.3.4 entry title, the `STALE_PLAN` text, "Local files changed since this preview", "Sources or tooling changed. Preview again.", the existing one-build test name and the second-click refusal text all match the repository.

The house template (`.specify/templates/spec-template.md`) and sibling specs 024-026 are convention, not the standard, so deviations from them are Nits.

### Findings

### 1. Nit: Goals and Non-Goals are two H2 sections

- **Citation:** headings `## Goals` and `## Non-Goals`.
- **Problem:** the standard names one area, "Goals & Non-Goals", and specs 024, 025 and 026 each use a single `## Goals & Non-Goals` heading. The content is complete; only the layout differs from the series.
- **Recommendation:** merge under `## Goals & Non-Goals`, laid out as the siblings do, or keep the split deliberately and accept the asymmetry.

### 2. Nit: User Story 3 lacks the fields Stories 1 and 2 carry

- **Citation:** "User Story 3 - A source folder outside the project is refused (Priority: P2)", which goes straight from "`ui5.yaml` names `../outside`, an absolute path, a folder that does not exist, or a link." to "**Acceptance Scenarios**:".
- **Problem:** Stories 1 and 2 each have `**Why this priority**` and `**Independent Test**`, as the house template lists for every story. Story 3 has neither, so the three stories are not parallel. Specs 025 and 026 omit these fields for every story, so the defect is the inconsistency inside this document.
- **Recommendation:** add both fields to Story 3; the first `test/dist.test.cjs` refusal case can serve as the independent test.

### 3. Nit: User Story 3 holds a scenario that belongs to a different behaviour

- **Citation:** User Story 3, scenario 2: "**Given** source files (`webapp` mode) and a source folder other than `webapp/`".
- **Problem:** the story title is about a folder outside the project (FR-005). This scenario is the source-files refusal for a folder inside the project (FR-006, Non-Goal 1, Open Decision 1). The story's intro sentence does not cover it, so a reader scanning story titles will not find where FR-006 is exercised.
- **Recommendation:** widen the title and intro (for example "An unsafe or unsupported source folder is refused"), or move the scenario into its own short story.

### 4. Nit: Success Criteria do not mirror the stories and requirements

- **Citation:** "Success Criteria", "**SC-002**: The custom-task project builds again on every Deploy from its preview".
- **Problem:** SC-001 to SC-006 cover Story 1, Story 2, the standard layout, module isolation, traces and the probes. No criterion covers Story 3 (FR-005, FR-006), the watcher (FR-009, Story 1 scenario 3) or raw-hash comparison (FR-007). Those are tested only in the Test Plan, outside the range. Also, the template's `### Measurable Outcomes` sub-heading is absent, which matches the siblings.
- **Recommendation:** add one criterion each for the refusals and the watcher row, or state that the criteria are a subset and the Test Plan is the full mapping.

### 5. Nit: Source Traceability "Spec ref" cells point at labels that are not headings

- **Citation:** "Source Traceability", cells "Gate, host case", "Test hygiene", "Not touched, Gate", "Phase 5, Not touched".
- **Problem:** FR, SC, Phase and Open Decision references resolve to identifiers or headings. "Gate", "Test hygiene", "Not touched" and "host case" resolve only to bold-less paragraph leads after line 217 ("Gate:", "Test hygiene (zero-rework rule 6):", "Not touched:", the `test/host.cjs` paragraph). Sibling specs give the gate its own heading ("Phase 6 – Gate"); this one does not, so the references cannot be navigated.
- **Recommendation:** promote the Gate (and ideally Test hygiene) to H3 headings in the plan, or reword the cells to the enclosing heading, for example "Test Plan (Gate paragraph)" and "Target Scope & File Boundary (Not touched)".

### 6. Nit: Revision history inside the traceability table, and an undefined status vocabulary

- **Citation:** "Source Traceability", "Host case added in this audit; the fake ignores watcher patterns." and "Was Partly: only `history` empty was asserted."
- **Problem:** the Status column uses four values (Covered, Covered (added), Deliberately departs, Not this job) with no legend. "Covered (added)", "Was Partly" and "in this audit" describe an earlier draft that a fresh reader cannot see. Only spec 024 has similar residue (two occurrences); 025 and 026 have none.
- **Recommendation:** add a one-line legend above the table, collapse "Covered (added)" to "Covered", and drop the "Was Partly" and "in this audit" notes or move them to the job record.

### Not raised

- `**Given** … **Then**` without a When clause (Story 2, scenario 3) is house style: it appears in specs 023-026, 028 and 029.
- The four header lines without blank lines between them match the siblings.
- Undefined identifiers such as SA-07, R10 and `$PROBES`, and whether the content is correct, are for the content personas.

## Part C: egm-style

### Style review: `specs/027-ui5-input-fingerprint/spec.md`, lines 1-217 (REVIEW mode)

No Blocker. 8 Major, 9 Nit. Each claim was checked against `src/build.ts`, `src/deployment.ts`, `src/core.ts`, `src/extension.ts`, the owner's review, the execution plan and the scripts document.

### Major

**M1. Planned behaviour is written as current fact, and "missed it" overclaims (CALIBRATE)**

- Scope: Edge Cases
- Quote: "`verify()` compares raw SHA-256 and byte length (`hash(bytes)`), so it fails and Deploy builds again. Before, `digests()` normalised CRLF and missed it."
- Problem: At HEAD `verify()` still compares `digests(files)` (`src/build.ts:337-343`); raw comparison is what FR-007 requires, not what exists. "Missed it" also covers "same-length edit", but `digest()` is a SHA-256 of the content and already catches that. Only the CRLF-only edit is missed today.
- The same present tense for unbuilt behaviour recurs in Edge Cases: "With FR-008 this now includes the root `tsconfig*.json` files" and "The watcher learns the source folders at start".
- Recommendation: Write "After this job `verify()` compares… At 0.3.4 a CRLF-only edit passes, because `digests()` normalises CRLF." Drop "same-length" or state it separately as already detected. Use one tense for planned behaviour throughout Edge Cases.

**M2. "tested" and "Named"/"Documented" claim evidence a Draft does not have (CALIBRATE)**

- Scope: Risks & Mitigations
- Quotes: "Named in CHANGELOG. Standard projects keep the same value (FR-008, tested)." and "Documented in USER-GUIDE and the edge cases."
- Problem: The status is Draft. No such test, CHANGELOG entry or USER-GUIDE text exists yet (the CHANGELOG's Unreleased section has no entry for this). A reader takes these as done.
- Problem: "the edge cases" is also a dangling reference. No Edge Cases bullet describes the confirmation window; the nearest one covers Changes to Deploy only.
- Recommendation: Write "will be named in CHANGELOG (Phase 5)" and "covered by the test for FR-008". Either add the confirmation-window bullet to Edge Cases or delete the reference.

**M3. The reviewer's evidence limits are dropped (CALIBRATE)**

- Scope: header **Input**; Problem Statement; User Story 1
- Quotes: "and the run is marked Verified"; "The reviewer reproduced this with the real UI5 CLI."; "a run marked Verified uploaded bytes that do not match the project."
- Problem: The owner's review says the _simulated_ run was marked Verified, and that "reproduced" means the observed output of a local test. It reproduced only the `ui/` source-folder case.
- Problem: In the Problem Statement, "this" follows three bullets (source folder, custom tasks, `tsconfig` `extends`) and reads as covering all three. The custom-task case was checked separately by the author (Assumptions). The `extends` case has no stated reproduction beyond probe 035-E.3.
- Recommendation: Write "the simulated run is marked Verified". State per input who verified what: source folder by the reviewer with the real CLI in Simulation, custom task by the author's scratch test, `extends` by probe 035-E.3 failing at HEAD.

**M4. "every input" and "complete" are absolutes the document itself contradicts (CALIBRATE)**

- Scope: Goals; Alternatives Considered
- Quotes: "A preview's build is reused only when FioriOps can name every input of that build."; "for the standard layout, where the fingerprint is complete"
- Problem: The fingerprint is a fixed list (`ui5.yaml`, `ui5-local.yaml`, `tsconfig*.json`, the config file, `package.json`, lockfiles, CLI path, Node version) plus the source folder. It does not hash `node_modules` contents, environment variables or the UI5 framework cache. "Complete" cannot be shown.
- Problem: The title's "every UI5 input is covered" repeats the absolute.
- Recommendation: Replace with a checkable statement: "reused only when none of the FR-002 conditions holds and the inputs listed in FR-004/FR-008 are unchanged".

**M5. A Goal is wider than its requirement**

- Scope: Goals
- Quote: "Projects with the standard layout keep the single build from Preview to Deploy, and their build fingerprint stays the same value as in 0.3.4."
- Problem: FR-008 limits the same-value guarantee to "a project without such extra files and with the standard source folder". Risks row 3 says projects with `tsconfig.base.json` or `ui5-workspace.yaml` get a new value. "Standard layout" is never defined, so the Goal reads as covering those projects.
- Recommendation: Define "standard layout" once, as the negation of FR-002 plus `paths.webapp` absent or `webapp`. State the fingerprint exception in the Goal.

**M6. One state has five names, and "source" has three meanings**

- Scope: Goals, User Story 2, Edge Cases, FR-002, Key Entities
- Quotes: "Inputs FioriOps cannot name"; "untrusted, so Deploy builds again"; "MUST be marked not reusable"; "whether every build input is known"; title "every UI5 input is covered"
- Problem: "Cannot name", "untrusted", "not reusable", "not known", "not covered" and the `rebuild` reason all denote the same condition. A new reader cannot tell whether "untrusted" (a security word, used beside SA-07) differs from "not reusable".
- Problem: "source" means the source folder, source-files mode, and in FR-008 "for both sources" the deployment source (`webapp` or `dist`).
- Problem: "standard layout", "standard application", "Standard projects" and "proven standard inputs" vary in the same way.
- Recommendation: Pick "not reusable" (the FR term) and use it everywhere. Write "for both deployment sources" in FR-008.

**M7. Unmeasured quantities and frequency words carry design decisions (CALIBRATE)**

- Scope: Alternatives Considered; Edge Cases; Risks; User Story 1
- Quotes: "one build per deploy, minutes for TypeScript projects"; "TypeScript applications use a custom task (`ui5-tooling-transpile`) and would all be refused"; "the usual way to define a custom task"; "two documents are common with custom tasks"; "in some real projects"; "within the watcher's pause"
- Problem: "Minutes" has no measurement. "All", "usual", "common" and "some" have no source.
- Problem: The two Alternatives sentences conflict as written. If TypeScript applications use a custom task, FR-002 marks them not reusable, so the "minutes for TypeScript projects" saving is not kept for them. `USER-GUIDE.md` sets up TypeScript projects with exactly that `customTasks` entry.
- Problem: "the watcher's pause" has a value in code: 400 ms (`src/extension.ts:246,255`).
- Recommendation: State the saving as "one build instead of two" and say which projects keep it. Write "TypeScript applications set up as in USER-GUIDE use a custom task". Write "after the watcher's 400 ms pause". Delete the frequency words or cite a source.

**M8. Source Traceability narrates its own revision history**

- Scope: Source Traceability
- Quotes: "Host case added in this audit; the fake ignores watcher patterns."; "Was Partly: only `history` empty was asserted. Now SAP index, baseline and a void preview."; "README and PUBLISHING now say why they stay; patch check added to the gate."; the status "Covered (added)"
- Problem: "This audit", "Was Partly" and "now" refer to an earlier draft the reader has not seen. "Covered (added)" is an undefined status, used 13 times. The table should say where each item is covered, not when it was added.
- Recommendation: Reduce the statuses to Covered, Deliberately departs and Not this job. Delete the history phrases and keep only the factual remainder (for example "The fake ignores watcher patterns, so a host case covers this").

### Nit

**N1. Count and scope do not match the list**

- Scope: Open Decisions, item 1
- Quote: "Option (b) touches six modules and every pull guarantee"
- Problem: The option lists five items ("`snapshot()`, `local.ts`, Pull, row Open and Import"). "Every pull guarantee" is unbounded.
- Recommendation: Name the modules, or write "at least five". Name the guarantees affected.

**N2. Speculative hedge inside a mitigation (DROP or RELOCATE)**

- Scope: Risks & Mitigations, row 1
- Quotes: "A later spec can rebuild after confirmation if the owner wants it."; "Window of one dialog; the build itself ran after the preview."
- Problem: The first sentence names no reader decision in this job. The second restates the risk and mitigates nothing.
- Recommendation: Label the row "Accepted". Move the follow-up to Open Decisions as a question, or delete it.

**N3. Identifiers undefined at first use**

- Scope: header **Input**; Goals; Success Criteria
- Quotes: "(finding R10, job 035-E)"; "(SA-07)"; "`node $PROBES/review-build-isolation.cjs --assert`"
- Problem: R10 and 035-E are explained only in Source Traceability, 150 lines later. SA-07 is never expanded in the range. `$PROBES` is not defined in the range.
- Recommendation: Gloss each once, for example "SA-07 (audit finding: no project code in the extension host)" and "`$PROBES` = the folder holding the untracked review scripts".

**N4. FR-005 conflicts with an edge case**

- Scope: FR-005; Edge Cases
- Quotes: "contains `..` or `.` segments or unsafe characters"; "`paths.webapp: webapp`, `./webapp` or `webapp/`: the standard layout; nothing changes."
- Problem: `./webapp` contains a `.` segment, so FR-005 refuses it while the edge case accepts it.
- Recommendation: State the normalisation order in FR-005 ("after removing a leading `./` and a trailing `/`").

**N5. The fixed log sentence is required but not given**

- Scope: User Story 2, scenario 3; FR-010; Key Entities
- Quotes: "the log says that Deploy from this preview builds again and why, in one fixed sentence"; "one of a fixed set of reason texts"
- Problem: Every other user-visible text is quoted in full. This one is not, so the scenario cannot be checked from the feature range. Scenario 3 also has no **When**.
- Recommendation: Quote the sentence and the reason set, or point to the section that lists them. Add "**When** the preview ends".

**N6. Imprecise verb and heading**

- Scope: header **Input**; User Story 3
- Quotes: "`projects()` and `watchEdits()` in `src/extension.ts` watch `webapp/` only"; "A source folder outside the project is refused"
- Problem: `projects()` finds applications by `**/webapp/manifest.json`; it does not watch.
- Problem: The User Story 3 heading omits a missing folder, a link, and scenario 2 (source-files mode with a folder inside the project). The story also lacks the "Why this priority" and "Independent Test" lines the other two have.
- Recommendation: Write "`projects()` lists and `watchEdits()` watches `webapp/` only". Retitle to "An unusable source folder stops Preview". Add the two missing lines.

**N7. Filler and rhetorical emphasis**

- Scope: Edge Cases; Risks; Assumptions
- Quotes: "This is the safe result, not an error."; "SAP stores text with CRLF anyway."; "Never a refusal, never a guess."; "never guessed"
- Problem: "Safe" is a judgment. "Anyway" is filler. The paired "never" phrases restate the preceding clause.
- Recommendation: Write "Deploy builds again; no message is shown." and "SAP stores text with CRLF." Delete the rest.

**N8. The same fact is stated four times**

- Scope: Proposed Architecture, item 3; Alternatives Considered; Source Traceability
- Quotes: "`planStage()` is not changed"; "This keeps `planStage()` (150 lines) untouched."; "gives the same result without touching it"; "`planStage()` gains no line."
- Problem: Two of the four are in one paragraph.
- Recommendation: Delete "This keeps `planStage()` (150 lines) untouched." and put the line count in the first sentence.

**N9. Sentences that are unparseable, fragmentary or unsourced (CALIBRATE)**

- Scope: Source Traceability; Risks; Alternatives Considered; Problem Statement
- Quote: "so source files from another folder already deployed sources and a preload of different folders"
  - Problem: Unclear on first reading.
  - Recommendation: "At 0.3.4, source-files mode on such a project uploads files from `webapp/` together with a preload built from the configured folder."
- Quote: "A `ui5.yaml` change between the watcher's refresh and an edit."
  - Problem: A fragment with no stated consequence.
  - Recommendation: Add the consequence, for example "…so an edit in the new folder is not shown".
- Quote: "the CLI has no stable output that lists the files a build read"
  - Problem: No version or source.
  - Recommendation: Add "(`@ui5/cli` 4.1.0, checked in its documentation)", or soften to what was checked.
- Quote: "every file a `tsconfig.json` `extends`, and other `tsconfig*.json` files"
  - Problem: The list is introduced by "The UI5 build reads more than that", but the build reads other `tsconfig*.json` files only when a task or an `extends` refers to them.
  - Recommendation: Write "may read".

### Checked and found accurate

- `planStage()` is 150 lines and `prepare()` is 140.
- The CHANGELOG 0.3.4 quote and all four quoted user messages match the source.
- The refusal log text "the preview is not what the preview showed" matches `refuse()` in `src/deployment.ts`.
- The probe tallies at HEAD match the scripts document.
- The Constitution I and ADR 2026-12-15 references in Open Decision 3 match those files.
- `build !== base.build` is in `plan()`.
- `root + "/webapp/" + n` is in `src/flow.ts`.
- The post-confirmation `verify()` exists.
