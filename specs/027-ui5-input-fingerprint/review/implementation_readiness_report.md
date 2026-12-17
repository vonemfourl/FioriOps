# Stage 9: Implementation Readiness Test

**Target:** `specs/027-ui5-input-fingerprint/spec.md` DetailedRange (lines 218-464) + GoldfishContext.
**Reviewers:** egm-implementation-readiness (implementation-readiness-standard), egm-codebase-details (implementation-readiness-standard), egm-style (no standard). All three completed; single pass (uninterrupted). Fresh headless `claude -p` processes, Read/Grep/Glob only.

## Part A: egm-implementation-readiness

**Mode: REVIEW — Implementation Readiness audit of `specs/027-ui5-input-fingerprint/spec.md`, lines 218-464**

**Verdict: not ready as written.** There are no Blockers, but six Majors each leave a design choice to the implementer or make a step fail if followed literally. Read-only audit; nothing was run.

### Major

**M1. The `"web"` fingerprint entry has no mechanism and no position.**

- Scope: "Phase 3 - Use the layout in `prepare()`, and the reuse rule", `src/build.ts` step 4.
- Quote: "when `lay.web !== "webapp"` it pushes `"web", lay.web` onto `values` before hashing".
- Problem: `values` is local to `fingerprint()`, and its signature (Phase 1 plus the sixth `extra: string[]`) carries no `web`. The position in `values` is also unstated, and the value is persisted (`build !== base.build`), so the order matters.
- Problem: the same step does not say whether `tsconfigs` is read once in `prepare()` or on every `inputs()` call. This decides whether a `tsconfig.x.json` created after the preview fails `verify()`.
- Problem: "Missing files are skipped as today (ENOENT)" covers only missing files. A folder or link named `tsconfig.x.json` makes `regular()` throw the raw "Expected regular file", whereas FR-008 says only regular files are part of the fingerprint.
- Recommendation: give the final `fingerprint()` signature (for example a seventh `web: string`) and the exact index of the pair. State that the `readdir` runs inside the `inputs` closure, or does not. State whether non-regular matches are filtered out or stop the run.

**M2. The `test/host.cjs` case cannot be written from the text.**

- Scope: "Test Plan", `test/host.cjs` paragraph; "Target Scope & File Boundary".
- Quote: "a copy of the fixture with `ui/` as source folder; a file created in `ui/` shows under Changes to Deploy".
- Problem: `test/run.cjs` (not touched) opens the repository's own `test/` folder as the workspace. `host.cjs` asserts exactly three applications and answers the application picker by index. A fourth application with `webapp/manifest.json` breaks that assertion and shifts the indices; without one, `projects()` never lists it.
- Problem: the plan does not say where the copy lives, when it is created relative to activation and `api.refresh`, or how it is removed. It lands inside the repository tree and is not in the file boundary.
- Problem: the commands that must run before the edit are not given. In source-files mode `localEdit()` calls `snapshot()`, which reads `webapp/`, so a file in `ui/` lists nothing. In build-files mode a row appears only as "Local files changed…", and the "since this preview" form needs a preview first. The exact row to assert is not stated.
- Recommendation: specify the fixture path, creation and cleanup, the adjusted application count and picker indices, the scripted `exec(...)` answers, and the exact label asserted.

**M3. The custom-task fixture is described but not given.**

- Scope: "Test Plan", `test/commands.test.cjs`, row `build files with a custom task: …`.
- Quote: "`lib/stamp.js` (appends `stamp=<content of ../stamp.txt>` … through `workspace.byPath`/`setString`/`write`) … two-document `ui5.yaml` defining task `fdm-test-stamp` after `replaceVersion`".
- Problem: the implementer must design a UI5 task extension: the module export shape, the second YAML document (`specVersion`, `kind`, `type`, `metadata.name`, `task.path`), and the `customTasks` entry. A wrong guess fails only at real-CLI build time, with the generic build-failure text.
- Problem: the sentence "`webapp/` stays beside `ui/` in the `ui/` fixture" sits in this row, so it is unclear whether this fixture also uses `ui/`. The same helper is used by rows 1, 3 and 5, and the `ui/` fixture's `change(root)` body is never written out in this section.
- Recommendation: include both files verbatim and the `change(root)` body for each fixture (`ui/`, custom task, extended tsconfig).

**M4. Phases 2, 3 and 5 have no checkpoint, and the failing-first instruction cannot work as stated.**

