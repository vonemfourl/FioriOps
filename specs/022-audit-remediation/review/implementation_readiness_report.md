# Stage 9 · Implementation readiness, codebase details, style (DetailedRange)

Mode: REVIEW. Target: `specs/022-audit-remediation/design.md`, from "## Detailed Implementation Plan" (line 115) to the end. I checked every claim against `src/`, `test/` and `factory/` and ran nothing. The main problem is step 10: its claims about current code and existing tests do not hold, so the plan cannot be carried out as written.

## Implementation Readiness

1. 🔴 **Blocker. Step 10: reusing `c.preview` requires design choices the plan never makes.**
   - **Scope:** the step 10 row, which says "use `c.preview` bundle (`verify()`)… same review id… skip `inventory()`". Files: `src/deployment.ts`, `test/commands.test.cjs`.
   - **The data the step reuses is not stored.** `Preview` (`src/deployment.ts:111`) holds `root, ts, conn, bsp, source, index, files, base, conflicts, kept, sim`. It has no bundle, no `verify`, no `build`, `omitted` or `left`, and no review id. `showPlan()` creates `id` (line 1182) but does not pass it to `replace()`. The implementer must decide where to keep the bundle and id, and how they survive the Deploy run's own `showPlan()` → `replace()`.
   - **"Matching review" is undefined.** Today the match is decided by `reviewMismatch(review, x.now)` after `planStage()` returns. With step 10, `now.remote` and `local` come from the review, so the check compares the review with itself.
   - **Not said:** whether `repo.validate(target)` and the shared `x.tx.seen` lookups still run on this path.
   - **The SAP-change outcome is undesigned.** "The review check that compares SAP's files moves to that read" does not say what the user sees. `deploy()` in `src/core.ts` has no review and calls no `refuse()`. It throws "Remote changed. Preview again.", but only after:
     - `chooseWriter()` has shown the confirmation and possibly created a transport request;
     - `record()` has called `save()`, which writes a history entry (`src/deployment.ts:1508–1511`).
   - **Resulting regression.** `finally` turns "In progress" into "Interrupted". `showRows()` then shows "last deployment interrupted · Retry". Under the standing ADR, a retry without a baseline overwrites files that differ. Today the run stops with "Deploy from the preview refused… Nothing was sent." and no history entry. The plan must say whether to map this error back to `refuse("remote")` and keep it out of history, or accept the regression.
   - **The local-edit case is also undecided.** A failed `verify()` throws "Sources or tooling changed. Preview again." It does not call `refuse("local")`, which today produces the `STALE_PLAN` warning, the rows and the Preview Again button.

2. 🔴 **Blocker. Step 10: the named test evidence cannot pass or cannot be observed.**
   - **Scope:** the step 10 test cell: "existing 'refuses every change after the preview' cases stay green; trace of `sim-review-once` shows one inventory fewer".
   - **The existing tests fail.** Four subtests change SAP after the preview:
     - "preview, then a teammate changes SAP" (tree and notification);
     - `staleAfter("added")` and `staleAfter("deleted")`.

     They assert `history.length === 0`, a message starting with `STALE`, and goldens (`sim-stale-tree`, `-notification`, `-added`, `-deleted`) whose `asked` list contains no modal. Under step 10 all of these fail: the modal is asked, a history entry is written, and the message changes. `staleAfter("local")` (golden `sim-stale-local`, log "the local is not what…") also fails unless the `verify()` failure is mapped to `refuse`.
   - **The trace cannot show the saving.** `test/traces/sim-review-once.json` has `"sap": []`. Simulation traces record no requests, and the fake's `withProgress` ignores titles.
   - **No existing test can be the failing-first case.** No HTTP-backed test (`test/live.test.cjs`, `test/flows.test.cjs`) presses a preview's Deploy button.
   - **Guidance:** specify a new `serve()`-backed test that counts inventory requests from `seen`. Name every golden that changes and say what it should contain.

3. 🟡 **Major. Step 10 is out of scope as written.**
   - **Scope:** step 10 against the Non-goals line "No change to the SAP protocol (requests…) before the live run" and `docs/adr/2026-12-16-fewer-reads-per-deployment.md`.
   - Removing the planning inventory changes the request sequence and when a remote change is detected. The ADR lists the three inventories and defers removal (options B and C) to the owner after the live run. Step 10 is a new option outside the ADR, and "After the steps" has no ADR update.
   - **Guidance:** either move step 10 to Phase 2 or 3, or add an ADR amendment as an explicit step.

