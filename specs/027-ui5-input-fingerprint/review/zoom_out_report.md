# Stage 5: Initial Zoom Out Review

**Target:** `specs/027-ui5-input-fingerprint/spec.md` (full file, lines 1-464, as of commit caf4d05)
**Reviewers:** egm-zoom-out (standard: zoom-out-standard), egm-inventive-catalyst (Mode: REVIEW). Both completed.
**Dispatch:** each reviewer ran as a fresh headless Claude Code process (`claude -p`, tools Read/Grep/Glob only, no conversation history), because the orchestrator had no in-process subagent tool.

## Part A: egm-zoom-out

**Mode: REVIEW — `specs/027-ui5-input-fingerprint/spec.md` (lines 1–464) against the Zoom-Out Standard**

Context sufficiency (§0) passes: the Problem Statement and Goals say what is wrong and why. There are no Blockers. I found 5 Major findings and 6 Nits, all from reading the source; nothing was run.

---

### Major

**M1. The case for keeping build reuse contradicts itself**

- **Scope**: Alternatives Considered — "it gives up the 0.3.4 saving (one build per deploy, minutes for TypeScript projects) for the standard layout"
- **Problem**: Two bullets later the spec says "TypeScript applications use a custom task (`ui5-tooling-transpile`)", and FR-002 makes every custom-task build non-reusable. So the slow builds named as the reason to keep reuse lose it anyway. Reuse survives only for build-files projects with no custom task, no `extends` and no workspace file, which are the fast builds. `Layout.rebuild`, `REBUILD`, `Bundle.reusable`, FR-002, FR-010, FR-014 and four tests exist to protect that small saving.
- **Recommendation**: State who still gets the single build and roughly what it saves. Then put "never reuse" to the owner as an Open Decision with that cost shown. The owner's review asks to keep the one-build test, so this is their call, not a cut. If reuse goes, only the source folder, the raw-hash `verify()` and the fingerprint additions remain.

**M2. The source-folder machinery serves a layout the product cannot otherwise open**

- **Scope**: Non-Goals — "`projects()` keeps finding applications by `webapp/manifest.json` (Open Decision 2)"
- **Problem**: `projects()`, source-files mode, Pull, Open and Import all stay `webapp/`-only. A real project with only `ui/` is never listed, so `run()` stops at "Open a local project with webapp/manifest.json." The new path code therefore serves only a project that keeps a dead `webapp/` beside the real folder, which is the reproduction and little else. The test plan admits it: "`webapp/` stays beside `ui/` in the `ui/` fixture so `projects()` still finds the app". That covers FR-004, FR-005, FR-006, FR-009, the containment checks, the per-application watchers, the fake's `RelativePattern` and the host case.
- **Recommendation**: Choose one of two coherent positions.
  - (a) Refuse any `paths.webapp` other than `webapp` in both modes with one fixed message. The review allows "explicitly refuse the unsupported layout". This removes FR-004, FR-005, FR-009, Phase 4 and the host case. Probe 035-E.1 expects `prepare()` to succeed and `verify()` to reject, so it would need the owner's agreement.
  - (b) Keep the support and say plainly, in Goals, that it is partial and why that is worth the surface.

**M3. Three overlapping gates for `tsconfig` and `ui5-workspace.yaml`**

- **Scope**: FR-014 — "the build fingerprint of FR-008 differs, so `reviewMismatch()` returns `build`"
- **Problem**: The FR-008 fingerprint of root `tsconfig*.json` alone fails `verify()`, forces the rebuild and refuses. The Source Traceability note for 035-E.3 says the same. `REBUILD.extends` adds only an unconditional rebuild when nothing changed, plus cover for a base outside the root. The traceability table calls this "(stricter)" than the plan, which asked only for `extends` outside the root. UI5 Tooling also does not read `tsconfig.json` without a transpile task, as far as I know, and that case is already `REBUILD.tasks`. `ui5-workspace.yaml` is both fingerprinted (FR-008) and a rebuild reason (FR-002), and no row in Source Traceability asks for it.
- **Recommendation**: Keep one mechanism per input. Use the fingerprint for root `tsconfig*.json`. Use the rebuild reason only for what cannot be fingerprinted, and say which case that is. Trace `ui5-workspace.yaml` to a source item or drop it.

