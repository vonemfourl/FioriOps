# Stage 9 – Codebase Details Goldfish (Implementation Readiness)

Target: `specs/025-retry-consent-per-file/spec.md` lines 216-433 ("Detailed Implementation Plan" through "Guards"). Checked against the working tree at `caf4d05`.

**Verdict: NOT READY. 2 Blockers, 5 Major, 6 Nit.** The engine design (Phases 3-4) matches the code and the core matrix fixtures work out by hand. Two end-to-end tests rest on false premises about the test infrastructure and the build. Phase 3 leaves the tree unbuildable.

## Verified against the code (no finding)

- `src/core.ts`: `plan(files, build, remote, base?, full = false)` at :49, the conflict rule `actual !== before && actual !== digest` at :70, the preload exception (`!full && conflicts.length === 1 && conflicts[0] === preload && …`) at :94-103, `Overwrites` at :137, `unchangedSince` at :139, and `confirmed(base, asked, remote)` at :150. The only callers outside core are `src/deployment.ts:82,1245,1253`.
- `src/deployment.ts`: `Entry.overwrites` at :98-99, `PlanIn`/`UploadIn`/`WriterIn`/`JournalIn` at :511/:596/:626/:650 (the last three pick `"overwrites"`), `run` blocked notify at :787-797 (the two strings Phase 4 §7 copies are verbatim), `planStage` at :1140 (the kept/reused/bundle block at :1189-1220, direct/overwrites/plan at :1233-1256), `chooseWriter` count at :1624-1628, and `newJournal` `overwrites` at :1677-1685. `upload()` calls `chooseWriter` first, so returning on `blocked` in `run` ends before any request or write (FR-006).
- `node factory/lengths.cjs 0`: `planStage` 150, `run` 98, `chooseWriter` 96, `plan` 87, `newJournal` 36 (the spec says 37 elsewhere, which is harmless).
- `src/flow.ts` exports `plural` (:48) and `type Plan = ReturnType<typeof plan>` (:11), so `blockedText` can be written there. `src/build.ts` exports `digest`, `digests` and `preload`.
- `modeOf` sets `last` only for `op === "retry"` (:1303-1316), and `fixedMode` gives a retry "Incremental" (`src/flow.ts:87-93`), so `NO_CONSENT` leaves Full, Incremental and Preview unchanged (FR-008).
- Core matrix rows 1-10 and 12-14 give the stated results under the proposed `consent`/`confirmed`/`plan`, worked by hand against `plan()`. Row 14's base claim (preload ends up in `replaced`) holds through the `old.get(n) !== h` branch.
- `test/core.test.cjs:671` "confirmed(): …" still passes under the new overlay (`same` → `[]`, `again` → `["a","b"]`). `test/live.test.cjs:298` is the only existing test whose expectation changes (`:316`). Golden traces hold no history data (`grep overwrites|approved test/traces` is empty).
- Doc anchors exist: `USER-GUIDE.md:59` and `:153` (exact sentence), the next paragraph at `:155`, `CHANGELOG.md:3` "## Unreleased", `src/local.ts:43`, the `specs/README.md:16` column layout, and the ADR's "Continue a confirmed overwrite" at `docs/adr/2026-12-16-…:8`.

## Findings

### B1. The live tests write a project `manifest.json` that the build rejects
- **Severity**: Blocker
- **Citation**: Test Plan, live row 1: "Local `manifest.json` written as `{"mine":1}` (L)". Live row 2: "local `manifest.json` written as `{"mine":2}` (L2)". Code: `src/build.ts:125-131` (`check(typeof id === "string" && … , "Invalid manifest or missing Component.js")`, where `id` is `["sap.app"].id`). In dist mode the same check is `src/build.ts:168-170` (`ensure(id, "Invalid manifest")`).
- **Problem**: `prepare()` throws before planning on a manifest without `sap.app.id`. The Full never reaches the cancel, so no `approved` entry is written and neither test can reach its assertions. Only SAP-side content (`sap.external`) can be arbitrary, as the existing test at `test/live.test.cjs:302` does.
- **Recommendation**: Give exact local contents that keep the id, for example `{"sap.app":{"type":"application","id":"demo.freestyle"},"mine":1}` (and `"mine":2`). Row 2's "2 files" also depends on the UI5 build putting `manifest.json` into `Component-preload.js`. State that, or assert on `manifest.json` alone.