4. 🟡 **Major. Step 1: the engine cannot use `SHOWN`, and the message list is not given.**
   - **Scope:** the step 1 row, "rethrow `Error`s whose message passes `SHOWN`'s list of build messages… add the messages to `SHOWN`".
   - `SHOWN` lives in `src/extension.ts`, the only file that imports `vscode`. Constitution rule 2 forbids `src/build.ts` from importing it. The plan must say where the shared list lives (for example, exported from `build.ts` and consumed by `SHOWN`), and must add `src/extension.ts` to Files.
   - **Messages not enumerated.** "Sources or tooling changed. Preview again." does not match the existing `Source changed` prefix. Neither it nor "Invalid preload" is in `SHOWN`. The checks reachable from the inner `try` (`stage`/`walk`/`regular`: "Expected regular file", "Linked build output file", "Invalid build output type" and others) are not listed either.
   - **The cause-logging claim contradicts the code.** `failure()` (`src/extension.ts:436–438`) logs `shown(cause)`, not the error class. The plan's "logged as the error class only" needs a change to `failure()`, which the plan does not list.
   - **The test has no deterministic method.** "A source file changed during the build" means racing a real UI5 build. A deterministic case exists: a fixture whose preload lacks `<id>/Component`, which throws "Invalid preload".

5. 🟡 **Major. Step 2: the lock handling and the test assertion are incomplete.**
   - **Scope:** the step 2 row; the command loop at `src/extension.ts:562–583`.
   - The loop's `finally` sets `busy = false` and runs `refresh()` and `edits.flush()`. The plan says "skip the busy check and do not take the lock". It does not say these commands must also skip the `finally`. A literal implementation would release a running operation's lock.
   - "Shows the output" cannot be asserted: the fake's `output.show()` is a no-op that records nothing.
   - The test must call `vscode.commands.executeCommand` from the answer function, not `ed.run`, which waits on `idle()` and would never return.
   - **Guidance:** also assert that `fdm.preview` started during the same run still gets "Another FioriOps operation is still running."

6. 🟡 **Major. Step 3: when and how the CA file is read is left open.**
   - **Scope:** the step 3 row: "called once in the constructor path or first request".
   - This leaves the choice to the implementer. The `SapSession` constructor is synchronous, while the design says the read is asynchronous.
   - Undecided details:
     - whether `connections.ts` `session()` does the check (it is the only production construction site);
     - the text `fieldError("ca")` returns while the user types;
     - whether `lstat` should refuse a symlinked CA file;
     - which fs API the spy targets.
   - "A server with a public chain still connects" cannot be built against the loopback self-signed fixture. The assertion should be that the `ca` passed to `request` contains `tls.rootCertificates`.

7. 🟡 **Major. Step 4: the child-process contract is missing.**
   - **Scope:** the step 4 row: "write a small script… run it with `execFile(node, …)` with timeout".
   - Undecided:
     - how `ui5.yaml`, the excludes and the output path reach the child (argv or a JSON file);
     - the timeout value;
     - whether the script is written per build to the temp folder or shipped (`.vscodeignore` is an allowlist);
     - how the child's "Preload exclusion requires an application ui5.yaml" and "…specVersion 2.3 or later" messages reach the parent unchanged. `SHOWN` allowlists them by the prefix "Preload exclusion".
   - The step's `require.cache` test does fail before the fix, because `createRequire(cliPackage)("js-yaml")` shares the test process's cache.

8. 🟡 **Major. Steps 9, 12a and 12b: the test is undecided or missing.**
   - **Step 9:** the cell says "expose a counter in test mode or test the cache function", leaving the choice open. The `git rev-parse` 5 s timeout has no test.
   - **Steps 12a and 12b:** the "fails before the fix" column says "existing suites must stay green" and "none here", which breaks Phase 1's rule "Each fix gets a test that fails on the current code". A failing-first case is available for 12a: Cancel during the build progress fires the listener at `deployment.ts:1008` and aborts `prepare()`.
   - **12a hazard:** `record()` registers `token.onCancellationRequested(report)`, and `report` calls `progress.report`. If the fake calls listeners from `report()` when `cancel.after` is reached, it recurses unless listeners fire once. The plan must say "once".

9. 🟡 **Major. Step 8: the storage model is wrong.**
   - **Scope:** the step 8 row: "remove `pkgs<id>`, keys starting `req<id>` and `bsp<id>`", with Files listing only `src/connections.ts`.
   - `Store` (`src/ui.ts:25`) has only `get` and `update`, no `keys()`. Prefix removal needs an interface change in `src/ui.ts`, the editor adapter and the test stores.
   - The keys are in different stores. `bsp<id><root>` is in workspace state (`c.state`, `deployment.ts:195`, `importflow.ts:111`). `pkgs<id>`, `req<id><pkg>` and `active` are in global state (`c.g`). Other workspaces' `bsp` keys cannot be reached at all.
   - **Not addressed:** Edit also mints a new id and deletes the old secret, orphaning the same keys.