**M4. The watcher design is the heaviest part and the least tested**

- **Scope**: Test Plan — "The fake's watchers ignore patterns, so only this case exercises the `RelativePattern` watcher."
- **Problem**: Phase 4 adds a `ui5.yaml` watcher, a mutable map, dynamic creation and disposal of per-application watchers, and a `ready` promise that `apply()` awaits. The only test of the pattern watcher is the host case, which the spec expects to be "pending" without a desktop editor. For build files the watcher only changes a row label: `localEdit()` returns a fixed row for `dist` and reads no file. Correctness rests on `verify()`, not on the watcher.
- **Recommendation**: Prefer a design the in-memory editor can test. For example, one static watcher whose events go through the existing `inside()` filter, with the folder list read in `apply()` where `projects()` is already awaited. That removes the dynamic watchers, the `ready` promise and the `RelativePattern` fake. If M2(a) is chosen, Phase 4 disappears.

**M5. `layout()` rebuilds checks that already exist**

- **Scope**: Phase 2, step 4 — "does not match `/[\\:%?#\x00-\x1f]/`"
- **Problem**:
  - Step 4 is `safe()` in `src/build.ts` (same segment rule, same regex).
  - Step 5 is the realpath comparison in `inspect()` in `src/pull.ts` ("Second opinion on links").
  - Once `sources()` takes `web`, `walk()` already refuses a linked top folder before the build ("Linked source directory"), and a missing one fails there too, though with the generic text rather than a fixed one.
  - The spec does not say what step 5 adds beyond `walk()`. From the code it adds intermediate links and the Windows case rule.
  - `must()` is a local copy of `ensure()`. The duplication comes from the load-order rule that `ui5project.ts` must not import `./build`.
- **Recommendation**: Move `safe()` to a leaf module (`names.ts` imports only `node:path`) and call it. Either share one containment helper with `pull.ts`, or state in one sentence why two exist and which cases step 5 catches that `walk()` does not.

---

### Nits

**N1. Implementation Plan is pinned to code the spec says will change**

- **Scope**: Assumptions — "Steps that touch `deployment.ts` are marked "re-verify after spec 026"."
- **Problem**: Phases 3–4 give literal replacement code for `previewEnd()` and `watchEdits()` against today's HEAD, while specs 024–026 land first and change those functions. Internals also leak into requirements: FR-013 names `refuse()` and `forgetPreview()`, FR-014 names `layout()` and the `build` return value, and Phase 2 lists some twenty private identifiers to move.
- **Recommendation**: State FRs as observable behaviour. In the plan, name the seam (for example "store the bundle only when reusable") and leave line-level code to the job.

**N2. The goal overstates what the mechanism proves**

- **Scope**: Goals — "reused only when FioriOps can name every input of that build"
- **Problem**: FR-002 is a deny-list of known unknowns. Environment variables, `~/.ui5rc`, and linked or workspace packages under `node_modules` whose content changes without a lockfile change are not covered.
- **Recommendation**: Reword to "no known unnamed input", and list the residual inputs under Risks.

**N3. A non-deterministic build is not an edge case in the spec**

- **Scope**: User Story 2 — "the application is built once more and the run is Verified"
- **Problem**: This assumes two builds of unchanged inputs give identical output. A custom task that stamps a time or hash makes every Deploy from a preview end in `STALE_PLAN`, and FR-013 voids the preview each time.
- **Recommendation**: Add the edge case and name the way out (the Deploy command, which builds once and confirms).

