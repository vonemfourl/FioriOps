DECISION: ESCALATE

## Summary
- The build is correct and inside the rescoped intake: gate PASS, code review PASS with no findings, all in-scope acceptance criteria met on loopback mocks.
- Safety is unchanged. Writes, the read before each write and the readback are untouched and sequential; every failure of a parallel read rejects the whole inventory, so nothing is planned or written from a partial result.
- One point is not mine to decide: every live Preview, Deploy and Import changes from 1 to 6 parallel requests per session, with no setting and no switch, and no real system has seen it. The recorded live `$TMP` runs in `TEST-RESULTS.md` used sequential reads.
- Constitution VI says mock-only behaviour is labelled (done) and "risky paths stay behind a release gate until proven". Whether a read-only, fail-closed path counts as risky, and what the gate is, is an owner decision.
- Recommendation: merge as built, and make one recorded live Preview with parallel reads a blocking item before 0.3.0 is published.

## Why
Nothing in the code needs another review; I would merge it on its merits. But if a real system throttles, serialises or rejects six requests on one session, the only live-proven feature (Preview and deployment to `$TMP`) fails for every user, and the only remedy is a new release, because the limit is a constant. Accepting that availability risk on the default path, against the project's own rule and its precedent (transportable packages stay switched off until a live run is recorded), is a trade-off the owner should make, not the factory.

## The weighed point: 6 parallel reads as the live default without a live check
For shipping it:
- The failure mode is fail-closed. `read()` never retries; a 401, 429, 5xx or timeout in any read rejects the inventory with an allowlisted message. No write follows an incomplete inventory. Constitution III and IV are not touched.
- `src/session.ts` is unchanged and holds no per-request state besides cookies and token; the lone root listing completes the sign-in before any fan-out (asserted in the test).
- Six connections per host is what a browser opens against the same SAP HTTP stack for the Fiori launchpad, so the load pattern is ordinary. This is reasoning, not evidence.
- Live deployment is limited to `$TMP`, 0.3.0 is unreleased, and README, USER-GUIDE and CHANGELOG state mock-only coverage.

Against shipping it unchecked:
- No switch. `READ_LIMIT` is a constant; a system that dislikes parallel reads makes Preview, Deploy and Import unusable until a new version is installed.
- The live evidence for `$TMP` in `TEST-RESULTS.md` no longer describes the read path that ships.
- Review notes 3 and 7 are real unknowns that only a real system answers: several server sessions opened at once when a session expires in the middle of a fan-out (cookie and token from different sessions, repaired by the existing single retry in `write()`), and "Network timeout" for a large file when six downloads share a slow link, since the timeout is a total per request.
- One more of the same kind, not in the review: every request carries Basic auth. If the password is changed or the user locked on SAP during a fan-out, up to 6 failed logons arrive at once instead of 1. The window is seconds wide, and a wrong password at the start is still caught by the lone root request.

## Review notes (non-blocking), each weighed
1. `mapLimit` with a limit below 1 resolves with holes: acceptable as is. Not reachable; the only values are the constant 6 and the literal 1. It becomes a required check the day the limit is configurable.
2. `isCancelled()` called outside the `try`: acceptable as is. Every predicate in the repo is a flag read.
3. Several re-authentications at once, mismatched cookie and token: not a defect in the code, but part of the question for the owner above.
4. With several different failures in one level the first in time is reported, not the first in listing order: acceptable as is. Both messages are allowlisted and the inventory is rejected either way.
5. Import can write up to 5 more files after a failed read: acceptable as is. Same kind of leftover as before, in a folder that was empty or absent, and build.md says so.
6. CHANGELOG figures (3.6 s / 20.5 s) come from an uncommitted script: acceptable as is. They are labelled as local mock figures and claim nothing about a real system.
7. Per-request total timeout with six downloads sharing a link: part of the question for the owner above.

The comment in `src/diagnostics.ts:167` says what, not why: acceptable as is.

## Acceptance criteria
Scope of intake.md (FR-001 to FR-004, FR-010 to FR-013). Spot-checked by reading the diff of `src/filestore.ts`, `src/importer.ts`, `src/diagnostics.ts`, reading the binding assertions in `test/parallel.test.cjs` (lines 330-340 and 567-578) and running `node --test test/parallel.test.cjs` in the worktree: 8 tests, 8 pass.
1. Parallel reads, never more than 6 in progress (FR-001, FR-002, SC-001): met. `mapLimit` starts `min(limit, n)` workers; listings finish before file reads start, so the bound is global. Asserted on the mock for inventory and import.
2. Nothing parallel before the sign-in exchange completes (FR-003): met. The root listing is a single-item level; the test asserts the first request has no cookie and `Fetch`, the second arrives with nothing in progress, and all later requests carry cookie and token.
3. Writes strictly sequential, preload last, readback in full (FR-004, SC-004, SC-006): met. `core.ts`, `sap.ts`, `session.ts` unchanged; the mock counts 0 overlaps, every write alone, each followed by the unconditional GET of that file.
4. Import uses the same reads, progress correct out of order (FR-010): met. Progress calls are exactly 1..N of N; files byte-exact.
5. Plan identical to sequential (FR-011, SC-003): met. Index is filled in sorted listing order; compared with the `limit` 1 run over 5 randomised rounds.
6. First error stops with today's message, no partial inventory: met.
7. Cancel starts nothing new, nothing left running unobserved: met; in-flight reads are awaited before the rejection. The changed line in `test/filestore.test.cjs` pins the old test to `limit` 1 with unchanged assertions; not a weakening.
8. Verifiable without VS Code (FR-012, in-scope part): met.
9. No runtime dependency (FR-013): met; `package.json` unchanged.
10. SC-005 (measured): met on a mock only, and labelled so.

Not built by decision of intake, not failures: FR-005 to FR-009, User Story 3, SC-002.
UI smoke (`round-1/ui-smoke.md`): PASS in Simulation only; it does not exercise the parallel reads, as it says.

## For the human
One decision: may six parallel reads per session become the live default before any real SAP system has seen them?

- (a) Merge as built. Before 0.3.0 is published, run one Preview and one incremental `$TMP` deployment of an app with 50 or more files against the reference system and record it in `TEST-RESULTS.md` (requests accepted, no 401/429/5xx, no timeout, plan equal to a `limit` 1 run). Publishing waits for that record; if the run fails, the default goes back to 1 before release. **Recommended**: the code is sound and fails closed, and an unreleased version is the cheapest place to hold the gate.
- (b) Send it back for one more round: live default `limit` 1, parallel reads reachable only in tests, until the run above is recorded. Choose this if 0.3.0 may be published before you can reach a real system.
- (c) Hold the merge until the live run exists.

Files to look at: `src/filestore.ts` (`READ_LIMIT`, `mapLimit`, `list`, `inventory`), `factory/jobs/010-fast-inventory/round-1/review-code.md` notes 3 and 7, `.specify/memory/constitution.md` principle VI, `TEST-RESULTS.md`, and the new sentences in `README.md`, `USER-GUIDE.md` and `CHANGELOG.md`.