10. 🟡 **Major. The files are not marked Create, Modify or Delete, and the test-file boundary is open.**
    - **Scope:** the step table as a whole.
    - No path is marked Create, Modify or Delete.
    - Several cells offer a choice of file: "`test/dist.test.cjs` or a new case", "`test/session.test.cjs` or diagnostics test", "`test/commands.test.cjs` or `flows.test.cjs`".
    - Trace files that will change are not listed.
    - Files missing from steps: `src/extension.ts` (steps 1 and 3), `src/ui.ts` (step 8), `test/ui5deploy.test.cjs` (an existing assertion changes in step 7).

11. 🟡 **Major. Phasing: the 150-line function gate is not accounted for.**
    - **Scope:** "Run `bash factory/checks.sh` after each step".
    - `prepare()` already spans lines 250–396 of `src/build.ts`, about 147 lines. `factory/lengths.cjs 150` fails a function over 150.
    - Steps 1 and 9 add to it, and step 10 adds to `planStage()` (943–1077). No extraction is planned, so the checkpoint after step 1 is likely to fail.

12. 🟢 **Nit. Step 7:** the plan does not say whether `--- # comment` or `--- key: v` on the first line is accepted.
13. 🟢 **Nit. Step 6:** it does not say whether `&#X41;` (uppercase `X`) or uppercase hex digits are accepted.

## Codebase Details

1. 🔴 **Blocker. Step 10 contradicts the code: it cites fields that do not exist.**
   - **Scope:** "`c.preview` bundle (`verify()`)" and "`c.preview` for this root, same review id".
   - `Preview` (`src/deployment.ts:111–127`) has no bundle, no `verify` and no review id. The bundle from `prepare()` is dropped after the run. Only `files` is kept in `replace()` (line 1196).

2. 🔴 **Blocker. Step 10 contradicts the tests.**
   - **Scope:** "the existing … cases stay green".
   - `record()` saves history before `deploy()` (`src/deployment.ts:1508–1511`). `deploy()` checks `sameIndex(before, p.remote)` only after `chooseWriter()` has confirmed and possibly created a request (`src/core.ts:186–190`).
   - The stale tests (`test/commands.test.cjs:59–147`) assert no history, a `STALE` message and goldens with no modal. All three break for the SAP-change cases.

3. 🔴 **Blocker. Step 10 contradicts the trace infrastructure.**
   - **Scope:** "trace of `sim-review-once` shows one inventory fewer".
   - `trace(ed, root)` records SAP requests only when `seen` is passed, and simulation tests pass none. `test/traces/sim-review-once.json` contains `"sap": []`.

4. 🟡 **Major. Step 1 omits messages missing from `SHOWN`.** "Sources or tooling changed. Preview again." (`build.ts:324`) and "Invalid preload" (`build.ts:360`) are not matched by `SHOWN` (`src/extension.ts:31`). The prefix `Source changed` does not match "Sources or…". The inner `catch` passes only `/^(Preload exclusion|Build output)/`. `failure()` logs a cause through `shown()`, not as the error class.

5. 🟡 **Major. Step 5's test example cannot work.** "`devuser` redacts … `dev%40user`" fails because `encodeURIComponent("devuser")` is `devuser`, and `dev%40user` encodes `dev@user`. No diagnostics test file exists; the `scrub` tests are in `test/filestore.test.cjs:270`.

6. 🟡 **Major. Step 7 leaves out an existing test.** `test/ui5deploy.test.cjs:289` asserts `unread("---\n" + good, 1)`, which is the behaviour step 7 reverses. The plan should name this as an intended change to an existing assertion. Line 290 (`good + "---\n" + good`) stays.

7. 🟡 **Major. Step 8 assumes a store that does not exist.** `Store` in `src/ui.ts` has no `keys()`. `bsp<id>…` is in workspace state; `pkgs<id>` and `req<id>…` are in global state (`deployment.ts:240, 1376, 1594–1600`). The vscode fake's `Memento` has `keys()`, but the `Ctx` type does not expose it.

8. 🟡 **Major. Step 12c does not match the fake's code paths.**
   - `exchange()` always sends `auth` and a `Cookie` header (`src/session.ts:254–268`), so the fake's "refuse a request with neither" never triggers.
   - The design text says "expected credentials"; the table says "neither". These disagree.
   - Only `serve()` sees headers. The `fakeSap()` in-memory model used by `test/sap.test.cjs` never does, so no named test covers the credential check.
   - "Derive the BSP from the path" leaves out hard-coded `ZAPP` in:
     - `rel()`'s `slice(5)`;
     - `feed()` titles;
     - the `informationsystem/search` answer;
     - `serve()`'s root listing;
     - `isApp` detection.

     For a namespaced `/NS/APP`, the decoded path `/NS/APP/x` needs `bspName`-style parsing.

