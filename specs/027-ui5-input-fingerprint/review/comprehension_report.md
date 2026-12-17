# Stage 6: Comprehension Test

**Target:** `specs/027-ui5-input-fingerprint/spec.md` (FeatureRange 1-217, DetailedRange 218-464); no GoldfishContext, no document standard.
**Reviewer:** egm-comprehension. Completed. Dispatched as a fresh headless `claude -p` process with Read/Grep/Glob only.

## Comprehension review: `specs/027-ui5-input-fingerprint/spec.md` (lines 1-464, REVIEW mode)

No section was impossible to paraphrase, so there is no Blocker. There are 8 Major findings and 9 Nits.

## What this proposes

**FeatureRange (1-217).** A preview's build may be reused by Deploy only when the tool can list every file that build reads. To make that true, the tool reads `ui5.yaml` with its own small YAML reader (no project module is loaded) to find the real source folder. For build-files deployments it fingerprints and watches that folder instead of a hard-coded `webapp/`. It refuses a source folder that is outside the project, missing, or reached through a link. A build becomes "not reusable" when there are custom tasks, an unreadable or non-application `ui5.yaml`, a `ui5-workspace.yaml`, or a `tsconfig.json` containing `"extends"`. Deploy then builds again, and the existing review check refuses a changed result with zero SAP writes. Source-files mode with a non-`webapp/` folder is refused with a pointer to build files. Standard projects keep the one build and the 0.3.4 fingerprint value.

**DetailedRange (218-464).** Five phases:

1. Shrink `prepare()` by extracting `fingerprint()` and `output()` with no behaviour change.
2. Move the YAML subset reader into a leaf module `src/yaml.ts` and add `src/ui5project.ts` with `layout(root)`, a nine-step procedure.
3. Call `layout()` in `prepare()`, read the configured folder, add extra root files to the fingerprint, compare raw hashes in `verify()`, and have `previewEnd()` store only reusable builds.
4. Extend `watchEdits()` with a `ui5.yaml` watcher and per-application folder watchers.
5. Update docs and write an ADR.

A failing-first test plan (unit, command-level, one real-editor case) and a gate command sequence close the plan.

## How the existing system works, per this document

**FeatureRange.** Preview builds the application through `prepare()`, which returns a bundle with a build fingerprint and a `verify()` check, and shows a Changes to Deploy view. Since 0.3.4, `previewEnd()` stores that build in `Ctx.built`. The preview's Deploy button, handled in `planStage()`, reuses the stored build if `verify()` finds sources and inputs unchanged. Otherwise it builds again, and `reviewMismatch()` compares the new plan with the reviewed one; a difference calls `refuse()`, which gives `STALE_PLAN` and voids the preview. `verify()`, `sources()` and the watcher only know `webapp/` plus a fixed list of root files. The UI5 build can read another folder, custom-task inputs and extended tsconfig files, so a stale build passes and is marked Verified.

**DetailedRange.** `prepare()` is 140 lines against a 150-line limit and holds an `inputs` closure and a staging/preload block. The YAML subset reader lives in `src/ui5deploy.ts`, which reads `FORBIDDEN` from `config.ts` at load time; this is why a load-order cycle is possible. `verify()` today compares sources with the CRLF-normalised `digests()`. `watchEdits()` has one `**/webapp/**` watcher and an `inside()` filter. The test fake's watchers ignore patterns.

## Findings

### Major

**1. The main scenario depends on a precondition that only appears in a test-table cell.**

- **Scope:** User Story 1 — "A developer's `ui5.yaml` sets"; Non-Goals — "keeps finding applications by"; Test Plan — "`webapp/` stays beside `ui/`".
- **Problem:** User Story 1 reads as if a project with sources in `ui/` now works. The Non-Goals say an application is listed only when `webapp/manifest.json` exists. So the story applies only to a project that has both `webapp/manifest.json` and a different configured source folder. That is stated once, inside the custom-task test row, where it describes a different fixture. The document never says why such a project exists or which folder's manifest the tool uses.
- **Recommendation:** State the precondition in User Story 1 and SC-001. Add one sentence on which `manifest.json` is authoritative when both folders exist. Move the fixture note to the `ui/` test rows.

**2. The Preview → Deploy flow is never described in one place, and its ordering clues conflict.**

