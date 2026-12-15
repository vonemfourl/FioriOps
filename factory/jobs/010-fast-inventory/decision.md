DECISION: APPROVE

## Summary
- Round 2 builds option (b) of my escalation (decision-1.md, answered in feedback-1.md): live reads ship one request at a time (`READ_LIMIT = 1`), the parallel reads (limit 6) stay in the code and the tests behind that one constant.
- The point I escalated is gone: no user of this build meets a read path that the recorded live runs did not exercise. Nothing changes for users.
- Gate PASS on 0987224 (147 tests, 146 pass, 0 fail, 1 skip as on the base); code review round 2 PASS, no findings.
- Round 1 notes 1, 2 and 6 are fixed and tested; notes 3 and 7 are carried into the live run that `PUBLISHING.md` now describes as the condition for opening the gate.
- Docs say "built, covered by mocks, switched off" and claim nothing about a real system.

## Why
With the limit at 1 `mapLimit` runs a single worker, so every live inventory, import and existence check sends its requests strictly one after another in listing order, as on the base; six is reachable only from tests, which pass it explicitly. The remaining unknown (how a real system takes six reads on one session) is now behind a release gate with a written procedure, which is what constitution VI asks for and what job 002 did for transportable packages. I would merge this myself.

## The weighed point, as it stands after round 2
- Shipped default: 1. Verified in the source and the compiled `out/filestore.js`, and by the new test "release gate: live reads ship one at a time and no setting overrides it" (`READ_LIMIT === 1`, no `contributes.configuration`, default `inventory`, `FilestoreRepository.inventory` and `importBsp` never have two requests in progress on the mock).
- No live caller passes a limit: `src/extension.ts` is unchanged (`importBsp` at 610, `list` at 681, `new FilestoreRepository` at 1163 without the new argument); diagnostics passes a literal 1. No setting, state or config feeds the value.
- Opening the gate is a one-line change that makes the gate test fail, so it cannot happen unnoticed, and `PUBLISHING.md` names the run to record first (Preview, incremental `$TMP` deployment and Import of an app with 50 or more files; no 401/403/429/5xx or timeout; same lists as a limit 1 build; SM21/SM04; largest file on a slow link).
- Who decided: feedback-1.md records that the orchestrator chose (b) while the owner was away and reports it in the run summary. That is the option I named for the case that a real system cannot be reached before release, and it is the one that changes nothing on the owner's behalf. Choosing (a) later stays open to the owner. I see no reason to send it to the owner a second time before the merge.
- Difference from the base that remains with limit 1: a 404 below the root is detected after its level instead of at once, and several different failures in one level are reported first in time. With one worker "first in time" is "first in listing order", and the result for the same remote state is the same (round 1 note 4).

## Review notes, each weighed
Round 1:
1. `mapLimit` with an invalid limit: fixed (`check(Number.isInteger(limit) && limit >= 1, ...)`), tested for 0, -1, 1.5, NaN, Infinity. The text is internal and falls to the generic allowlisted message; it cannot occur with the constants. Acceptable.
2. Cancel predicate outside the `try`: fixed and tested with a throwing predicate. I read the new loop: a cancel or failure sets `failed`, which ends every worker's loop; in-flight tasks are still awaited. Acceptable.
3. Several re-authentications at once: cannot happen in this build; listed for the live run. Acceptable.
4. Order of reported failures: unchanged, acceptable as in decision-1.md.
5. Import leftovers after a failed read: with limit 1 exactly as on the base. Acceptable.
6. Timing figures: removed from `CHANGELOG.md`. Acceptable.
7. Total timeout with shared bandwidth: cannot happen in this build; listed for the live run. Acceptable.

Round 2:
1. The gate test reaches a bare `list()` only through `inventory` and `importBsp`: acceptable, same default parameter.
2. `PUBLISHING.md` asks for "no 401, 403, 429 or 5xx", one status more than feedback-1.md: acceptable, stricter.

## Acceptance criteria
Scope of intake.md (FR-001 to FR-004, FR-010 to FR-013), as amended by feedback-1.md: criteria 1 to 8 hold for the tested limit 6; the shipped limit is 1. Spot-checked by reading the round 2 diff, grepping every caller in `src/`, and running `node --test test/parallel.test.cjs` in the worktree on 0987224: 9 tests, 9 pass.
1. Never more than 6 reads in progress (FR-001, FR-002, SC-001): met for the gated path, asserted on the mock for inventory, a wide folder tree and import. Shipped: never more than 1, asserted.
2. Nothing parallel before the sign-in exchange (FR-003): met; first request without cookie and with `Fetch`, second arrives alone, later ones carry cookie and token.
3. Writes sequential, preload last, readback in full (FR-004, SC-004, SC-006): met; `core.ts` and `session.ts` unchanged, `sap.ts` only passes the limit to `fsx.inventory`; 0 overlaps with limit 6 on the mock.
4. Import with the same reads, progress correct out of order (FR-010): met.
5. Plan identical to sequential (FR-011, SC-003): met.
6. First error stops with today's message, no partial inventory: met.
7. Cancel starts nothing new, nothing left running: met.
8. Verifiable without VS Code (FR-012, in-scope part): met.
9. No runtime dependency (FR-013): met; `package.json` unchanged.
10. SC-005 (measured before and after): not met and correctly marked so in build.md; it needs the real system and is part of the live run in `PUBLISHING.md`. Not a reason to hold the merge: the build makes no speed claim.

Not built by decision of intake: FR-005 to FR-009, User Story 3, SC-002.
Scope: the user-visible speed-up named in intake is not delivered in this build, by feedback-1.md. Everything else is inside intake's Scope; no dependency, no setting, no change to `session.ts`, `extension.ts`, `package.json` or `TEST-RESULTS.md`.
UI smoke: round 1, Simulation only, PASS. Round 2 does not touch Simulation or `extension.ts`, and live reads behave as on the base, so no new run is needed.
