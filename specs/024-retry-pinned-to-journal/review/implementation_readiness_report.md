# Stage 9 · Implementation Readiness Test · spec 024 (retry pinned to journal)

Target: `specs/024-retry-pinned-to-journal/spec.md`, DetailedRange lines 228–365 (from `## Detailed Implementation Plan`). Mode: uninterrupted, single pass, direct dispatch. Reviewers: egm-implementation-readiness (agents/implementation_readiness.md, standard implementation-readiness-standard), egm-codebase-details (agents/codebase_details.md, standard implementation-readiness-standard), egm-style (agents/style.md). Each ran as a fresh headless Claude Code process (`claude -p`, Read/Grep/Glob only, no conversation history) with the GoldfishContext of Stage 5, told to check every anchor against the current source. All three completed.

Note: the repository moved during the review. HEAD went from `caf4d05` (src as at `e1d65b9`) to `02ce936` and `59b0790`, and other jobs had uncommitted edits in `src/`. The reviewers read a moving tree; the resolution froze the base at `59b0790` (see goldfish_review_report.md).

## egm-implementation-readiness

### Implementation Readiness review: spec 024, "Detailed Implementation Plan" (lines 228–365)

**Verdict: not ready.** Followed word for word, the plan breaks one existing test outside its file boundary, fails `tsc` in one step, and probably misses its own 115-line budget for `run()`. Its sizes and line numbers describe `e1d65b9`, not the current tree.

**Baseline.** `.git/logs/HEAD` shows HEAD at `59b0790`, about five reflog entries past `e1d65b9`; the latest commit is "Deploy into the webapp/ folder of a BSP that holds a whole project". The tree also changed while I was reading: `src/deployment.ts` shifted by 37 lines when `chooseLiveBsp` gained an "Existing / New BSP application" pick, and `test/live.test.cjs` gained matching answers. Nothing was run; every size is counted from the file the way `factory/lengths.cjs` counts.

### Stale claims

| Plan claim                                                                            | Current source                                                                           |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| dispatch line "line 612 at the base commit"                                           | `src/extension.ts:617` (text unchanged)                                                  |
| `run` 98                                                                              | 105 (`deployment.ts:747–851`)                                                            |
| `remembered` 64                                                                       | 69 (`853–921`)                                                                           |
| `showPlan` 80                                                                         | 86 (`1419–1504`)                                                                         |
| `planRows()` (130 lines)                                                              | 144 (`flow.ts:270–413`)                                                                  |
| `modeOf` 52, `localEdit` 99, `chooseApp` 142, `activate()` 139                        | still correct                                                                            |
| "Directly after `const app = await chooseApp(c, tx, root, r, sys.live, sys.source);`" | no such line; the call spans `797–804` and passes `{ ...r, reuse: sys.reuse }`           |
| live first-run answer scripts                                                         | the wizard now asks "Existing BSP application / New BSP application" before the BSP name |

Still valid:

- **Insertion points:** `review?: string;` in `Row`; the `saved` line in `remembered`; the single `ui.changes(rows);` in `showPlan`; the `if (op === "retry") { … }` block in `modeOf`; `stopped`; the five-parameter `cancelRows`.
- **Types:** the `JournalIn` and `ShowIn` additions are present on `Displayed` and `Planned`.
- **Trace:** `sim-retry-nothing.json` matches the described diff (`log`, `tree`, `sap` are empty today).
- **Tests and docs:** the three `cancelRows(` calls in `test/flow.test.cjs`, the named tests, and the doc anchors in `USER-GUIDE.md`, `TROUBLESHOOTING.md` and `CHANGELOG.md`.

### Blocker

**B1. Step 8 breaks a guard test that is outside the file boundary.**

- Cite: Phase 3, step 8: "import `isOpen` from `./retry`, `resumeRow` from `./flow`".
- Problem: `test/package.test.cjs:203–218` ("a local edit cannot reach SAP: src/local.ts imports no client") deep-equals the exact import list of `src/local.ts`. The new `./retry` entry and the extra `./flow` name make it fail. That file is not in "Target Scope & File Boundary", so the implementer must either breach the allowlist or redesign the step.
- Recommendation: add `test/package.test.cjs` to Modified and give the new expected list: add `["retry", ["isOpen"]]` and put `resumeRow` in the `flow` entry.

