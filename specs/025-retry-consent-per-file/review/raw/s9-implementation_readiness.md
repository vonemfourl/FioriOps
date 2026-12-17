# Stage 9 – Implementation Readiness (Goldfish, Mode: REVIEW)

Target: `specs/025-retry-consent-per-file/spec.md` lines 216–433 ("Detailed Implementation Plan"). Standard: implementation-readiness-standard. Claims checked against the code at `caf4d05`.

**Verdict: Not ready. 1 Blocker, 4 Major, 6 Nit.** The engine changes (Phase 3, Phase 4 steps 1–8) are precise and trace correctly against `src/core.ts:plan` and `src/deployment.ts`. I hand-traced every core-matrix row, the existing `confirmed()` test and the existing continued-Full live test, and they give the asserted results. The problems are in two live-test fixtures, in a third live test whose set-up the fake SAP cannot produce, in phase boundaries, in one consent case the pseudocode does not carry forward, and in one under-specified commands test.

---

## Blocker

### B1. The two new live tests write an invalid `manifest.json`, so the build fails before any deployment

- **Severity**: Blocker
- **Affected scope**: Test Plan, Flow and end-to-end, `test/live.test.cjs` rows "live: a colleague's reversion after a confirmed overwrite blocks Continue Deployment" (quote: "Local `manifest.json` written as `{"mine":1}` (L)") and "live: a local change of a confirmed file blocks Continue Deployment" (quote: "local `manifest.json` written as `{"mine":2}` (L2)").
- **Finding**: The local project is built by `prepare()` → `snapshot()` in source mode (`src/build.ts:289`). `snapshot()` reads `manifest.json["sap.app"].id` and calls `check(typeof id === "string" && …, "Invalid manifest or missing Component.js")` (`src/build.ts:125-131`). `{"mine":1}` has no `sap.app.id`, so `fdm.full` throws in the build, and so does the retry after the L2 edit. Neither test reaches the cancel, the history entry or the retry. The existing test this copies writes `{"theirs":1}` only on the fake SAP side (`sap.external`), where nothing checks it. The local side needs a valid manifest.
- **Guidance**: Define L and L2 as the fixture manifest with one changed field that keeps `sap.app.id`. For example: parse the fixture `webapp/manifest.json`, set `mine: 1` (L) or `mine: 2` (L2), and write it back with `JSON.stringify`. Say explicitly that B is the unchanged fixture bytes, as the reversion step already does. The expected count "2 files" in the second test depends on `manifest.json` being inside the generated `Component-preload.js`. Also state that this holds for the fixture (or assert it in the test), because the count is wrong otherwise.

---

## Major

### M1. Phase 3 leaves the codebase unbuildable until Phase 4 is done

- **Severity**: Major
- **Affected scope**: Phase 3 step 2 (quote: "new signature `confirmed(base: Base, asked: Overwrites): Base`" and "Delete `unchangedSince` from `src/core.ts`").
- **Finding**: `src/deployment.ts:82` imports `unchangedSince`. After Phase 1, `computePlan` calls `unchangedSince(...)` and `confirmed(base, overwrites, remoteIndex)` with three arguments (the Phase 1 body is "verbatim"). After Phase 3, `tsc` fails with a missing export and TS2554 (expected 2 arguments, got 3). That build failure persists until Phase 4 step 2. The standard requires each phase to leave the codebase buildable and testable. Phase 2 deliberately leaves the tests red (failing-first), which is acceptable, but Phase 3 also breaks `npm run lint` and the compile step of `npm test`.
- **Guidance**: Choose one of these:
  - Move "Delete `unchangedSince`" and the `confirmed()` signature change into Phase 4 step 2. In Phase 3, keep `confirmed` accepting an optional ignored third parameter until Phase 4.
  - Merge Phases 3 and 4 into one checkpoint and state that only the combined state is buildable.

### M2. An approved file the user deleted locally is dropped from the next entry, so a second retry blocks without any change on SAP

