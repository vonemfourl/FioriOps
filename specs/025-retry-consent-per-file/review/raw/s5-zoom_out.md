# Stage 5 · Zoom Out (Skeptical Architect) · spec 025, lines 1-433

**Verdict: Pass with changes.** The objective is clear and the spec fixes the root cause. It deletes the `unchangedSince` filter and overlays every approved `before`, so `plan()`'s existing rule decides the result. It does not special-case X→B. The design stays in the right layers: a pure `consent()` in `src/core.ts`, the flow in `src/deployment.ts` and the text in `src/flow.ts`. It reuses `digests()` and `Overwrites`. One simplification would remove the second conflict rule that the spec adds to the core planner. The other findings are Nits. Counts: Blocker 0, Major 1, Nit 7.

Context check: passes. The problem, the goals and the owner's mandated fix are all stated (review 035-C; exec plan job 035-C prescribes `before`/`intended` and the three rules). The `intended` digest is necessary: `bundle.verify()` guards only within one run, not across a cancel and a retry.

Reuse searches (mandated):
- `consent()`: its only predecessor is `unchangedSince` (`src/core.ts:139`), which this spec replaces. No other equivalent was found.
- `blockedText()`: the inline text in `run()` (`src/deployment.ts:787-795`) is the source. The sibling text in `previewEnd()` (`src/deployment.ts:1462-1470`) is a near-duplicate (see N3). The strings at `src/flow.ts:350/439/622` are row descriptions, not warnings.
- `resolveBundle()` and `computePlan()`: new extractions with no existing equivalent. Both are required by the owner's 150-line rule (exec plan §1.1).

---

## M1 · A second conflict rule in `plan()` can be replaced by the overlay the spec already uses

- **Severity**: Major
- **Scope**: Proposed Architecture §3, "for `changed` paths the conflict rule is `actual !== digest`"; Phase 3 step 3, `const conflict = c.changed.includes(name) ? actual !== digest : actual !== before && actual !== digest;`; Key Entities `Consent` (`changed`)
- **Simplicity rationale**: The spec argues twice for the existing single rule. Alternative 1 says "the overlay of the approved value covers all of them with the rule `plan()` already has". Alternative 2 says "patching its result duplicates its rules". It then adds a fork of that rule to `plan()` for `changed` paths.
  - The overlay alone can express the same thing. For a `changed` (or legacy) path, put the project's current digest into the overlay instead of `a.before`. The existing rule becomes `actual !== l && actual !== l`, which is `actual !== l`, exactly the intended condition.
  - `Consent` then shrinks to `{ before, held }`. `plan()`'s new parameter carries only the approved-preload guard of FR-005 (a set of approved paths or a single boolean). The core planner stays unaware of per-file consent states. That matters because spec 029 adds a seventh parameter on the same lines and 050-A reuses these digests.
- **Recommendation**:
  - In `consent()`, set `before[n] = l` for `changed` paths and legacy paths with a local file, and drop `Consent.changed`.
  - Keep the conflict rule of `plan()` unchanged.
  - Narrow the sixth parameter to the preload guard.
  - `blockedText()` can keep counting `Object.keys(cs.before)`.
- **Side effect to check**: such a path is no longer in `modified` when SAP already holds the new content (Story 2 scenario 2). The preload is still uploaded through the build-fingerprint and preload-digest terms (`src/core.ts:106-113`). Re-run matrix rows 7, 8 and 13 to confirm.
- **If the fork is kept**: add it to Alternatives Considered with the reason, so that 029 and 050-A do not stack further special cases on it.

## N1 · `plan()` is accumulating positional parameters

- **Severity**: Nit
- **Scope**: Proposed Architecture §3, "`plan()` gets the consent as a sixth argument"; Phase 3 step 3
- **Simplicity rationale**:
  - `plan(files, build, remote, base, full, c)` gets a sixth positional parameter here.
  - Spec 029 then appends a seventh, `inBundle` (`specs/029-preload-replacement-guard/spec.md` lines 100, 320). Its own test is already written to pass `undefined` for 025's slot (029 line 381).
  - Positional growth across consecutive specs couples them to argument order. Two optional trailing parameters with `undefined` placeholders is a known smell.
- **Recommendation**: Since the signature changes anyway, consider one options argument (`{ full, consent, inBundle }`), or at least record in 025 that 029 relies on this order. This is not required for correctness.

## N2 · `NO_CONSENT` is ceremony

- **Severity**: Nit
- **Scope**: Phase 3 step 1, `export const NO_CONSENT: Consent = Object.freeze({ … }) as Consent;`
- **Simplicity rationale**: A frozen exported constant with a type cast exists only to serve as a default argument and as one ternary branch in `computePlan`.
- **Recommendation**: An optional parameter (`c?: …`) with `c?.…` in the two places `plan()` reads it removes the constant and the cast. With M1 this is even shorter: `computePlan` can call `consent()` with empty records when there is no `last`.

## N3 · `blockedText()` extracts half of a pair; the name `consent` is overloaded

- **Severity**: Nit
- **Scope**:
  - Phase 4 step 7 (new `blockedText()` in `src/flow.ts`).
  - Phase 4 steps 3-4: destructuring `{ direct, consent, p }` in `planStage`, where `consent` is also the imported function, and the property `consent` on `UploadIn`, `WriterIn` and `JournalIn`.