### B2. The live transport test assumes a BSP that the fake SAP does not have
- **Severity**: Blocker
- **Citation**: Test Plan, "live transport: a blocked Continue Deployment creates and asks no transport request": "`sap.external("Component.js", …)` and `sap.external("manifest.json", …)` (the BSP exists in ZDEMO, no baseline)". Code: `test/fake-sap.cjs:15` (`let app = false`), `:80-82` (`external` only sets `files`), `:90` (the search lists the BSP only `if app`), `:96` (`if (!app) return reply(404)`), `:119-121` (`app = true` only on the app-create POST).
- **Problem**: After `sap.external` alone, the BSP does not exist. The run is a fresh create, which also asks for the package and description, so the answer list `"DEV 100", 0, "ZAPP", "Full", …` does not match. The remote index is empty, so the Full has no conflicts, records no approvals, and the retry is never blocked by consent. Making the BSP exist needs either a change to `test/fake-sap.cjs`, which is not in the Target Scope, or a different set-up. The test also does not name the command it runs.
- **Recommendation**: Choose one now. Either (a) run a verified Full into ZDEMO first (as in `test/live.test.cjs:69-110`), delete the baseline state key, then do the cancelled Full and the SAP change, or (b) add an `exists` switch to `fakeSap` and list `test/fake-sap.cjs` under Modified. Give the full answer list and the command (`fdm.deploy` with `{ label: "", root }`).

### M1. Phase 3 leaves the tree unbuildable
- **Severity**: Major
- **Citation**: Phase 3 §2: "new signature `confirmed(base: Base, asked: Overwrites): Base` … Delete `unchangedSince` from `src/core.ts`". Phase 1 §2 has `computePlan` carry over the current body verbatim (`unchangedSince(…)`, `confirmed(base, overwrites, remoteIndex)`). That body only changes in Phase 4 §2.
- **Problem**: At the end of Phase 3, `src/deployment.ts:82` imports a missing export (TS2305) and calls `confirmed` with 3 arguments (TS2554). `npm run lint` and `npm test` (which runs tsc) fail. This breaks the standard's rule that every phase leaves the tree buildable.
- **Recommendation**: Move the deletion of `unchangedSince` and the signature change of `confirmed` into Phase 4 §2. Otherwise, have Phase 3 replace `computePlan`'s body at the same time.

### M2. Phase 1's "verbatim" move does not compile as written
- **Severity**: Major
- **Citation**: Phase 1 §1: "Body: the current statements of `planStage` from `const kept = review && x.c.built?.get(canon);` … moved verbatim … Reads `ui` from `x.c`." Code: `src/deployment.ts:1146-1160` (planStage destructures `root`, `canon` and `source`), `:1189` and `:1215` (the moved code uses `canon`, `root` and `source`), and `tsconfig.json` (`"noUnusedLocals": true`).
- **Problem**: `canon`, `root` and `source` are not in scope inside `resolveBundle`. After the move, `root` is no longer read in `planStage` (its only other use is the moved `prepare(root, …)`), so tsc fails with TS6133.
- **Recommendation**: Add to Phase 1 §1: "start with `const { canon, root, source } = x; const { ui } = x.c;`". Add to §3: "remove `root` from `planStage`'s destructuring".

### M3. The legacy commands test is underspecified, and its base-failure reason is wrong
- **Severity**: Major
- **Citation**: Flow table, "an entry from 0.3.4 with only overwrites returns to review": "Write a cancelled entry into `history` with `overwrites` … for `Component.js` whose SAP digest equals it; continue … Fails at base because: At base it proceeds with 'Overwrite 1 file'." Code: `test/commands.test.cjs:35-52` (`setup()` has no baseline), and `src/deployment.ts:1243-1246` (`overwrites` is `{}` unless `base`).
- **Problem**: Without a baseline, the base commit runs a direct comparison and ignores `overwrites`. `over` is 0, so it asks "Run the simulated deployment?", not "Overwrite 1 file". The spec also leaves open (1) which `Entry` fields to write: `modeOf` matches on `h.root === root` and `key(h.target)`, so `target: { system: "SIM", client: "000", bsp: BSP, … }` and `result: "Cancelled"` are needed, and (2) whether the retry needs the target answers `"Simulation", 0, "$TMP", BSP`. Without an earlier run there is no remembered selection, compare `test/commands.test.cjs:335-339`.
- **Recommendation**: Give the literal entry object, the answers to queue, and whether a baseline is written first. Correct the base reason to match.