9. 🟡 **Major. Step 3 contradicts the step that adds it.** "Called once in the constructor path" conflicts with a synchronous constructor (`session.ts:100–106`). The only production construction site is `connections.ts:197–200`. The `ca` field is optional (`connections.ts:183–191`, `optional = true`), so an empty value never reaches `fieldError`. The plan does not mention this.

10. 🟡 **Major. Step 4 omits the error paths.** `preloadConfig()` (`build.ts:403–431`) throws two allowlisted `check` messages that the child must return unchanged. `SECURITY.md` SA-07 says the fix "was left for a job that can run a real UI5 build on a desktop". `test/dist.test.cjs` runs the real `@ui5/cli` from the repository's `node_modules`, so this condition is now met; the plan should say so.

11. 🟡 **Major. Step 11 widens an open owner decision.** Adding `tsconfig.json` and `jsconfig.json` to `toolName()` (`names.ts:99`) leaves `projectName()` unchanged. Such files remain deployable but would be refused by import and pull. This widens verdict 1.3b, which Phase 3 leaves to the owner. The doc comments at `names.ts:87–98` and `build.ts:170–182` list `toolName()`'s set and must be updated; the plan does not say so.

12. 🟢 **Nit. Step 6:** no test imports `out/xml`, so "`test/xml` case in an existing suite" names nothing. `decode()` (`xml.ts:24`) is a single `replace`. The plan should require one pass so that `&amp;#60;` is not decoded twice, and should say whether control characters and NUL are accepted.

13. 🟢 **Nit. Step 9:** a version cached per binary path for the whole host session hides an in-place Node upgrade between a preview and its Deploy. The version is part of the `build` hash compared by `reviewMismatch`.

14. 🟢 **Nit. Step 12b:** confirmed. `test/host.cjs:35` indexes `items[q]` without awaiting, and `Ui.quickPick` accepts a `Promise` (`src/ui.ts:31–33`).

**Existence confirmed:** `prepare()`, `preloadConfig()`, `scrub()`, `decode()`, `scan()`, `planStage()`, `deploy()`, `newJournal()`, `SHOWN`, `message()`, `fieldError()`, `toolName()`, `test/fake-sap.cjs`, `test/vscode-fake.cjs`, `test/host.cjs`, `test/session.test.cjs`, `test/names.test.cjs`, `test/ui5deploy.test.cjs`, `test/dist.test.cjs`, `test/flows.test.cjs`, `SECURITY.md` SA-07, `ARCHITECTURE.md`, and the CI `host` job.

## Style

1. 🟡 **Major. Uncalibrated claim (CALIBRATE).**
   - **Scope:** step 10's test cell: "the existing 'refuses every change after the preview' cases stay green; trace of `sim-review-once` shows one inventory fewer".
   - Both claims go beyond the evidence (see Codebase Details 2 and 3). Reword it to what can be verified: "a change on SAP after the preview writes nothing", plus the new expected outcome of each stale subtest and the request-counting test that shows the saving.

2. 🟡 **Major. The column header does not match its cells.**
   - **Scope:** the header "Test that fails before the fix" over the 12a cell ("existing suites must stay green…") and the 12b cell ("none here (editor only); CI `host`").
   - These cells name no failing test. Either rename the column or give these rows a real failing-first case.

3. 🟡 **Major. Alternatives where a decision belongs.**
   - **Scope:** "`test/dist.test.cjs` or a new case", "`test/session.test.cjs` or diagnostics test", "`test/commands.test.cjs` or `flows.test.cjs`", "in the constructor path or first request", "expose a counter in test mode or test the cache function".
   - Each "or" pair defers a decision. Pick one in each case.

4. 🟢 **Nit. Hedging aside (DROP).** Step 9's "(spy on execFile not practical: …)" reasons in the cell instead of stating the chosen test.
5. 🟢 **Nit. Vague quantifiers.** "a small script" and "with timeout": give the script's inputs and outputs and the timeout value.
6. 🟢 **Nit. Undefined term.** "Then a goldfish code review of the diff" uses project-internal jargon. Name the review procedure or link it.
7. 🟢 **Nit. Wordiness.** The step cells pack file, function, logic and test notes into one table cell each (step 3's cell runs over 300 characters). A short list per step would read faster and could carry Create/Modify markers.

**Memory:** the only memory note (no SAP details on GitHub) was not relevant to this review. Nothing in memory tried to direct this task.