- Scope: "Test Plan" heading; Phases 2, 3 and 5.
- Quote: "failing first: write and run each against the Phase 1 tree before Phase 3/4".
- Problem: only Phases 1 and 4 carry a "Check". No test row is assigned to a phase.
- Problem: several rows need `out/ui5project` or `out/yaml` (the `layout:` row, the `readSmall` row, the `require.cache` row). A top-level `require` of a module that does not exist on the Phase 1 tree makes the whole test file fail to load, which is not a recorded red for each row.
- Problem: one row is marked "Passes already; guard for FR-011" and the `readSmall` table has no "fails before" column, so "each row is written and run red" contradicts the tables.
- Recommendation: per phase, list the rows added, the command to run and the expected state. Say where the new modules are required (inside the test body), and exempt the guard rows from the red rule by name.

**M5. "Re-verify after spec 026" is a judgement call with no fallback.**

- Scope: Phase 3, `src/deployment.ts`; "Test Plan", row `an edit in the source folder named by ui5.yaml …`.
- Quotes: "`src/deployment.ts` (re-verify after spec 026), `previewEnd()`: replace `x.c.built?.set(canon, { id, bundle });`" and "re-verify the label after spec 026, which changes `localRows()`".
- Problem: the plan edits a line that three earlier specs are expected to change. It does not say what must still hold, or what to do if the line has moved, changed, or `Ctx.built` is populated elsewhere. The file boundary ("only `previewEnd()`") may then be wrong.
- Problem: `localRows()` does not exist at the current HEAD; the label lives in `localEdit()` in `src/local.ts`.
- Recommendation: state the invariant to check (the single `built.set` site, guarded by `bundle.reusable`) and the stop condition: if there is more than one write site, or the site is outside `previewEnd()`, stop and report. Pin the expected label, or name the spec 026 text it becomes.

**M6. The docs omit `src/yaml.ts`, and the ADR names the wrong module.**

- Scope: "Phase 5 - Docs and ADR".
- Quotes: "`ARCHITECTURE.md`, module table: new row `ui5project.ts`" and "the layout keys of `ui5.yaml` are read by the subset reader of `ui5deploy.ts`".
- Problem: Phase 2 moves the reader to `src/yaml.ts`, but the module table gains no row for it. The existing `config.ts`, `ui5deploy.ts` row and the Mermaid node are not addressed either.
- Problem: the ADR's Decision would be false on the day it is written. The existing ADR of 2026-12-15 also says the reader is in `src/ui5deploy.ts`, and the plan does not say whether that sentence stays.
- Problem: every other document gets exact text; the ADR gets only an outline, with "the alternatives above, one line each" for a section that sits outside this plan.
- Recommendation: add the `yaml.ts` row text, correct the module name, give the ADR body verbatim in the Decision / Why / Rejected format of the existing ADR, and decide whether the older ADR sentence is edited.

### Nit

**N1. The `fs` import in `ui5deploy.ts` becomes unused.**

- Scope: Phase 2, `src/ui5deploy.ts` step 3. Quote: "The `constants` import goes."
- Problem: after `readTarget()` calls `readSmall()`, `import * as fs from "node:fs/promises"` is unused too. `tsconfig.json` sets `noUnusedLocals`, so `npm run build` fails.
- Recommendation: say that both imports go, and say which header comment lines stay in `ui5deploy.ts` after the subset description moves.

**N2. The new `ensure` is placed before `dist` is declared.**

- Scope: Phase 3, step 3. Quote: "directly after the `pinned` check: `const lay = await layout(root);` then `ensure(dist || lay.web === "webapp", …`".
- Problem: `const dist = from === "dist";` is declared after the `pinned` check, so the `ensure` uses `dist` before its declaration.
- Recommendation: say "after `const dist`".

**N3. `output()` uses `ns`, which is not in its signature.**

- Scope: Phase 1, step 2. Quote: "async function output(dest: string, dist: boolean, id: string, config: DeployConfig, files: Files, skipped: string[])".
- Problem: the moved block calls `bundled(data, ns + "/" + n)`; `ns` is a local of `prepare()`.
- Recommendation: say it is recomputed from `id` inside `output()`, or add the parameter.

**N4. Concurrent `sourceDirs()` runs share one `dirs` map.**

- Scope: Phase 4, steps 2 and 4. Quote: "`ready = sourceDirs().catch(() => undefined);`".
- Problem: two quick `ui5.yaml` events run two refreshes at once. Each clears `dirs` and awaits per root, so an older read can write a stale folder after a newer clear. An `apply()` already past `await ready` sees an empty map during a refresh and drops the edit.
- Problem: the `**/ui5.yaml` handler has no `node_modules` filter, unlike `edit`.
- Recommendation: chain the refreshes (`ready = ready.then(sourceDirs)`), build a new map and swap it at the end, and state the `node_modules` filter.

**N5. Small test details are left open.**