- **Scope:** Risks & Mitigations — "The post-confirmation `verify()` does not see it"; Alternatives Considered — "a refusal would come after the user already confirmed"; Test Plan — the custom-task and tsconfig rows, where a Deploy row answered "Continue" ends in a refusal.
- **Problem:** I had to assemble the order of build, review check, confirmation, `verify()`, upload and Verified from fragments. A "post-confirmation `verify()`" appears only in the Risks table. The alternatives imply that refusal happens before confirmation, yet two test rows answer the confirmation and then expect a refusal. The "Data flow" line in Proposed Architecture is a chain of function names with no step explained. It is also unclear whether "Deploy button", "Deploy row" and "notification" are one entry point or three.
- **Recommendation:** Add a short numbered "Current flow" list in the Problem Statement: Preview, what is stored, Deploy click, reuse or rebuild, review check, confirmation, second `verify()`, upload, Verified. Mark which steps change. Say whether the "Continue" answer is consumed in the refused test cases.

**3. `verify()` and the bundle are used throughout but never defined.**

- **Scope:** Problem Statement — "`verify()` only knows `webapp/`"; Key Entities — "gains `reusable: boolean`".
- **Problem:** The document never says that `verify()` belongs to the result of `prepare()`, nor that it does two things: re-read the sources and recompute the build fingerprint. I inferred both from Phase 3 steps 4-5. Key Entities lists only the new Bundle fields. The relationship between `digest()`, `digests()` and `hash()` is spread over three places.
- **Recommendation:** In Key Entities, list the existing Bundle members this spec relies on (`build`, `verify()`, files). Define `hash()` as raw and `digest()` as CRLF-normalised once.

**4. FR-014 states an unconditional guarantee that its own justification supports only for root-level files.**

- **Scope:** FR-014 — "the build fingerprint of FR-008 differs".
- **Problem:** FR-008 fingerprints only root files matching `tsconfig*.json`. The Edge Cases allow `extends` to name a package, an array or a deep chain. For an extended file outside the root, or one with another name, the fingerprint does not differ, so the stated reason does not hold. The refusal would then depend on the build output changing, which the document does not say.
- **Recommendation:** Scope FR-014 to "an extended file at the project root named `tsconfig*.json`". Add a sentence on what happens for other extended files: rebuild, and refusal only if the output differs.

**5. One concept has four names, and "source" has three meanings.**

- **Scope:** Edge Cases — "untrusted, so Deploy builds again"; FR-002 — "MUST be marked not reusable"; FR-008 — "for both sources, so MUST".
- **Problem:** "Untrusted", "not reusable", "inputs FioriOps cannot name" and `rebuild` all mean the same state, but nothing says so. "Source" means the deployment mode (`dist` or `webapp`, as in "for both sources"), the source folder, and source files. `webapp` is a mode name, a folder name and a YAML key. The two modes are never introduced: the reader meets "build files (`dist`)" in the Input line and "source files (`webapp` mode)" in the Non-Goals without a definition.
- **Recommendation:** Add a five-line glossary before the Problem Statement covering build files / `dist`, source files / `webapp` mode, source folder, and reusable. Use one word for the non-reusable state throughout.

**6. Refusal identifiers and texts are not mapped to each other, and one quoted text looks garbled.**

- **Scope:** Edge Cases — "the preview is not what the preview showed"; Test Plan — "the local is not what the preview showed"; Proposed Architecture — `refuse("local")`; FR-014 — "returns `build`".
- **Problem:** `STALE_PLAN`, `STALE`, "The deployment plan changed. Review the files again." and "Sources or tooling changed. Preview again." appear with no table saying which code produces which text. The `refuse()` reason seems to fill a slot in a log sentence (`local`, `build`, `preview`), but this is never stated. As a result the Edge Cases quotation reads as a typo.
- **Recommendation:** Add a small table of code → shown text → log sentence template, with the set of reason values.

**7. Acceptance and context depend on material a reader cannot locate.**

- **Scope:** SC-006 — "node $PROBES/review-build-isolation.cjs --assert"; Source Traceability — "Zero-Rework Execution Plan for Claude"; Goals — "(SA-07)".
- **Problem:** `$PROBES` is "outside the repository" with no location, yet SC-006 and the Gate require those scripts to exit 0. The Review, Plan and Scripts documents are named but not linked. The following are used without definition or link: R10, job 035-E, 050-D, 035-F, SA-07 (glossed only at line 208, used from line 22), "Constitution I", "ADR 2026-12-15", "Factory surfaces", "Rule 1-8", "Trap 1-3". The status wording "Covered (added)" and "Was Partly" is unexplained.
- **Recommendation:** Give paths or links for the three source documents and the probes, or say who supplies them. Gloss SA-07 at first use. Add a one-line legend for the Status column.

**8. The failing-first instruction is internally inconsistent and its order against the phases is unclear.**