**N4. "Moved unchanged" sits beside a changed signature**

- **Scope**: Proposed Architecture — "moved unchanged into a leaf module `src/yaml.ts`"
- **Problem**: Phase 2 changes `tree()` to take `dropped` and moves the bounded read into a new `readSmall()`. The leaf module itself is justified: `config.ts` imports `build.ts`, and `ui5deploy.ts` reads `FORBIDDEN` at load.
- **Recommendation**: Say "moved; `tree()` gains a `dropped` parameter".

**N5. Docs name the wrong home for the reader**

- **Scope**: Phase 5 — "read by the subset reader of `ui5deploy.ts`"
- **Problem**: After Phase 2 the reader lives in `yaml.ts`. `ARCHITECTURE.md` gets a row for `ui5project.ts` only, and the `CLAUDE.md` engine list is left untouched although two engine modules are added.
- **Recommendation**: Name `yaml.ts` in the ADR text, add its `ARCHITECTURE.md` row, and flag the `CLAUDE.md` list to the owner as Open Decision 3 already does for the ADR.

**N6. An unreadable `ui5.yaml` silently reads the wrong folder**

- **Scope**: Edge Cases — "build files are fingerprinted from `webapp/` but never reused"
- **Problem**: A two-document `ui5.yaml` is described as "the usual way to define a custom task". With `paths.webapp: ui` in such a file, `prepare()` walks `webapp/`, takes the application id from it and stops if it is missing, while the UI5 build reads `ui/`. This is safe, because the build is never reused, but it is confusing.
- **Recommendation**: Fold this into the M2 decision. Under M2(a) it disappears. Otherwise state that such a project needs a valid `webapp/manifest.json`.

## Part B: egm-inventive-catalyst (REVIEW)

### Inventive Catalyst review: `specs/027-ui5-input-fingerprint/spec.md` (REVIEW mode)

The core resolution is sound and is not a false compromise. "Name every input, or rebuild and compare outputs" turns the unknowable-input problem into an output comparison, and it matches the owner's 035-E wording ("rebuild and compare the output before confirmation, or explicitly refuse"). The built-in reader also satisfies SA-07 without a child process. Five places accept a trade-off without examining it: three Major, two Nit.

---

## Finding 1

1. **Severity**: Major
2. **Affected Scope**: "Alternatives Considered" (with FR-002)
   - Quote A: "it gives up the 0.3.4 saving (one build per deploy, minutes for TypeScript projects) for the standard layout"
   - Quote B, same section: "TypeScript applications use a custom task (`ui5-tooling-transpile`) and would all be refused"
3. **False Compromise**: The spec keeps reuse to protect the minutes-long TypeScript build, but its own rule removes reuse for exactly those projects.
   - FR-002 marks any `builder.customTasks` as not reusable.
   - `snapshot()` in `src/build.ts` already forces TypeScript applications into build files ("This is a TypeScript application. Choose Build files…").
   - So every TypeScript project builds twice per Preview→Deploy, and only plain-JavaScript build-files projects keep the saving.
   - The binary "has custom tasks → untrusted" is treated as inevitable. SC-003 pins the saving only on a fixture with no tasks (`test/dist-app/ui5.yaml` is four lines).
4. **Proposed Resolution**: **Segmentation** — split custom tasks into "known, with a declared input closure" and "unknown".
   - Keep a short fixed table of task names whose inputs can be named, starting with the transpile task: root `tsconfig*.json` (already in FR-008), the Babel configuration files, and the lockfiles (already hashed).
   - A `customTasks` list made only of table entries, with those files added to the fingerprint and no `"extends"`, stays reusable. Anything else stays `REBUILD.tasks`.
   - If the owner does not want this in 0.3.5, correct the rationale instead: say the saving is kept for plain-JavaScript projects only, and name the TypeScript double build in Risks and CHANGELOG as a known regression against 0.3.4.