### M4. The matrix row for an `intended: null` file contradicts the shared fixture
- **Severity**: Major
- **Citation**: Test Plan: "all using the same fixture … `approved = { "A.js": { before: h("X"), intended: h("L") } }`". The row "a confirmed deleted-locally file (intended null) does not block" gives "approved `D.js: {…}` … remote `D.js` X / no `D.js`" and expects "`conflicts` `[]`".
- **Problem**: If `approved` keeps `A.js` and the remote has no `A.js` (nothing is stated), then `A.js` is planned against overlay X with actual `undefined`, which is a conflict. The asserted `[]` then fails. The implementer has to guess whether `approved` is replaced or extended, and what the remote holds for `A.js`. The next row ("same, remote `D.js` Y") inherits the same gap.
- **Recommendation**: State "approved = { D.js } only", or "remote `A.js` = X" (then `A.js` is held and uploaded).

### M5. `AGENTS.md` is left out of the file boundary
- **Severity**: Major
- **Citation**: Target Scope: "`CLAUDE.md` (Decisions list: the new ADR)". `AGENTS.md` is in neither Modified nor "Not touched". Code: `AGENTS.md:48-60` repeats the Decisions list of `CLAUDE.md` line for line, including both ADRs this spec amends.
- **Problem**: An allowlist-enforced implementation either leaves the two agent instruction files out of step or edits a file outside the allowlist.
- **Recommendation**: Add `AGENTS.md` (Decisions list, the same line as Phase 5) to Modified, or list it under "Not touched" with a reason.

### N1. Two statements disagree on how row 14 fails at the base commit
- **Severity**: Nit
- **Citation**: The text says "At the base commit every row fails with `TypeError: consent is not a function`". Row 14's column says "At base (`unchangedSince` + old `plan`) the preload is in `replaced`".
- **Recommendation**: Say that row 14 fails with the `TypeError`, and that the `replaced` behaviour is the reason the fix is needed.

### N2. The instruction on the `Overwrites` import is hedged
- **Severity**: Nit
- **Citation**: Phase 4 §2: "drop `unchangedSince` and `Overwrites` from the import list if unused".
- **Problem**: `Overwrites` stays in use (`Entry.overwrites`, Phase 4 §1).
- **Recommendation**: Say "drop `unchangedSince`; keep `Overwrites`".

### N3. Phase 4 §8 has a garbled sentence
- **Severity**: Nit
- **Citation**: "and destructure `consent` is not needed (read `y.consent`)".
- **Recommendation**: "Read `y.consent` (no new destructuring)."

### N4. Two flow tests do not name the command they run
- **Severity**: Nit
- **Citation**: The rows "a blocked Continue Deployment in Simulation creates no simulated request" (answers `"Simulation", 0, "ZFIORI", "ZTR", "Full"`) and the live transport row.
- **Problem**: The answer "Full" is only asked by `fdm.deploy` with a root argument (`src/flow.ts:81-86`), not by `fdm.full`.
- **Recommendation**: Name `ed.run("fdm.deploy", { label: "", root })`. Name the retry as `ed.run("fdm.retry", { label: "", root })`, the "Continue Deployment" row's command and args (`test/commands.test.cjs:362,569`), instead of "the cancel row's args".

### N5. The new TROUBLESHOOTING row has no section
- **Severity**: Nit
- **Citation**: Phase 5: "`TROUBLESHOOTING.md`: row …".
- **Recommendation**: Name the section, `## Deployment` (`TROUBLESHOOTING.md:39`).

### N6. Placeholders in the gate step
- **Severity**: Nit
- **Citation**: Phase 6: "`factory/jobs/<job>/`" and "`<probes>`".
- **Recommendation**: Name the job folder (the convention is `factory/jobs/025-retry-consent-per-file/`) and state where the probes live.

## Notes for the Elephant

- The old ADRs this spec amends are not edited. The precedent is `docs/adr/2026-12-15-retry-without-a-baseline-…:8`, which carries an "amended … by" note. Consider adding the same notes to both amended ADRs and listing them in the Target Scope.
- Nothing in user memory bore on this review.