- Scope: "Test Plan", `test/dist.test.cjs` and `test/commands.test.cjs` tables.
- Quote: "For `../outside` (folder created next to the project)". `fixture(t)` creates `test/tmp-dist-…` inside the repository, so this folder is a fixed name `test/outside`, shared by parallel runs and with no cleanup stated. `layout()` refuses on the `..` segment before any file access, so the folder is not needed.
- Quote: "`tsconfig.base.json` edit after `prepare()`". The fixture has no such file; say it is created before `prepare()`.
- Quote: "`execFileSync(process.execPath, ["-e", "require(\"./out/" + m + "\")"])`". No `cwd` is given.
- The first commands row asserts "one `^Building ` progress, `STALE` shown" but does not say whether "Continue" is queued, while its "fails before" cell says "deployed, Verified".

**N6. The log sentence is emitted later than FR-010 reads.**

- Scope: Phase 3, `previewEnd()` snippet. Quote: "`if (bundle.reusable) x.c.built?.set(canon, { id, bundle }); else ui.log(`".
- Problem: the replaced line sits after the `blocked` and `!p.upload.length` returns. A non-reusable preview that is blocked or up to date logs nothing, while FR-010 says every such preview logs the sentence.
- Recommendation: state that this is intended (no Deploy button, so nothing to explain), or move the log above the returns.

### Checked and found consistent

- **Fixtures:** `test/freestyle`, `test/elements` and `test/dist-app` have a four-line single-document `ui5.yaml` with `type: application`, and no `tsconfig*.json` or `ui5-workspace.yaml`. Existing tests stay reusable and gain no log line.
- **Load order:** `src/names.ts` imports only `node:path`, so the leaf-module argument of Phase 2 holds.
- **Fake editor:** the fake's watchers have `dispose()`, and `touch()` reaches every watcher, so row 5 exercises `inside()`.
- **Refusal logs:** in `reviewOf()` the key `build` precedes `local`, and `local` precedes `upload`. The asserted texts ("the log names `build`", "the local is not what the preview showed") match.
- **Probes:** the fixtures of `review-build-isolation.cjs` (035-E.1 to E.4) match what `layout()` and the fingerprint handle.
- **Lengths:** `prepare()` is 140 lines. The Phase 1 extraction removes about 48, so 120 is reachable after Phase 3.

## Part B: egm-codebase-details

### Review of `specs/027-ui5-input-fingerprint/spec.md`, lines 218-464 (Mode: REVIEW, Codebase Details)

**Verdict: not implementation-ready.** No Blocker: I found no statement about current code that the source contradicts. There are 9 Major and 9 Nit findings. The Majors are places where following the plan literally fails to compile, leaves a design choice to the implementer, or misses a failure mode.

Nothing was executed (read-only), so the plan's dated "checked at HEAD" claims are unverified: the `config_1.FORBIDDEN is not iterable` crash, the UI5 CLI results for `../outside`, and the probe PASS/FAIL states.

### Major

**M1. Phase 2 leaves an unused import; the build fails under `noUnusedLocals`.**

- Citation: "Phase 2 - The reader as a leaf module…" — "The `constants` import goes."
- Problem: once `readTarget()` uses `readSmall()`, nothing in `src/ui5deploy.ts` uses `import * as fs from "node:fs/promises"` (today it serves only `fs.lstat`, `fs.open` and `fs.FileHandle`). The root `tsconfig.json` sets `"noUnusedLocals": true`, so `npm run build` fails.
- Recommendation: state that the `fs` import goes too and `path` stays. Give the full import blocks for `src/ui5deploy.ts` and `src/yaml.ts`.

**M2. Phase 3 step 4 does not say how `lay.web` reaches `values`.**

- Citation: "Phase 3 - Use the layout in `prepare()`…" — "it pushes `"web", lay.web` onto `values` before hashing"
- Problem: `values` is local to `fingerprint()` (Phase 1). The only new parameter is "a sixth parameter `extra: string[]` (absolute paths)", so nothing carries `lay.web`. "Before hashing" could mean before the per-file loop or before the final `hash(JSON.stringify(values))`. Both the signature and the position decide the stored fingerprint value.
- Recommendation: give the final `fingerprint()` signature (for example a seventh parameter `web: string`) and the exact statement and position, such as `if (web !== "webapp") values.push("web", web);` immediately after the `values` declaration.

**M3. Phase 3 step 4 turns a linked or folder `tsconfig*.json` / `ui5-workspace.yaml` into a new hard stop.**

- Citation: same step — "Missing files are skipped as today (ENOENT), so FR-008 holds."
- Problem: the loop calls `regular(k)`, which throws `Shown("Expected regular file")` for anything that is not a regular file; only ENOENT is skipped. A root `tsconfig.base.json` that is a link (common in monorepos), or any folder matching `/^tsconfig.+\.json$/i`, now makes every `prepare()` reject where 0.3.4 built.
  - It disagrees with FR-008 ("every regular file").
  - It disagrees with layout step 7, which treats an unreadable `ui5-workspace.yaml` as `REBUILD.workspace` rather than a failure.
  - It has no edge case, test row or TROUBLESHOOTING row.
- Recommendation: decide and write the rule. Either filter `tsconfigs` by `lstat().isFile()` and mark non-regular matches as not reusable, or keep the stop and add the message, a test row and a TROUBLESHOOTING row.

**M4. Phase 3 step 4 does not say when `tsconfigs` is listed.**

- Citation: same step — "where `tsconfigs` are the sorted names in `await fs.readdir(root)`"
- Problem: listing once in `prepare()` (outside the `inputs` closure) means a `tsconfig.*.json` created after the preview is never seen by `verify()`. Listing on every `inputs()` call means it is. The plan picks neither, and no test covers a file that appears later.
- Recommendation: state the location (inside `fingerprint()` on every call is the safe choice) and add a test row for "a `tsconfig.x.json` created after `prepare()` → `verify()` rejects".

**M5. The `test/host.cjs` case is not specified and conflicts with the host set-up.**

- Citation: "Test Plan" — "a copy of the fixture with `ui/` as source folder; a file created in `ui/` shows under Changes to Deploy"
- Problem:
  - `test/run.cjs` opens the repository's `test/` folder as the workspace, and `test/host.cjs` asserts `api.views[0].rows.length === 3`. A fourth project with `webapp/manifest.json` breaks that assertion if it exists before activation, or needs a refresh if created later.
  - The plan gives no location, creation time, cleanup or `ui5.yaml` content for the copy, and does not say how the watcher's `sourceDirs()` learns of it.
  - It does not name the expected row. The existing case looks for a child labelled with the file name. For build files, `localEdit()` in `src/local.ts` shows only a "Local files changed" row with no file children.
- Recommendation: write the case out: where the copy lives, how the application count stays valid, which source mode and which row label is asserted, and the cleanup in `finally`.

**M6. The custom-task fixture is described, not given.**

- Citation: "Test Plan" — "Fixture: `lib/stamp.js` (appends `stamp=<content of ../stamp.txt>` … through `workspace.byPath`/`setString`/`write`)"
- Problem: the implementer must compose the source of `lib/stamp.js` and the second YAML document (`specVersion`, `kind: extension`, `type: task`, `metadata.name`, `task.path`), plus the `builder.customTasks` entry. The test depends on exact UI5 Tooling task-API behaviour.
  - It is also unstated whether these are written by `change(root)` at run time or are new tracked files; tracked files would be missing from Target Scope.
  - The number of scripted answers for a Deploy is open ("answered `"Continue"`"); the existing one-build test pushes four.
- Recommendation: include both files verbatim, say they are written inside `change(root)`, and give the exact `ed.answers.push(...)` for each Deploy.

**M7. The refusal test writes a fixed-name folder into the repository's `test/`.**

- Citation: "Test Plan" — "For `../outside` (folder created next to the project)"
- Problem: `fixture(t)` creates `test/tmp-dist-XXXX`, so "next to the project" is `test/outside`. It is shared by concurrent runs, has no stated cleanup, and sits in the folder the host run opens. It also contradicts the hygiene line "new tests create folders with `fs.mkdtempSync`".
  - `/tmp` as the absolute example is not absolute on Windows the way step 4 tests it (`/^[a-zA-Z]:/`).
- Recommendation: create a `mkdtemp` parent holding both the project and `outside`, register removal with `t.after`, and add an OS-appropriate absolute value (`path.resolve(os.tmpdir())`).

**M8. Phase 5 writes documentation that the plan itself makes false or incomplete.**

- Citation: "Phase 5 - Docs and ADR" — "the layout keys of `ui5.yaml` are read by the subset reader of `ui5deploy.ts`"
- Problem:
  - After Phase 2 the reader lives in `src/yaml.ts`, so the ADR names the wrong module.
  - `ARCHITECTURE.md` gets a row for `ui5project.ts` only. `yaml.ts`, a new engine module, gets none. The existing `build.ts` row ("Local snapshot of `webapp/`…") is not revisited.
  - The `SECURITY.md` sentence says `tsconfig.json` is read "by the built-in YAML subset reader". Layout step 8 only searches its bytes for `"extends"`.
  - `USER-GUIDE.md` keeps "When you save, create or delete a file in `webapp/`, the view updates"; the new bullet does not mention the watched folder.
  - The ADR is an outline ("Decision (…), Why (…), Rejected (…)"), not text.
- Recommendation: give the final text for the ADR and each sentence, add the `yaml.ts` row, and correct the module name.

**M9. The phases after Phase 1 have no stated checkpoint, and the red-run instruction cannot be followed as written.**

- Citation: "Test Plan (failing first: write and run each against the Phase 1 tree before Phase 3/4)"
- Problem: only Phases 1 and 4 have a check; Phases 2, 3 and 5 state no build or test command. Several rows need Phase 2 exports (`layout`, `WEB_OUTSIDE`, `REBUILD`, `readSmall`, `../out/yaml`). Against the Phase 1 tree a top-level `require("../out/ui5project")` fails the whole file, so every test is red for the wrong reason. Rows are not assigned to phases.
- Recommendation: add a checkpoint per phase. For example, after Phase 2: `npm run build && node --test test/ui5deploy.test.cjs test/config.test.cjs`, plus the readSmall, layout and load-order rows green. Say which rows are run red against which tree and how the new modules are required (inside the test body).

### Nit

**N1. `output()` cannot compile as specified.**

- Citation: "Phase 1…" — "Move the lines from `const built = dist ? await stage(dest, config) : undefined;` to the `ensure(!leaked.length, …)` call"
- Problem: the moved block uses `ns` (`bundled(data, ns + "/" + n)`), which is declared in `prepare()` outside the range and is not a parameter.
- Recommendation: add `const ns = id.replaceAll(".", "/");` to the body, or a parameter.

**N2. The new `ensure` is placed before `dist` exists.**

- Citation: "Phase 3…" — "directly after the `pinned` check: `const lay = await layout(root);` then `ensure(dist || lay.web === "webapp", …`"
- Problem: `const dist = from === "dist";` is declared after the `pinned` check, so a literal placement uses `dist` before its declaration.
- Recommendation: say "after `const dist`".

**N3. Layout pseudo-code reuses the name `text`.**

- Citation: "Steps of `layout(root)`" — "or `tree(text)` throws"
- Problem: `text` is also the imported function used in step 2 (`text(at(doc, "type"))`).
- Recommendation: name the decoded string (`source`).

**N4. Undocumented refusals for some `paths.webapp` values.**

- Citation: step 3 — "a throw or `undefined` stops with `must(false)`"
- Problem: through `text()`, an empty-quoted value, `~`, `null`, `no`, `on` or a date-like folder name is refused with `WEB_OUTSIDE`, while an empty `webapp:` falls back to `webapp`. No edge case or test covers these.
- Recommendation: add one line and one test value.

**N5. The yaml move list is incomplete at the edges.**

- Citation: Phase 2 — "`DROPPED`, `DEPLOY_TASK`, `HOST_RE`, `READ`, `ignored`, `detect`, `logged`, `readTarget` stay."
- Problem:
  - The exported type `Detection` is not listed as staying.
  - The header comment mixes ui5-deploy.yaml text with the subset description; the split point is open.
  - The doc comment of `tree()` ("without the values of DROPPED keys") needs new wording.
- Recommendation: add `Detection` to the list, mark the comment split, and give the new doc comment.

**N6. `sourceDirs()` can interleave.**

- Citation: Phase 4 — "`dirs.clear();` / `for (const root of await projects())`"
- Problem: the map is emptied before the awaits and `ready` is replaced on every event. Two close `ui5.yaml` events interleave, and an `apply()` already past `await ready` reads a half-filled map.
- Recommendation: build a local map and swap it in after the loop, and chain with `ready = ready.then(sourceDirs)`.

**N7. Raw comparison also changes source-files mode, without a test.**

- Citation: Phase 3 step 5 — "compare `raw(files) === raw((await read()).files)`"
- Problem: `read()` is `snapshot()` in source-files mode. The post-confirmation `bundle.verify()` in `src/deployment.ts` therefore now stops on a CRLF-only resave there too. The test rows cover build files only. I could not confirm whether an existing test depends on the old behaviour.
- Recommendation: add a source-files row, or state that the effect is intended.

**N8. The load-order test has no working directory.**

- Citation: Test Plan — "`execFileSync(process.execPath, ["-e", "require(\"./out/" + m + "\")"])` exits 0"
- Problem: no `cwd` is given. Whether `cts`, `core`, `deployment` and `ui5deploy` load first at HEAD is unverified; if one does not, this row is red for an unrelated reason.
- Recommendation: pass `{ cwd: path.resolve(".") }` and confirm the list at HEAD first.

**N9. The gate omits the formatter and leaves two things loose.**

- Citation: "Gate: `npm run build && node --test …`, then `bash factory/checks.sh`"
- Problem:
  - `checks.sh` starts with `npm run lint` (`prettier --check src test/*.cjs`), but no step formats the new and changed files.
  - `node factory/lengths.cjs 120` exits 1 while other functions exceed 120 (`planStage()` is at 150), so "lists neither" must be read from its output, not its exit code.
  - "(re-verify after spec 026)" for `previewEnd()` names no check.
- Recommendation: add `npx prettier --write` on the touched files, say the lengths result is read from the output, and name the anchor line that must still exist.

### Checked and found accurate

- `prepare()` is 140 lines, and the quoted `planStage()` comment and `x.c.built?.set(canon, { id, bundle });` exist as cited.
- `Bundle` is `Awaited<ReturnType<typeof prepare>>`, so `reusable` and `rebuild` need no type edit.
- `refuse()` calls `forgetPreview()` and logs the quoted sentence.
- `src/ui5deploy.ts` evaluates `FORBIDDEN` at load, and `config.ts` imports `build.ts`; `names.ts` is a leaf.
- Every symbol listed for the move exists; note strings and their order match `readTarget()`.
- The standard fixtures' `ui5.yaml` are readable `type: application` files with no `tsconfig.json`, so SC-003 is not at risk from `layout()`.
- `localEdit()` shows "Local files changed since this preview" for build files without reading files, so `src/local.ts` can stay untouched.
- The helper names (`workspace()`, `setup()`, `settled()`, `remoteKey`, `STALE`), the doc anchors, the patch's file list and probe checks 035-E.1 to E.4 are consistent with the plan.
- `config.source` skips the source question, as `distPreview` assumes.

## Part C: egm-style

### Style review: `specs/027-ui5-input-fingerprint/spec.md`, lines 218-464 (Mode: REVIEW)

No Blocker. There are 8 Major and 15 Nit findings. Claims were checked against `src/build.ts`, `src/ui5deploy.ts`, `src/deployment.ts`, `src/extension.ts`, `src/core.ts`, `factory/lengths.cjs`, `factory/checks.sh`, `factory/config.json`, `SECURITY.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md` and the tests. The "checked on 2026-12-17" claims were not re-run; this review is read-only.

### Major

**M1. The ADR text names the wrong module.**

- Scope: "Phase 5 - Docs and ADR", quote: "are read by the subset reader of `ui5deploy.ts`".
- Problem: Phase 2 moves that reader to `src/yaml.ts` ("the YAML subset reader moves into a leaf module"). The decision record would be wrong on the day it is written.
- Recommendation: write "the subset reader of `src/yaml.ts` (moved from `ui5deploy.ts`)".

**M2. The SECURITY sentence misdescribes how `tsconfig.json` is read. CALIBRATE.**

- Scope: "Phase 5 - Docs and ADR", quote: "are also read as bounded text by the built-in YAML subset reader to find the source folder and the build inputs".
- Problem:
  - Step 8 of `layout()` only searches `tsconfig.json` for the bytes `"extends"`; the YAML reader never sees it.
  - "The build inputs" are not found. The code decides whether every input is known.
  - "Also" has no antecedent: the paragraph at `SECURITY.md:37` describes child processes, not reads.
  - The closing clause "nothing of the project is loaded for that" repeats that paragraph's last sentence.
- Recommendation: "FioriOps reads `ui5.yaml` with its built-in YAML subset reader to find the source folder, and searches `tsconfig.json` for `"extends"`. Both are read as text of at most 64 KiB."

**M3. The CHANGELOG evidence label is fixed before the evidence exists. CALIBRATE.**

- Scope: "Phase 5 - Docs and ADR", quotes: "is checked and watched like `webapp/`" and "Tested with the real UI5 CLI and in the test editor with Simulation."
- Problem: the Test Plan says "The fake's watchers still ignore patterns, so only this case exercises the `RelativePattern` watcher", and allows that case to be "pending". If it is pending, "watched" has no test behind the stated label (CLAUDE.md rule 7).
- Recommendation: make the sentence conditional in the plan. If the host case ran, name it. If not, write "the watcher for the configured folder is tested only with the in-memory editor, which ignores watch patterns".

**M4. Three user-facing texts list only some of the rebuild reasons, and one misstates the trigger. CALIBRATE.**

- Scope: "Phase 5 - Docs and ADR", quotes:
  - "Projects with custom build tasks, a `tsconfig.json` that extends another file or a `ui5-workspace.yaml` build again when Deploy is clicked" (CHANGELOG; USER-GUIDE has the same list)
  - "(no custom tasks, no `tsconfig.json` `extends`, no `ui5-workspace.yaml`)" (ARCHITECTURE)
  - "Projects with a `tsconfig.base.json` or `ui5-workspace.yaml` upload `Component-preload.js` once"
- Problem:
  - `REBUILD` has six reasons. `yaml`, `app` and `tsconfig` are missing from all three texts.
  - The plan's own custom-task test logs the `yaml` reason, so the documented list does not cover the plan's main example.
  - "When Deploy is clicked" should be "when Deploy is clicked from a preview"; a plain Deploy always builds.
  - The one-time preload upload applies to any root `tsconfig*.json`, for build files only, and only on the next Incremental (per the Risks table). The text names one file and no condition.
- Recommendation: list all six conditions or say "see the log line for the reason". Write "any other `tsconfig*.json` at the project root (build files)" and "on the next Incremental deployment".

**M5. The logged reason says "could not be read" for a valid file.**

- Scope: "Phase 2 - The reader as a leaf module…", quotes: `yaml: "ui5.yaml could not be read by FioriOps"` and `workspace: "ui5-workspace.yaml is present"`.
- Problem:
  - Step 1 returns `REBUILD.yaml` for a missing file, a link, an oversize file, non-UTF-8 text and valid YAML outside the subset. For the last case, the spec's own Edge Cases say "not an error", yet the text reads as a read failure.
  - Step 7 returns `REBUILD.workspace` for "any other error", where presence is not established.
- Recommendation: use "ui5.yaml is outside the YAML that FioriOps reads (one document, plain block YAML)", in line with the existing note in `detect()`. Use "ui5-workspace.yaml is present or could not be checked".

**M6. Phase 3 step 4 has an unresolvable subject and is one sentence of about 90 words.**

- Scope: "Phase 3 - Use the layout in `prepare()`, and the reuse rule", quote: "and when `lay.web !== "webapp"` it pushes `"web", lay.web` onto `values` before hashing".
- Problem:
  - Grammatically "it" is `prepare()`. `values` is local to `fingerprint()`, and the six parameters listed do not include `web`.
  - "Before hashing" does not say whether this is before the per-file loop or before the final `hash(JSON.stringify(values))`. The position changes the fingerprint value.
  - "So FR-008 holds" follows from ENOENT skipping only for the equal-value half of FR-008.
- Recommendation: split into three numbered steps: the `extra` parameter, how `tsconfigs` is computed, and the `web` marker. State how `fingerprint()` receives `web` and the exact index in `values`.

**M7. The failing-first rule contradicts two rows and names an ambiguous baseline.**

- Scope: "Test Plan (failing first: …)", quotes: "Each row is written and run red before Phase 3/4" and "Passes already; guard for FR-011."
- Problem:
  - A row cannot both be "run red" and "pass already".
  - That row calls `layout()`. On "the Phase 1 tree" named in the heading it fails because `out/ui5project.js` is absent, which is not the stated reason.
  - "Phase 1 tree" and "before Phase 3/4" differ by Phase 2. After Phase 2, the `layout:` row and the load-order row are green, although their third column says "does not exist".
  - The `test/ui5deploy.test.cjs` table has no "Fails before" column.
- Recommendation: name one baseline per row (after Phase 1 or after Phase 2). Mark guard rows as "expected green; not part of the red record". Add the missing column.

**M8. The Gate chains a command that exits 1 by design.**

- Scope: "Test Plan", Gate paragraph, quote: "`node factory/lengths.cjs 120` lists neither `prepare` nor `watchEdits`". Same command in Phase 1 step 3 and Phase 4 step 6.
- Problem: `factory/lengths.cjs` exits 1 when any function exceeds the limit. The spec states `planStage()` is 150 lines, so at 120 the command always fails. The Gate lists it between commands that must exit 0. The limit 120 is unexplained here; `factory/checks.sh` uses 150.
- Recommendation: write "exit status 1 is expected; pass means its output names neither function", and give the reason for 120 in one clause.

### Nit

**N1. An empty diff cannot be inspected line by line.**

- Scope: Gate paragraph, quote: "`git diff test/traces/` empty (inspected line by line, never `UPDATE_TRACES=1`)".
- Recommendation: "must be empty; if it is not, read each changed line and fix the code. Never run `UPDATE_TRACES=1`."

**N2. The USER-GUIDE caveat names no user action. CALIBRATE.**

- Scope: "Phase 5", quote: "Changes made while the confirmation is open to files only a custom task reads are not detected."
- Problem: the modifier order is hard to parse, and the reader is not told what to do.
- Recommendation: "While the confirmation is open, do not change files that only a custom build task reads; FioriOps cannot detect such a change. Preview again if you did."

**N3. "Unchanged" is contradicted by the next step.**

- Scope: "Phase 2", quotes: "Move from `src/ui5deploy.ts`, unchanged:" and "`tree(text: string, dropped…)`: the only change".
- Problem: `tree` is in the unchanged list. Its doc comment ("without the values of DROPPED keys") and the header comment (about `ui5-deploy.yaml` targets) must also change.
- Recommendation: "unchanged except `tree` (step 2) and the comments that name `DROPPED` or `ui5-deploy.yaml`".

**N4. Constants are listed as functions.**

- Scope: "Phase 2", quote: "and the functions `fail`, `scan`, `dash`, `tail`, `ESCAPES`".
- Problem: `ESCAPES` and `NOT_TEXT` are constants.
- Recommendation: "the functions and constants".

**N5. The import list parses two ways.**

- Scope: "Phase 2", quote: "`Shown` from `./names` and `./yaml`".
- Recommendation: "`Shown` from `./names`, and the reader from `./yaml`".

**N6. The import cleanup is incomplete.**

- Scope: "Phase 2", quote: "The `constants` import goes."
- Problem: in `src/ui5deploy.ts`, `fs` from `node:fs/promises` is also used only inside `readTarget()` (lines 386-393).
- Recommendation: state whether that import goes too. The "stay" list also omits the `Detection` type.

**N7. The phase heading understates the change.**

- Scope: heading "Phase 2 - The reader as a leaf module, and `src/ui5project.ts` (new code, not yet called)".
- Problem: the phase also rewrites `readTarget()` and `detect()`, which are called.
- Recommendation: "(`ui5project.ts` not yet called)".

**N8. The return behaviour of the `layout()` steps is uneven.**

- Scope: "Steps of `layout(root)`", quote: "return `{ web: "webapp", rebuild: REBUILD.yaml }` at once".
- Problem: step 2 gives an object with no verb, and step 4's "skip step 5" is the only other control-flow note.
- Recommendation: use "return" in every terminating step and drop "at once".

**N9. Filler.**

- Scope: "Phase 1", quote: "stays exactly as today".
- Recommendation: "is unchanged".

**N10. The test name overclaims. CALIBRATE.**

- Scope: Test Plan, `test/dist.test.cjs` table, quote: "`every engine module loads as the first module`".
- Problem: the row loads eight modules; CLAUDE.md lists more than twenty engine files. The working directory for `require("./out/…")` is not stated.
- Recommendation: rename to "the modules on the build load path each load first", or iterate over `out/*.js` except `extension.js`. Set `cwd` to the repository root.

**N11. A sentence sits in the wrong row. RELOCATE.**

- Scope: `test/commands.test.cjs` table, custom-task row, quote: "`webapp/` stays beside `ui/` in the `ui/` fixture so `projects()` still finds the app."
- Recommendation: move it to the `distWorkspace` paragraph or the first row.

**N12. Evidence and assertion are mixed in one cell. RELOCATE.**

- Scope: `test/dist.test.cjs` table, quotes: "Checked at HEAD on 2026-12-17:" (in "What it asserts") and "the link is built from."
- Recommendation: move the HEAD observation to the "Fails before" column and write "the linked folder builds and succeeds".

**N13. Three names are used for the records, and the scope list contradicts them.**

- Scope: Test Plan, quotes: "the job's review record", "the job record", "the handoff report"; Target Scope, quote: "`factory/*`" under "Not touched".
- Problem: it is unclear whether these are one document or three. CLAUDE.md places job folders in `factory/jobs/`, which "Not touched: `factory/*`" excludes.
- Recommendation: use one term per artefact with its path. Narrow the exclusion to `factory/checks.sh`, `factory/config.json` and `factory/lengths.cjs`.

**N14. "Factory surfaces" does not match the factory's terms.**

- Scope: Gate paragraph, quote: "Factory surfaces: `code` and `security` (route the security review: SA-07, path containment)".
- Problem: `factory/config.json` defines surfaces `ui` and `security`; `code` is a routing role. "Route" is undefined here.
- Recommendation: "Reviews: code, plus the `security` surface for SA-07 and path containment".

**N15. Overlong sentences and an uneven list.**

- Scope:
  - The `distWorkspace` sentence ("add a helper `distWorkspace(change)` that copies…") and the Gate paragraph are single sentences of 80 words or more.
  - In "Target Scope & File Boundary", the "Not touched" list mixes files with a function (`planStage()`), and gives a reason for `README.md` but none for `PUBLISHING.md`.
  - In the commands table, workspace B is "answered `"Continue"`" in one row and unanswered in another, although both refuse before the confirmation.
- Recommendation: break the helper and the Gate into numbered steps. Give a reason for each documentation file that stays. Remove the unused answer or explain it.

### Checked and consistent (KEEP)

- "`prepare()` is 140 lines" matches `src/build.ts:268-407`.
- The replaced `previewEnd()` line matches `src/deployment.ts:1497`.
- The quoted `planStage()` comment exists at `src/deployment.ts:1211-1212`.
- The refusal log text matches `refuse()` at `src/deployment.ts:731-737`.
- `/^tsconfig.+\.json$/i` does exclude `tsconfig.json`.
- The existing test names, the `## Unreleased` heading, the "For build files" list, the "Setup" table and the "Workspace code" paragraph all exist as cited.
- The pending-host-case caveat and both "re-verify after spec 026" notes each name a concrete decision.