5. **Secondary Liabilities**:
   - The table must be maintained, and a wrong closure for a listed task re-opens R10 for that task.
   - A task's inputs can change between versions; the lockfile hash covers the version but not the correctness of the table.
   - More fingerprint inputs mean more one-time `Component-preload.js` re-uploads after the update.
   - It adds one more reviewed list to the security surface.

---

## Finding 2

1. **Severity**: Major
2. **Affected Scope**: "Edge Cases" and "Risks & Mitigations"
   - Quote A: "A `ui5.yaml` the reader cannot read gives no source folder: build files are fingerprinted from `webapp/` but never reused, and source-files mode is not refused, because the folder is unknown."
   - Quote B: "The subset reader treats valid YAML as unreadable (two documents are common with custom tasks)."
3. **False Compromise**: "Unreadable means untrusted" is presented as costing only a rebuild. It also loses the source folder, for the file shape the spec itself calls common.
   - Both `verify()` calls after the confirmation (`adopt()` and the deploy path in `src/deployment.ts`) and the watcher then look at `webapp/` while the build reads the real folder.
   - The Risks row about the confirmation window ("A file that only a custom task reads…") therefore understates the exposure: for these projects it covers ordinary source edits in the configured folder.
   - FR-005's containment check and FR-006's refusal are silently skipped. In source-files mode the mixed deployment the traceability table describes ("sources and a preload of different folders") stays possible.
   - Changes to Deploy stays silent for those edits (FR-009 not met).
   - The reader's all-or-nothing answer couples two unrelated questions: "where are the sources?" and "can every input be named?".
4. **Proposed Resolution**: **Extraction / Taking Out** — separate locating the source folder from judging reusability.
   - Before `tree()`, split the bounded text at column-0 document-marker lines. The subset reader already recognises and rejects these (`scan()` in `src/ui5deploy.ts`, lines 68–73), so each piece still goes through the unchanged reader.
   - Take the single `type: application` document for `web`, and apply FR-005 and FR-006 to it.
   - Keep the build not reusable whenever more than one document exists or `customTasks` is set.
   - Fall back to today's "folder unknown" only when no piece parses or the application document is not unique.
   - Then the two-document custom-task fixture gets `ui/` fingerprinted, watched and contained, and still rebuilds.
5. **Secondary Liabilities**:
   - A splitter is new parsing code and needs its own bounds and tests: a marker followed by content on the same line, `...` terminators, directives.
   - The ADR's scope grows from "layout keys" to "layout keys of one document among several".
   - The test row expecting `REBUILD.yaml` for the two-document file changes its reason text.
   - A wrong choice of document would misdirect the fingerprint, so ambiguity must stay "unknown" rather than be guessed.

---

## Finding 3

1. **Severity**: Major
2. **Affected Scope**: "Requirements" (FR-013, FR-003) and "Edge Cases"
   - Quote A: "A refused Deploy leaves the preview void: clicking its Deploy row or notification again refuses at once"
   - Quote B (User Story 2): "the build runs, the plan differs and the deployment is refused with "The deployment plan changed" and zero writes."
3. **False Compromise**: The refusal is treated as a passive end state, and the rebuild that produced it is thrown away.
   - `refuse()` in `run()` discards the new bundle and plan and offers "Preview Again", which builds a third time.
   - For a not-reusable project an edit costs Preview, Deploy (refused), Preview, Deploy: four builds of the slowest project class from Finding 1.
   - There is no exit for a custom task whose output is not reproducible, such as an embedded build time or a random identifier. Every Deploy from a preview rebuilds, differs and is refused. The log only says "the local is not what the preview showed", with no file names.
   - 0.3.4's reuse hid this case. This spec brings it back for every custom-task project and has no edge case, risk row or test for it.