### Major

**M1. `pin` is not added to `PlanIn`, so step 4 does not compile.**

- Cite: Phase 3, step 4: "add `"pin"` to the `ModeIn` `Pick` list".
- Problem: `planStage(x: PlanIn, …)` calls `modeOf(x, …)` at `deployment.ts:1219`, and `PlanIn` (`550–569`) has no `pin`. Once `remembered()` returns `pin` as a required property, `tsc` rejects the call. The scope line also names only "the `JournalIn`, `ModeIn` and `ShowIn` types".
- Recommendation: add `"pin"` to `PlanIn` in step 4 and to the scope line.

**M2. The `run()` budget is computed from a stale size and likely breaks SC-003.**

- Cite: Phase 3, step 2: "Budget: `run()` 98 → about 107"; Target Scope: "no behaviour-preserving extraction is needed first".
- Problem: `run()` is 105 lines now. The `const pin = …` line is 81 columns and wraps; the `ensure(…)` with its five-part text formats to about 10 lines. My estimate is 117–118, over the 115 that step 10 and SC-003 require.
- Recommendation: recount at HEAD and decide the extraction in the plan, for example a named `samePackage(app, pin)` helper with its exact signature and position.

**M3. Phase order contradicts the "fails at base" column, and Phase 3 ends red.**

- Cite: Phase 2: "Each must fail for the reason stated in its row"; Test Plan: "`src/retry.ts` does not exist (`Cannot find module '../out/retry'`)".
- Problem:
  - Phase 1 creates `src/retry.ts` and `resumeRow`, so in Phase 2 the three `retry.test.cjs` rows pass and cannot be recorded red.
  - The "(updated)" rows are edited only in Phase 4.
  - After Phase 3 the cancel `args` assertions, `sim-retry-nothing`, the `cancelRows` cases and the test of B1 fail until Phase 4.
  - Phases 3 to 5 name no checkpoint command.
  - The Guards table lists the `test/flow.test.cjs` `cancelRows` journal case as passing at base; it cannot, because `cancelRows` has no journal parameter there.
- Recommendation:
  - Write and record the red tests before Phase 1, or record the `retry.test.cjs` rows red against `e1d65b9` and say so.
  - Merge Phases 3 and 4 into one checkpoint ending with `npm run lint && npm test`.
  - Move the `cancelRows` case to the failing-first table.

**M4. Several test scripts leave the scenario for the implementer to work out.**

- Cite: Test Plan, row 1: "Full on ZB cancelled likewise".
- Problems:
  - The second Full cannot use `{ label: "", root }`: `sel<root>` holds ZA, and re-picking Simulation keeps `reuse`. The probe uses `ed.run("fdm.full")` with answers `0, "Simulation", 0, "$TMP", "ZB", "Continue"`. The plan gives neither that script nor the `catalog` and remote-state setup for ZA and ZB.
  - "an old Continue Deployment of a run replaced by a later cancel": a notification in `test/vscode-fake.cjs` resolves once, so the first retry must be started from the row `args`. Also unstated: the `cancel.after` value for the second cancel and how many files remain.
  - "a preview of a target with an unfinished deployment…": `fdm.preview` with `{ label: "", root }` on a remembered Simulation target asks "Deploy to which system?" again; the "Simulation" answer is missing.
  - Live tests: the first Full needs the new "New BSP application" answer. Name the helper to reuse (`first()` in `test/live.test.cjs`).
  - `runItem.detail` uses `toLocaleString()`; the assertion form is not stated.
- Recommendation: give each new test its full `ed.answers` list and state setup. For `runItem`, assert that `detail` equals `e.result + " · started " + new Date(e.start).toLocaleString()`.

**M5. Spec 026 describes a different spec 024.**

- Cite: Phase 1, step 5: "The only statement of "unresolved"; spec 026 adds its marker here."
- Problem: `specs/026-unified-sidebar-status/spec.md`, line 116, expects 024 to have landed `continuable` and a retry-only prefix `x.pin ? [continueRow(…), ...rows] : rows`. Line 138 defines `openFor` itself. The target exports `isOpen`, `newestFor` and `openFor`, and keys the row by `openFor`. Spec 026 is the stale side.
- Recommendation: update 026 before 024 is built, or note in 024 that 026's wording is superseded. Otherwise the 026 job rewrites `src/retry.ts`.