- **Simplicity rationale**:
  - `run()`'s blocked text moves to `flow.ts`. Its sibling in `previewEnd()` (`src/deployment.ts:1462-1470`, same `p.conflicts.length && !p.needsFull` branch) stays inline, so the two texts now live in two places.
  - A local `consent` variable shadowing the imported `consent()` function is legal but confusing in a 110-line function.
- **Recommendation**:
  - Either move both blocked texts into `flow.ts` or note why the preview's stays. A preview applies no approval, so it never needs the new branch.
  - Name the value `cs` or `approvals` in the destructuring and on the `*In` types.

## N4 · The existing `confirmed()` test keeps a dead argument and an outdated title

- **Severity**: Nit
- **Scope**: Phase 3 step 2, "`test/core.test.cjs` "confirmed(): …" passes a third argument, which JavaScript ignores; that test file is not edited for this"; SC-003
- **Simplicity rationale**:
  - The hand check is right. The test passes under the new overlay: `same` → `[]` and `again` → `["a", "b"]` (`test/core.test.cjs:671-687`).
  - But the call `confirmed(base, asked, remote)` now carries an argument that is silently ignored. The title "only what is still on SAP as it was confirmed …" describes the filter this spec deletes. Leaving both is cheaper today and misleading for the next reader.
- **Recommendation**: Drop the third argument in that one call. Optionally retitle the test, for example "confirmed(): every confirmed file is planned against SAP's version then". This does not weaken the test (CLAUDE.md "Do not weaken or skip existing tests").

## N5 · The held branch of OD-1(a) has no scenario

- **Severity**: Nit
- **Scope**: Open Decisions OD-1 (a); FR-007; Test Plan row "a Continue Deployment without a baseline is blocked when SAP changed a confirmed file again"
- **Simplicity rationale**:
  - Today a direct-mode retry gets no approvals (`src/deployment.ts:1243-1246`, guarded by `base &&`), so its question reads "Deploy N files to …?" or "Run the simulated deployment?".
  - Under OD-1 (a) (`last && mode !== "Preview"`), a direct retry whose approvals still hold asks "Overwrite N files that changed on SAP?".
  - That is a user-visible change of the default option, and only its blocked branch is tested. The owner's text (review 035-C; exec plan job 035-C) does not mention no-baseline retries, so OD-1 (a) is the spec's own extension. It is disclosed, but the scenario the owner would reverse is not shown.
- **Recommendation**: Add one acceptance scenario and one Simulation test for the held direct-mode retry: the question names the overwrite count, and the upload proceeds. The owner can then judge OD-1 on both branches.

## N6 · The "Continue Deployment" row text becomes inaccurate in this release

- **Severity**: Nit
- **Scope**: Phase 5, "The row text in `src/local.ts` ("continues with your current files") is left as it is: spec 026 replaces that row."
- **Simplicity rationale**: After this spec, a local edit of an approved file, or of any source when the preload was approved, blocks the retry (Risks row 1, OD-2 (a)). The row still says `· continues with your current files` (`src/local.ts:43`). The deferral to 026 is reasonable and declared. The gap only matters if 025 ships without 026.
- **Recommendation**: State in the spec that 025 and 026 ship in the same release (v0.3.5 per `specs/README.md`). Otherwise add the half-sentence the USER-GUIDE change already uses.

## N7 · Altitude and repetition in the document

- **Severity**: Nit
- **Scope**:
  - Phase 3 and Phase 4 (verbatim bodies of `computePlan`, `newJournal`'s `approved` property and `blockedText`).
  - The probe material repeated in SC-002, OD-3 and seven Source Traceability rows (035-C.1 to 035-C.7).
- **Simplicity rationale**:
  - Sibling specs are 47-90 KB with the same structure, so verbatim code and the long traceability table follow house convention. This is not a defect of this spec.
  - The probe discussion, however, makes the same point three times: the probe applies the R3 filter itself and stops with `TypeError` after `unchangedSince` is deleted.
- **Recommendation**: State the probe departure once, in OD-3. Have SC-002 and the traceability rows point to it.

---

## Considered and not raised

- **Phase 1 extraction**: needed. `planStage` spans `src/deployment.ts:1140-1289` at 150/150, and the owner mandates `resolveBundle()`/`computePlan()` first.
- **Legacy `overwrites` handling (FR-004)**: minimal. It reuses the same path as `changed`, and ignoring legacy entries would keep R3 (Alternative 5).
- **FR-005**: required even with the full overlay. The `some(…)` term at `src/core.ts:99-101` is satisfied by the cancelled run's own completed uploads. Spec 029 does not address that root and keeps 025's term (029 line 320), so there is no collision.
- **Retry mode**: `fixedMode` maps `retry` to `"Incremental"` (`src/flow.ts:87-93`), so the classification is not bypassed by `full`. The exception is `fresh && !base`, where nothing was approved against an existing SAP state.
- **Existing tests**: a grep of `test/*.cjs` for `fdm.retry` found no other no-baseline Full → cancel → retry flow (`test/commands.test.cjs:339` is "nothing to continue"). The spec's single expectation change in `test/live.test.cjs:316` holds, and the traces stay untouched.