4. **Proposed Resolution**: **Blessing in Disguise** — turn the failed comparison into the next preview.
   - When the mismatch key is `local` or `build`, with the same target and source and no SAP-side change, end the run through `previewEnd()` with the rebuilt plan under a new review id.
   - The old id stays void, so FR-013 still holds for the old row.
   - The user sees the changed rows at once and confirms without another build.
   - At minimum, log the names of the files that differ between the two local indexes; both are already in hand in `reviewMismatch()`.
   - Add an edge case and a test for a task with unstable output, so the loop is a documented, diagnosable state.
5. **Secondary Liabilities**:
   - It touches `run()` and the consent path while specs 024–026 are changing the same file.
   - A Deploy click that ends as a preview is a new user-visible behaviour needing its own message text and trace review.
   - If the target differs it must not apply; the `target`, `remote` and `source` refusals stay as they are.
   - An unstable build would still never deploy from a preview. It only becomes visible, unless the owner also accepts a documented direct-Deploy path for such projects.

---

## Finding 4

1. **Severity**: Nit
2. **Affected Scope**: "Alternatives Considered" and "Risks & Mitigations"
   - Quote: "a full-tree hash is still no proof; it also costs a full read of the project on every check"
3. **False Compromise**: The full-tree fingerprint is rejected as a proof for reuse, which is correct. It was never weighed as a tripwire for the one window the spec leaves open ("Window of one dialog").
   - It is not needed on every check. It is needed once, after the confirmation, and only for builds already marked not reusable.
   - A false alarm there costs "Preview again", not a stale upload.
4. **Proposed Resolution**: **Beforehand Cushioning** — for not-reusable bundles only, let the post-confirmation `verify()` also compare a hash of the project tree taken right after the build.
   - Exclude `node_modules`, `dist`, `.git`, `coverage` and dot folders, and bound it by file count and bytes.
   - Standard projects are untouched, so FR-008's unchanged fingerprint value and SC-003 hold.
   - Otherwise keep the risk row, but state that the tripwire was considered for the window and rejected, and why.
5. **Secondary Liabilities**:
   - One more project read per deployment for custom-task projects.
   - False refusals when an editor, a formatter or a log file writes into the project during the dialog.
   - Inputs outside the project, such as environment variables or the network, are still not covered, so the documented limit shrinks but stays.
   - The bound needs a defined behaviour when exceeded; skip and log, never refuse.

---

## Finding 5

1. **Severity**: Nit
2. **Affected Scope**: "Alternatives Considered" and "Key Entities"
   - Quote A: "`planStage()` is at the 150-line gate; storing only reusable builds in `previewEnd()` gives the same result without touching it."
   - Quote B: "gains `reusable: boolean` and `rebuild?: string`"
3. **False Compromise**: A line-count gate decides where a safety rule lives.
   - The reuse rule is enforced by the absence of a map entry, written at one call site (`x.c.built?.set(...)` in `previewEnd()`).
   - The only code that reuses a build (`kept.bundle.verify()` in `planStage()`, moved to `resolveBundle()` by spec 025) never reads `reusable`.
   - A later writer to `Ctx.built`, or the spec 025 refactor, can store a not-reusable bundle and nothing fails.
   - No test asserts "a not-reusable bundle is never in `Ctx.built`"; the command tests only observe the build count.
4. **Proposed Resolution**: **Intermediary** — one small function owns both sides of the rule.
   - For example `keepBuild(c, canon, id, bundle)` and `keptBuild(c, canon, id)` next to `forgetPreview()`, where the getter also returns nothing for `!bundle.reusable`.
   - The getter replaces the existing `x.c.built?.get(canon)` expression in place, so `planStage()` gains no line.
   - Alternatively, add a step "re-verify after spec 025: `resolveBundle()` reads `reusable`".
5. **Secondary Liabilities**:
   - One more exported helper, and one edited line in a function the spec wanted byte-identical ("`planStage()` gains no line" still holds, but "not edited" does not).
   - A double check that looks redundant to a later reader unless commented.