**M6. Side effects of a refusal are not decided.**

- Cite: Phase 3, step 2: "directly before `const r = await remembered(c, op, arg, root);` insert".
- Problem:
  - At that point `run()` has already set `c.planned = undefined` and called `forgetPreview(c, canon)`. A refused stale click therefore voids the Deploy buttons of a preview still on screen, while FR-003 says "no further action".
  - The package `ensure` runs after `chooseApp()` has written `sel<root>` with the new package and dropped its remembered request.
- Recommendation: say for each whether it is accepted as today's behaviour or must be avoided, and add an assertion either way.

**M7. `factory/jobs/<job>/` is a placeholder and outside the boundary.**

- Cite: Phase 6: "in `factory/jobs/<job>/`".
- Problem: the job folder name and the files written there are not given, and the folder is not in Target Scope. `factory/README.md` lists `job.json`, `intake.md`, `build.md`, `round-N/` and `decision.md`.
- Recommendation: name the folder (`factory/jobs/024-retry-pinned-to-journal/`), list it in the boundary as a glob, and say which file holds the Phase 2 red run. Give `<probes>` a real path or say it is supplied by the owner.

**M8. Phase 5 leaves a troubleshooting row wrong and misplaces the `CLAUDE.md` edit.**

- Cite: Target Scope: "`TROUBLESHOOTING.md` (the two rows "Upload interrupted" and "Cancelled: … files were uploaded")"; Phase 5: "add a row".
- Problem: scope says two existing rows change, but Phase 5 only adds two new ones. The existing row "Run **Retry Interrupted Deployment** with the same target" becomes false, since the palette retry no longer asks for a target. Separately, `CLAUDE.md` has no separate "engine file list": it is one long sentence in the Layout bullet for `src/core.ts`.
- Recommendation: give the replacement text for the existing row. For `CLAUDE.md`, name the neighbour to insert after (for example after the `flow.ts (…)` entry).

### Nit

- **N1.** Phase 3, step 4: "when no other read is left". `root` and `target` have no other read in `modeOf`; make the removal unconditional.
- **N2.** Phase 3, step 5: "`reuse.request` is the pinned request". True only live. In Simulation with a transportable package, `chooseWriter` calls `transport(…)`, which always asks. Narrow FR-004, or state this.
- **N3.** Phase 1, step 5: `Pin` is a union with no stated discriminator. Say `"refused" in pin`.
- **N4.** Target Scope lists `continueRow` for `test/flow.test.cjs`; Phase 4 specifies only `cancelRows` and `resumeRow` cases.
- **N5.** `ARCHITECTURE.md` also has a module diagram (line 17, `Run --> Flow[…]`). Say whether `retry.ts` goes in it.
- **N6.** Phase 6: "Route the UI review … as the job's `ui` surface" names no file or command.
- **N7.** `test/host.cjs:127` matches the quoted line. Whether `exec("retry", 0)` passes depends on how `exec` treats the warning; state the expected `warnings` entry.

## egm-codebase-details

### Codebase Details review: spec 024, "Detailed Implementation Plan" (lines 228–365)

**Verdict: not ready to build.** Three blockers and eleven majors. The plan was written against `e1d65b9`, but the tree has moved: the reflog shows two source commits after it ("Simulation no longer sticks to an application; Start Fresh…" and "Deploy into the webapp/ folder…"). `src/deployment.ts` and `test/live.test.cjs` also changed while I was reading (a new `remember()` and a new live test appeared). I checked by reading only; nothing was compiled or run.

### Blockers

#### B1. Step 8 breaks an existing test that the plan does not list

- **Citation:** "Phase 3 – Pinning in the deploy flow", step 8: "import `isOpen` from `./retry`, `resumeRow` from `./flow`".
- **Problem:** `test/package.test.cjs`, "a local edit cannot reach SAP: src/local.ts imports no client", asserts the exact import list of `src/local.ts` with `deepEqual`. Both new imports change that list, so the test fails. The file is not in "Target Scope & File Boundary" and the Phase 4 audit does not mention it.
- **Recommendation:** Add `test/package.test.cjs` to Modified. Give the new expected list: a `["retry", ["isOpen"]]` entry and `resumeRow` in the `flow` entry.