- **Scope:** Test Plan — "write and run each against the Phase 1 tree"; "Passes already; guard for FR-011."; "Each row is written and run red".
- **Problem:** Every row must be recorded red, but one row says it passes already. The same row calls `layout()`, which does not exist on the Phase 1 tree, so it would be red for the wrong reason. The `readSmall` table has no "fails before" column. It is also unclear whether tests are written between Phase 1 and Phase 2 (the `layout` row fails because the file is missing) or after Phase 2 ("before Phase 3/4").
- **Recommendation:** State the exact point where the tests are written. List which rows are guards, exempt from the red rule. Give the expected red reason for the `readSmall` row.

### Nit

**9. The dependency on earlier specs has no procedure.**

- **Scope:** Assumptions — "marked \"re-verify after spec 026\"".
- **Problem:** The spec says spec 025 may move the reuse block into `resolveBundle()`, while Phase 3 relies on a quoted comment in `planStage()`. It does not say what to check or what to do if the check fails.
- **Recommendation:** Name the facts to re-verify: `previewEnd()` still writes `Ctx.built`, and a missing entry still causes a rebuild. Name the fallback.

**10. "Moved unchanged" conflicts with the listed change.**

- **Scope:** Proposed Architecture — "moved unchanged into a leaf module"; Phase 2 — "the only change; `map()` tests".
- **Problem:** `map()` is not in the list of moved items, so it is unclear where it lives. The moved "functions" list also includes the constants `ESCAPES` and `NOT_TEXT`.
- **Recommendation:** Say "moved with one change". Say where `map()` is (nested in `tree`?).

**11. The Phase 5 doc texts describe the design inaccurately.**

- **Scope:** Phase 5 — "read by the subset reader of `ui5deploy.ts`"; "by the built-in YAML subset reader".
- **Problem:** After Phase 2 the reader is in `yaml.ts`. `tsconfig.json` is not parsed by the YAML reader; it is searched for a text. The ARCHITECTURE change adds a row for `ui5project.ts` but none for the new `yaml.ts`.
- **Recommendation:** Correct the two sentences and add the `yaml.ts` row.

**12. One fingerprint change is not disclosed.**

- **Scope:** Phase 3 — "pushes `\"web\", lay.web` onto `values`".
- **Problem:** A project with a non-standard source folder also gets a new fingerprint value, and so presumably the same one-time preload upload. The Risks table and the CHANGELOG text name only `tsconfig.base.json` and `ui5-workspace.yaml` projects. "Incremental" and `base.build` in that risk row are undefined.
- **Recommendation:** Add the third case to the risk row and the CHANGELOG text. Gloss "Incremental".

**13. The Open Decisions look already decided.**

- **Scope:** Open Decisions — "Recommended default: (a)".
- **Problem:** FR-006, the Non-Goals and Phase 5 (the ADR) already implement option (a) for all three decisions. A reader cannot tell whether the spec is blocked on the owner or not.
- **Recommendation:** State "the plan assumes (a); the owner may overrule before implementation", or rename the section.

**14. Several conditions and behaviours have no rationale or definition.**

- **Scope:** FR-002 — "does not have `type: application`"; User Story 2 — "a `ui5-workspace.yaml`".
- **Problem:** The document does not say why a non-application type or a workspace file makes inputs unknown, or what `ui5-workspace.yaml` is. A missing `ui5.yaml` also yields "could not be read" in `layout()` step 1; the document does not say whether a build-files project can exist without one.
- **Recommendation:** Add one clause of rationale for each, and one sentence on the missing-file case.

**15. An edge case mixes present and proposed behaviour.**

- **Scope:** Edge Cases — "so it fails and Deploy builds again. Before,".
- **Problem:** The present tense describes the behaviour after FR-007, and "Before" describes today's behaviour. A reader of the existing system can misread which is current.
- **Recommendation:** Write "After this change … Today …".

**16. One traceability note is hard to parse.**

- **Scope:** Source Traceability — "already deployed sources and a preload of different folders".
- **Problem:** I read it as: today, source-files mode uploads `webapp/` files while the preload is built from the configured folder. The sentence does not say that plainly.
- **Recommendation:** Rewrite it as two clauses naming each folder.

**17. Some plan anchors and thresholds can only be found in source.**

- **Scope:** Phase 3 — "directly after the `pinned` check"; Phase 4 — "`apply()` starts with `await ready;`"; Phase 1 — "node factory/lengths.cjs 120".
- **Problem:** `pinned`, `read`, `inside`, `edit`, `apply`, `canon`, `Shown`, `ensure()`, the "watcher's pause", "baseline" and "journal entry" are used without a gloss. Three line limits appear (120, 135, 150), and the only explanation is in a traceability note.
- **Recommendation:** Add a half-line gloss at first use. State the limit once: "gate 150, warning at 135, target 120".