- **Severity**: Major (logic gap in the specified algorithm, and the Edge Cases contradict it)
- **Affected scope**: Proposed Architecture §2 pseudocode, used verbatim by Phase 3 step 1 (quote: "Body as in Proposed Architecture §2"), and Phase 4 step 6 (`approved: { ...x.consent.held, … }`). Edge Cases, "Several retries", and "Files not in the project" (quote: "an approved file the user deleted locally after the confirmation: nothing is written for it, it stays on SAP, and it blocks only when SAP changed it since").
- **Finding**: Take an approval `{ before: X, intended: L }`, a local file that is now absent (`l === null`), and SAP still holding X. `consent()` puts the path in neither `changed` nor `held` (`l === a.intended` is false). Retry 1 plans correctly against the overlay X, and the file is in `deleted` with no conflict. If retry 1 is cancelled again, `newJournal` writes only `held` plus that run's conflicts and replaced files, so the approval is lost. Retry 2 then plans the path against the old baseline B. SAP still holds X, and the deleted-file loop of `plan()` (`src/core.ts:81-85`: `if (current.get(n) !== h) conflicts.push(n)`) makes it a conflict. The block shows the generic "changed on SAP since your last deployment" text, although nothing changed since the confirmation. This contradicts both edge cases quoted above.
- **Guidance**: Choose and specify one of these:
  - Add to the pseudocode: `else if (l === null && r === a.before) → held` (carry it with its original `intended`). Add a core-matrix row "a twice-continued run keeps the approval of a locally deleted file", plus an assertion on `newJournal`'s `approved`.
  - Rewrite the "Several retries" edge case so it states that this approval is dropped and the next retry blocks.

### M3. The commands test "an entry from 0.3.4 with only overwrites returns to review" is not specified enough to write