#### B2. Several failing-first tests cannot reach the state they assert with the shared fixture

- **Citation:** "Test Plan": "Full on ZREVIEW cancelled; `fdm.retry` with the cancel row's args → Verified" and "Run 1 cancelled, retry (pinned to run 1) cancelled again → run 2".
- **Problem:** In `setup()` of `test/commands.test.cjs` SAP holds every local file except `Component.js`. `test/traces/sim-cancel.json` shows `Component.js` is the one file uploaded before the cancel. After that SAP equals the local files, so the retry takes the `adopt()` branch of `run()`, which asks "Use the files on ZREVIEW as the baseline?" and writes no History entry. No `Verified` entry and no run 2 can appear. This is my reading of the code, not a run.
- **Also affected:** "a dismissed Continue Deployment keeps its pinned row first" says the base head row is "Incremental"; on this fixture I expect "Up to date" and the `adopt()` question. The (a) part of the journal-without-root test expects a "confirmation title" and hits the same question.
- **Recommendation:** Name the fixture for these tests: a BSP whose simulated index differs in at least three files (for example an empty catalogued BSP, as the owner's probe uses). Restate each "fails at base because" against it.

#### B3. `PlanIn` is missing from the type changes, so step 4 does not compile

- **Citation:** Phase 3 step 4: "add `"pin"` to the `ModeIn` `Pick` list".
- **Problem:** `planStage(x: PlanIn)` calls `modeOf(x, arg, review, base)`. `PlanIn` is its own `Pick` and has no `pin`, so `tsc` rejects the call. The boundary names only "the `JournalIn`, `ModeIn` and `ShowIn` types".
- **Recommendation:** Add `"pin"` to `PlanIn` in step 4 and in the boundary list.

### Majors

#### M1. `run()` goes over the 115-line budget on the current source

- **Citation:** "Function sizes at the base commit … `run` 98" and step 2: "Budget: `run()` 98 → about 107".
- **Problem:** `run()` is 105 lines now. The two pin lines plus the `ensure(...)` with its five-part text, wrapped by prettier, add about 12. That gives about 117, which fails step 10 and SC-003. No extraction is named.
- **Recommendation:** Name one, for example a `samePackage(pin, app)` helper or a text builder in `src/flow.ts`, and re-measure.

#### M2. Stale sizes and anchors

| Plan says                                                              | Current source                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `run` 98                                                               | 105                                                                 |
| `remembered` 64                                                        | 69                                                                  |
| `showPlan` 80                                                          | 86                                                                  |
| "`planRows()` (130 lines)"                                             | 144, six below the hard gate                                        |
| dispatch "line 612"                                                    | line 617, text unchanged                                            |
| "`const app = await chooseApp(c, tx, root, r, sys.live, sys.source);`" | the call now passes `{ ...r, reuse: sys.reuse }` over several lines |

- **Still correct:** `modeOf` 52, `localEdit` 99, `chooseApp` 142, `activate` 139.
- **Recommendation:** Re-run `node factory/lengths.cjs 40` and re-quote the `chooseApp` anchor.

#### M3. Phase 2 cannot record the red runs it promises

- **Citation:** "Phase 2": "Each must fail for the reason stated in its row", and the `test/retry.test.cjs` rows: "`src/retry.ts` does not exist (`Cannot find module '../out/retry'`)".
- **Problem:** Phase 1 step 5 already creates `src/retry.ts`, so these three tests pass the first time they run. Phases 2 and 3 also end with a red suite, against the standard's rule that each phase leaves the code testable.
- **Recommendation:** Move the red recording before Phase 1, or say these rows are recorded against the base commit. State which phases are allowed to be red.

#### M4. `test/flow.test.cjs` needs a changed assertion, and the guard cannot pass at base

- **Citation:** Phase 4: "every `cancelRows(` call gets a sixth argument `"j1"`; add an assertion"; "Guards (pass at base and must keep passing)" listing the "`cancelRows` case".
- **Problem:** The existing `a.deepEqual(rows[0].args, [{ label: "", root: "/r" }])` fails once `journal` is in the args; it must be changed, not only added to. The guard row asserts a field that does not exist at base.
- **Recommendation:** State the new `deepEqual` value and move that row to the failing-first table.

#### M5. The plan ignores the Simulation system question added after the base commit

- **Citation:** "Test Plan": "`fdm.preview` with `{ label: "", root }`" and "(b) … previews the remembered target exactly as without `journal`".
- **Problem:** `remembered()` now returns `ask`, true for a non-retry row command on a remembered Simulation target. `chooseSystem()` then asks "Deploy to which system?". Neither test scripts an answer, and the fake editor throws on an unscripted question.
- **Recommendation:** Add the "Simulation" answer to both tests. Note in step 3 that a pinned retry leaves `ask` false.

#### M6. The ZA/ZB tests do not say how the second run reaches ZB

- **Citation:** "Test Plan": "Full on ZA cancelled after the first file …, Full on ZB cancelled likewise".
- **Problem:** A row-argument Full reuses the remembered ZA. The ZB run has to start from the palette with the full answer list. No command or answers are given, so the implementer must design it.
- **Recommendation:** Give the command and answers per run, for example `ed.run("fdm.full")` with `0, "Simulation", 0, "$TMP", "ZB", "Continue"`.

#### M7. The two-root fixture contradicts the fake editor

- **Citation:** "Fixture rules": "copies `test/freestyle` into one `fs.mkdtempSync` folder per root".
- **Problem:** `editor(folder)` in `test/vscode-fake.cjs` has one workspace folder and `findFiles` walks only that. A root in a second temp folder is not in `c.roots()`, so `run()` asks "Choose the application" and the "nothing asked" assertion fails.
- **Recommendation:** Put both copies under one workspace folder (for example `ws/a/freestyle` and `ws/b/freestyle`), each with the `node_modules` link.

#### M8. The file boundary and Phase 5 disagree, and two files are missing

- **Citation:** Boundary: "`TROUBLESHOOTING.md` (the two rows "Upload interrupted" and "Cancelled: … files were uploaded")"; Phase 5: "add a row … and a row …".
- **Problem:** Phase 5 only adds rows and gives no new text for the two existing ones. The "Upload interrupted" row still says "Run **Retry Interrupted Deployment** with the same target", which is false once no target is asked.
- **Also missing from the boundary:**
  - `AGENTS.md`, which carries the same engine-file list as `CLAUDE.md`.
  - The `factory/jobs/<job>/` records that Phases 2 and 6 write.
- **Recommendation:** Give the replacement text and add both paths.

#### M9. A refused click still voids the preview on screen

- **Citation:** Step 2: "directly before `const r = await remembered(c, op, arg, root);` insert".
- **Problem:** That point is after `c.planned = undefined` and `forgetPreview(c, canon)`. A stale button that is refused therefore invalidates the Deploy buttons of a preview of the same application, although FR-003 says "no further action".
- **Recommendation:** Either accept and state this (it is today's behaviour for a warned retry) or move the pin resolution before those two lines. Add a test for the choice.

#### M10. Step 5 is only true for live runs, and the package stop leaves state behind

- **Citation:** Step 5: "`reuse.request` is the pinned request".
- **Problem:** A Simulation run outside `$TMP` goes through `transport()`, which reads `state.get("last" + k)` and always asks; it never reads `reuse.request`. Separately, `chooseApp()` writes `sel<root>` before step 2's `ensure` runs. A run stopped for a changed package has already stored the new package as the remembered target.
- **Recommendation:** State both, and decide whether the package check should precede the `sel<root>` write.

#### M11. What the plan says spec 026 will do does not match spec 026

- **Citation:** Step 5 of Phase 1: "spec 026 adds its marker here"; step 8 of Phase 3: "spec 026 replaces it with `openFor`".
- **Problem:** Spec 026 names `continuable` (not `isOpen`), defines `openFor` itself, and describes 024's prefix as "`x.pin ? [continueRow(…), ...rows] : rows`". Its line 116 lists exports this plan does not create.
- **Recommendation:** Align the two specs before building either.

### Nits

- **N1.** Phase 4 "FR-009 audit … at the base commit": redo the grep on the current tests. `test/live.test.cjs` gained "live: an interrupted first deployment keeps its BSP, package and request for the next run", which ends `Interrupted`; it shows no plan afterwards, so I expect no change.
- **N2.** "`factory/jobs/<job>/`": name the folder (existing pattern: `factory/jobs/023-pull-keeps-newer-local-save/`).
- **N3.** `<confirmation title>` in the palette test: give the text ("Run the simulated deployment?").
- **N4.** `runItem` uses `toLocaleString()`; say the test must not assert the exact date text.
- **N5.** Target Scope lists every path as Created or Modified, which is good; it should also say that nothing is deleted.

### Checked and correct

- **Anchors that still match:** `const saved = arg?.root ? state.get<Selection>("sel" + root) : undefined;`, `ui.changes(rows);` in `showPlan()`, the `stopped()` call and button argument, `review?: string;` in `Row`, and the `localEdit()` retry row text.
- **Types:** `Action.arg` is a `Row`, so the `journal` argument type-checks. `UploadIn` has `canon` and `live` for `newJournal`. `Planned` has `canon` and `target` for `showPlan`.
- **Config and build:** `key()` hashes system, client and BSP. `byTarget()` only orders. `reuses(true, …)` is always true. `noUnusedLocals` is on. `.vscodeignore` ships `out/**`, and `npm test` globs `test/*.test.cjs`, so the two new files need no registration.
- **Tests:** the three `commands.test.cjs` tests, the `ed.answers.push("Simulation", 0, "$TMP", BSP);` line, `exec("retry", 0, 0, 0, 0, 0)` in `test/host.cjs`, and `sap.pkg`, `sap.requests`, `sap.lockedIn` and `seen` in `test/fake-sap.cjs` all exist. `sim-retry-nothing.json` has empty `log`, `tree` and `sap`.
- **Docs:** the `USER-GUIDE.md` paragraph, `## Unreleased`, the `ARCHITECTURE.md` module table, the `CLAUDE.md` Layout list and the six-column `specs/README.md` row format match.
- **Owner's documents:** rule 6 fixtures, the 120-line pre-extraction rule, `lengths.cjs 120` in the handoff, and `planRows`/`activate` listed for 035-B all match the execution plan.

## egm-style

### Style Goldfish review: spec 024, "Detailed Implementation Plan" to end

**Caveat on evidence.** `src/deployment.ts` changed while I was reading it: every function from `forgetPreview` down moved 37 lines between two reads. The functions I measured kept their lengths, and `src/retry.ts` does not exist. I could not run git or `lengths.cjs`, so findings 1 and 2 are mismatches against the tree I read, not proven spec errors.

### Major

**1. Function sizes do not match the tree**

- Citation: Target Scope & File Boundary, "`run` 98, `remembered` 64, `modeOf` 52, `showPlan` 80, `localEdit` 99, `chooseApp` 142".
- Problem: counting first to last line as `factory/lengths.cjs` does, I get `run` 105, `remembered` 69 and `showPlan` 86. `modeOf` 52 and `localEdit` 99 match. Every budget built on the three numbers is off: "`run()` 98 → about 107", "64 → about 80", "80 → about 83".
- Why it matters: from 105, the `run()` additions (two `pin` lines plus a multi-line `ensure(...)`) land at about 114 or more. Step 10 requires `node factory/lengths.cjs 115` to list none of them, and "spec 026 adds about 1" then leaves no room.
- Recommendation (CALIBRATE): re-run `node factory/lengths.cjs 40` at `e1d65b9`, paste the output, and recompute each budget. If `run()` ends within 3 lines of 115, say what gets extracted.

**2. Dispatch line number is wrong in the tree**

- Citation: Target Scope & File Boundary, "line 612 at the base commit".
- Problem: the quoted statement is at line 617 of `src/extension.ts`. That file did not change during my reads. `activate` starts at 504.
- Recommendation: drop the line number and cite by the quoted statement only, or re-measure. The same number appears in the Source Traceability table outside the range.

**3. Phase order contradicts the "fails at base because" reasons**

- Citation: Phase 2, "Each must fail for the reason stated in its row"; Test Plan, "`src/retry.ts` does not exist (`Cannot find module '../out/retry'`)".
- Problem: Phase 1 step 5 creates `src/retry.ts` before Phase 2 records the failing run. The three `test/retry.test.cjs` cases then cannot fail for the stated reason; they would pass. Phase 1 also adds `continueRow` and `resumeRow`, so a `resumeRow` case passes too.
- Recommendation: state which tree the red run is recorded against (base commit, before Phase 1), or move the red run before Phase 1, or reword the reasons.

**4. A guard is listed as passing at base but cannot**

- Citation: Test Plan, "Guards (pass at base and must keep passing)" and its row "`cancelRows` case | The journal id is in the first row's `args`."
- Problem: at base `cancelRows` takes five parameters and its `args` are `[{ label: "", root }]`. An assertion on the journal id fails at base.
- Related gap: Phase 4 says "add an assertion that `rows[0].args[0].journal === "j1"`" but does not say to change the existing `a.deepEqual(rows[0].args, [{ label: "", root: "/r" }])` in `test/flow.test.cjs`, which will fail once the journal is added.
- Recommendation: move the row to the failing-first table and name the existing assertion to update.

**5. "Each fails at base" is contradicted by its own table**

- Citation: Test Plan, "Failing-first cases (each fails at the base commit `e1d65b9` for the stated reason)" against the row "(b) passes at base (guard)."
- Problem: the blanket claim is false for sub-test (b). The "(updated)" rows are also listed here and again in Phase 4, so it is unclear which phase changes them.
- Recommendation (CALIBRATE): split (b) into the guards table and assign the updated tests to one phase.

**6. The changelog says rows name their run; the plan changes no visible text**

- Citation: Phase 5, "The button of a cancel notification and the Continue Deployment rows name the run they continue."
- Problem: the plan adds an invisible `journal` argument. The button label stays "Continue Deployment" and `resumeRow` keeps the text "last deployment <result> · continues with your current files", which names no run.
- Recommendation (CALIBRATE): "…are tied to the run they continue", as the USER-GUIDE text in the same phase already says.

**7. The troubleshooting remedy does not work for entries written by this release**

- Citation: Phase 5, "Add the connection again with the same address and client, then continue."
- Problem: `connectionOf` in Phase 1 step 5 matches a new entry on "`id === e.profile`". `profileOf` in `src/connections.ts` gives a new or edited connection `id: randomUUID()`. A re-added connection has another id and is still refused. The remedy holds only for legacy entries, and those also need the same user.
- Recommendation: correct the remedy to something the resolver accepts (for example, start a new deployment), or change the rule. Do not ship advice the code refuses.

**8. Target Scope and Phase 5 disagree on TROUBLESHOOTING.md**

- Citation: Target Scope, "`TROUBLESHOOTING.md` (the two rows "Upload interrupted" and "Cancelled: … files were uploaded")" against Phase 5, "add a row … and a row …".
- Problem: scope says two existing rows are modified; Phase 5 only adds two new rows and gives no new text for the existing ones. The existing "Upload interrupted" row tells the user to run Retry "with the same target", which no longer applies once Retry stops asking for the target.
- Recommendation: give the replacement text for both existing rows, or remove them from the scope list.

**9. Claims about spec 026 do not match spec 026**

- Citation: Phase 1 step 5, "spec 026 adds its marker here"; Phase 3 step 8, "spec 026 replaces it with `openFor`".
- Problem: spec 026 describes spec 024 as delivering `continuable` and a "retry-only prefix `x.pin ? [continueRow(…), ...rows] : rows`" in `showPlan()`. The target defines `isOpen`, `newestFor`, `openFor` and `resumeRow`, and its Alternative 7 rejects the pin-only prefix. Spec 026 also defines its own `openFor`.
- Recommendation (CALIBRATE): align the two specs' names, or cut the forward references to "spec 026 changes this" without naming functions.

### Nit

**10. "Failed" is not a result value**

- Citation: Phase 4, "(`Cancelled`, `Interrupted`, `Failed`, `In progress`)".
- Problem: `src/` sets only `In progress`, `Cancelled`, `Interrupted` and `Verified`.
- Recommendation: drop `Failed`, or say where it is set.

**11. The trace audit claims more than it shows**

- Citation: Phase 4, "assert or imply an empty or verified History" and "No trace changes besides `sim-retry-nothing`."
- Problem: "or imply" is a hedge. The audit names the `sim-*` traces but not the five `live-*` traces or the five `flow-*` traces in `test/flows.test.cjs`, which also record `tree`.
- Recommendation (CALIBRATE): list each golden name with its final History state, or narrow the claim to the files audited.

**12. "CI only" is inaccurate**

- Citation: Phase 4, "It runs in CI only (`npm run host`)."
- Problem: `CLAUDE.md` says `npm run host` runs wherever a desktop VS Code is set in `CODE_BIN`.
- Recommendation: "not part of `npm test`; needs a desktop editor".

**13. "No behaviour change" overstates Phase 1**

- Citation: Phase 1 heading, "(build stays green, no behaviour change)".
- Problem: step 3 starts writing `profile` and `canon` into History, which step 6 itself admits.
- Recommendation: "no change the user or a test can see".

**14. `seen` cannot be empty without a reset**

- Citation: Test Plan, live row, "`seen` (requests to the mock) empty".
- Problem: the cancelled Full before the click already filled `seen`.
- Recommendation: say it is reset before the click, as the existing tests do with `seen.length = 0`.

**15. Forward notes that give the builder no decision**

- Citation: Phase 3 step 10, "Spec 025 then shortens `run()` by about 10 lines (`blockedText()`), spec 026 adds about 1."
- Recommendation: DROP, or RELOCATE to the Risks table. If finding 1 holds, it becomes a real constraint and belongs in step 2.

**16. A conditional instruction where a fact is available**

- Citation: Phase 3 step 4, "when no other read is left (`noUnusedLocals` reports it)".
- Problem: at base `modeOf` reads `root` and `target` only inside the removed block.
- Recommendation: state "Remove `root` and `target`".

**17. Open placeholders**

- Citation: Phase 3 step 7, "`<its description at the base commit>`"; Phase 2, "`factory/jobs/<job>/`"; Test Plan, "`<confirmation title>`".
- Recommendation: write the values: the description expression `plural(left.length, "file") + " not uploaded yet · " + where`, the job id, and the title text.

**18. One state, several words**

- Citation: Phase 1 step 5, "`later` is set only for a replaced run"; Test Plan, "(superseded: the warning of Story 1, scenario 2 …)"; Phase 5, "belongs to an older run".
- Problem: "replaced" and "superseded" are used for the same state. In the live row "superseded" also covers a run completed later, which rule 3 treats separately.
- Recommendation: pick one term per case.

**19. "Palette path" for a call that has a root**

- Citation: Phase 4, "(no journal) now takes the palette path".
- Problem: the argument has `root`, so no application is asked. Elsewhere "palette run" means no `root`.
- Recommendation: "takes the unpinned path of `pinRun`".

**20. Inexact document anchors and house terms**

- Citation: Target Scope, "`USER-GUIDE.md` (the "Cancel" section …)"; Phase 5, "with SAP service mocks"; Phase 5, "`| v0.3.5 | B | 023 |`".
- Problems:
  - The heading is "Cancel and continue a deployment".
  - Existing changelog entries say "against the loopback SAP mock".
  - The last README column is "Needs before it can be built"; the plan gives no reason why 024 needs 023, and the Groups table is not updated for group B.
- Recommendation: use the exact heading and the existing phrase; justify or change "023".

**21. Two thresholds without a reason**

- Citation: Phase 6, "files with `node factory/lengths.cjs 120`" against Phase 3 step 10, "`node factory/lengths.cjs 115`".
- Problem: both come from the owner's plan, but the reader sees two limits.
- Recommendation: add half a line: 115 is the working limit, 120 is the handoff report format.

**22. Table cells carry whole procedures**

- Citation: Test Plan, the "Asserts" column, for example the `resolvePin` row beginning "Fixture History of `Entry` objects (two roots, two targets, …".
- Problem: single cells hold up to nine assertions and parenthetical rationale, which is hard to check off.
- Recommendation: keep one sentence in the cell and move the steps to a numbered list under the table.

### Checked and kept

- The `resumeRow` text matches `localEdit()` at base.
- `ui.notify` accepts trailing actions.
- `trace()` records no `args`.
- `chooseRequest` returns a locking request before it looks at the remembered one.
- `planRows` 130 and `activate` 139 are the owner plan's figures.
- The fixture rules match the owner's rule 6.
- The handoff list matches the owner's "Verification and handoff for every job".