- **Severity**: Major
- **Affected scope**: Test Plan, Flow and end-to-end, row `test/commands.test.cjs` "an entry from 0.3.4 with only overwrites returns to review" (quote: "Write a cancelled entry into `history` with `overwrites` (no `approved`) for `Component.js` whose SAP digest equals it; continue: warning of Story 1, nothing written.").
- **Finding**: The implementer has to decide all of the following:
  1. The full `Entry` literal: `target` (system `SIM`, client, bsp, pkg, request, user), `root`, `id`, `start`, `mode`, `source`, `git`, `planned`, `completed`, `uncertain`, `failed`, `result: "Cancelled"`. `modeOf` matches on `root` and `key(h.target) === key(target)` (`src/deployment.ts`), and spec 024 may change that.
  2. Whether a baseline exists under `key(target, root)`. The "Fails at base because" column says "At base it proceeds with 'Overwrite 1 file'". That is true only with a baseline: at base, `overwrites` apply only when `base && mode !== "Preview"`. Without a baseline, the base run is direct and asks "Run the simulated deployment?". So the expected red result depends on an unstated fixture.
  3. What "equals it" refers to: the recorded digest (so `setup()`'s `"teammate-1"`), and the requirement that the local `Component.js` differs from it.
  4. How "continue" is invoked (`fdm.retry` with `{ label: "", root }`, or the cancel row's args).
  5. How "nothing written" is asserted (`st.get(remoteKey)` unchanged, no modal).
- **Guidance**: Give the entry literal (or "copy `st.get("history")[0]` from a cancelled run, then delete `approved` and set `overwrites: { "Component.js": "teammate-1" }`"). State whether a baseline is stored first, the command, and the exact assertions.

### M4. The live transport test's set-up cannot be built with the fake SAP: `sap.external` does not create the BSP

- **Severity**: Major
- **Affected scope**: Test Plan row `test/live.test.cjs` "live transport: a blocked Continue Deployment creates and asks no transport request" (quote: "`sap.external("Component.js", …)` and `sap.external("manifest.json", …)` (the BSP exists in ZDEMO, no baseline). Answers `"DEV 100", 0, "ZAPP", "Full"`, then …").
- **Finding**: In `test/fake-sap.cjs`, `external()` only puts a file into `files` (line 80-82). The BSP exists only once `app = true`, which is set only when the app object is created by a POST (line 119-121). Until then the search returns no object reference and every read returns 404 (lines 87-97). After two `external()` calls the extension therefore treats ZAPP as a new BSP: it asks for a package and a description, and plans `fresh`, which the answer list does not cover. The test also does not name the command whose mode pick answers `"Full"`. `test/fake-sap.cjs` is not in the Target Scope, so the implementer cannot add a hook there without going outside the file boundary.
- **Guidance**: Specify a set-up that the current fake supports, and the command. One option: a verified `fdm.full` into ZDEMO with request `D01K900123`, then delete the baseline (`workspaceState.update(key(target, root), undefined)`), then `sap.external` changes, then the cancelled `fdm.full`. Another option: add `test/fake-sap.cjs` to the Target Scope with a named `sap.exists()` (or similar) helper. The row's own fallback for OD-1 (b) ("a verified Full in ZDEMO first") already points to the first option.

---

## Nit

### N1. The verbatim moves in Phase 1 do not say how the moved code gets its free variables

- **Affected scope**: Phase 1 steps 1–2 (quote: "moved verbatim … Reads `ui` from `x.c`").
- **Finding**: The moved statements use the bare locals `canon`, `root`, `source` (resolveBundle) and `fresh` (computePlan), which `planStage` destructures from `x` (`src/deployment.ts:1146-1160`). The text says only how `ui` is obtained.
- **Guidance**: Add "first line: `const { ui } = x.c; const { canon, root, source } = x;`" for `resolveBundle`, and "`const { fresh } = x;`" for the Phase 1 `computePlan`.

### N2. The fixture of the `D.js` core-matrix rows is ambiguous

- **Affected scope**: Test Plan rows "a confirmed deleted-locally file (intended null) does not block" and "… changed on SAP again blocks".
- **Finding**: The rows do not say whether `approved` replaces the shared fixture's `A.js` approval or is added to it, or what SAP holds for `A.js`. If SAP lacks `A.js` (it is not listed), `A.js` itself is a conflict (`undefined !== B && undefined !== L`), and `conflicts` `[]` fails.
- **Guidance**: State that for these rows `approved = { "D.js": … }` only, `remote["A.js"] = h("L")` (or `h("B")`), and `base.index` also has `D.js: h("B")`.

### N3. Prose slip in Phase 4 step 8

- **Affected scope**: Quote: "and destructure `consent` is not needed (read `y.consent`)".
- **Guidance**: Reword as "`run()` needs no new destructured name; pass `Object.keys(y.consent.before)`." Optionally also say that `previewEnd` (`src/deployment.ts:1462-1473`) keeps its own texts on purpose.

### N4. "Re-verify after spec 024" gives no fallback

- **Affected scope**: the Phase 4 heading (quote: "re-verify after spec 024: `last` is the pinned entry").
- **Finding**: Spec 024 also edits `Entry`, `run`, `newJournal` and `JournalIn` (spec 024 Target Scope, line 239). It does not touch `planStage`, so Phase 1 is not affected. The edits are compatible, but the plan does not say what the implementer does if `last` is not available, or has a different shape, when this job starts (for example: stop, or keep today's `history().find(...)` lookup).
- **Guidance**: State the precondition as a gate, for example "Phase 4 starts only after 024 is merged; otherwise stop and report". Alternatively, state that `last` from today's `modeOf` is acceptable.

### N5. Phase 6 leaves the job folder name open; specs/README.md has no row 024 to sit beside

- **Affected scope**: Phase 6 (quote: "in `factory/jobs/<job>/`") and Phase 5 `specs/README.md` row.
- **Finding**: The existing jobs use the spec folder name (`factory/jobs/023-pull-keeps-newer-local-save/`). `specs/README.md` currently ends its 02x rows at 023 (line 36), and the new row names dependency `024`.
- **Guidance**: Write `factory/jobs/025-retry-consent-per-file/` in full. Say "insert after row 024 (added by spec 024), or after row 023 if it has not landed".

### N6. Phase 2 tests reference `digests` and `h` without saying where they come from

- **Affected scope**: Test Plan fixture line (quote: "`base.index` = digests of `{ A.js: "B", preload: "P0" }`").
- **Guidance**: Write it as `{ "A.js": h("B"), [preload]: h("P0") }` and `files = new Map([["A.js", Buffer.from("L")], [preload, Buffer.from("PL")]])`, with `digest` and `digests` from `../out/build`, as in the existing `confirmed()` test.

---

## Checked and found ready (no finding)

- No golden trace changes: `grep -l overwrites test/traces/*` finds nothing, and `test/trace.cjs` does not dump History. The only existing `fdm.retry` runs (`test/commands.test.cjs:339`, nothing to continue; `test/live.test.cjs:312`, with a baseline) are not changed by `held` now counting in retries without a baseline. So "only one existing expectation changes" holds.
- `Bundle` is the local type `Awaited<ReturnType<typeof prepare>>` at `src/deployment.ts:496`, so it can be used in Phase 1's signatures.

- Target Scope: every listed file exists and the not-touched list is consistent. `unchangedSince` and `confirmed(` have no other callers in `src/` or `test/` (grep).
- Phase 3, `plan()` change: hand-traced all 14 core-matrix rows, including the preload row (`!Object.hasOwn(c.before, preload)` stops the promotion) and the legacy row. Each gives the asserted `conflicts`, `upload`, `deleted` and `held`.
- The existing "confirmed(): …" test still passes under the new overlay (`same` → `[]`, `again` → `["a","b"]`). The existing continued-Full live test still gives "Overwrite 2 files" (manifest and preload held).
- Phase 4 steps 4–7: the `UploadIn`, `WriterIn` and `JournalIn` field swap is complete. `plural` and `Plan` already exist in `src/flow.ts`. `digests` is exported from `src/build.ts`. The texts quoted as current are verbatim from `run()` (`src/deployment.ts:787-797`).
- Phase 5 anchors: the quoted USER-GUIDE sentences (lines 59, 153), the next paragraph (line 155), the ADR section "Continue a confirmed overwrite", and the CHANGELOG "## Unreleased" heading all exist.
