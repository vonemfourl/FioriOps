STATUS: READY

# Build: Fast Inventory with Bounded Parallel Reads (rescoped: no version-tag checks)

## Summary
- Bounded parallel reads (limit 6) for inventory and Import are built and tested, but ship switched off: live reads use `READ_LIMIT = 1` in `src/filestore.ts`, a release gate like `TRANSPORT_DEPLOY` of job 002. Nothing changes for users in this build.
- When on: the root listing is sent alone first, so the sign-in exchange happens once before any fan-out; result and plan equal the sequential read; first error stops with today's message; cancel starts nothing new; requests in flight are awaited.
- Writes, folder creation, the preload upload and the readback after each upload are untouched and sequential; a loopback HTTPS test with limit 6 shows no write overlapping any other request.
- Round 2: the gate constant, `mapLimit` guards (limit check, cancel predicate inside the `try`), docs reworded to "built, mock-covered, switched off", `PUBLISHING.md` lists the live run.
- Not built, as rescoped by intake.md: remembered version tags, conditional requests, a setting (FR-005 to FR-009, User Story 3, SC-002). Nothing was run against a real SAP system.

## Changes
- `src/filestore.ts`
  - `PARALLEL_READ_LIMIT = 6` (the tested limit) and `READ_LIMIT: number = 1` (what live reads use), with a comment naming the condition for changing it. Switching on is the one line `READ_LIMIT = PARALLEL_READ_LIMIT`. Not a setting.
  - `mapLimit(items, limit, fn, isCancelled)`: results in input order, cancel check before each start, after the first failure or cancel nothing new starts, in-flight tasks are awaited, then the first error rejects. Rejects a limit that is not an integer of at least 1; a throwing cancel predicate is handled like any other failure (round 2).
  - `list()`: level-by-level walk. The root is one lone request; each level below goes through `mapLimit`, so listings never exceed the limit in total. Listings are parsed and counted against `MAX_NODES` as they arrive; prefix, duplicate and 404 checks run afterwards in input order. Trailing parameter `limit = READ_LIMIT`.
  - `inventory()`: listing completes first, then file reads through `mapLimit`; tasks return digests only; the index is filled in sorted listing order. Trailing parameter `limit = READ_LIMIT`.
- `src/importer.ts`: `importBsp()` reads and writes each file inside a `mapLimit` task, calls `progress(++done, total)` on completion, builds the index in listing order. Trailing parameter `limit = READ_LIMIT`.
- `src/sap.ts` (round 2): `FilestoreRepository` takes a last constructor parameter `readLimit = fsx.READ_LIMIT`, passed to `fsx.inventory`, so the deployment test can run the repository with 6. `put`, `digest`, `ensureFolders`, `validate` unchanged.
- `src/diagnostics.ts`: passes `limit` 1 to `list()` whatever `READ_LIMIT` is; comment now gives the reason.
- `src/session.ts`, `src/core.ts`, `src/diff.ts`, `src/pull.ts`, `src/extension.ts`: not changed. All live callers use the defaults, so they read one request at a time in this build. After the gate is opened, the BSP existence check in `extension.ts` inherits the parallel listing too.
  - Session analysis (for when the gate opens): `read()` never retries and never re-fetches a token; only `write()`/`cts()` do, and they stay sequential. The lone root listing completes the sign-in for every caller. An expired session answers each in-flight read with 401; the first is reported, nothing is retried. Review notes 3 and 7 (several re-authentications at once, total timeout with shared bandwidth) are questions for the live run and are listed in `PUBLISHING.md`.
- `test/parallel.test.cjs`: loopback HTTPS mock that tracks requests in progress. Every parallel test passes `PARALLEL_READ_LIMIT` explicitly. New in round 2: "release gate: live reads ship one at a time…" (`READ_LIMIT === 1`, no configuration contributed, and default `inventory`, `FilestoreRepository.inventory` and `importBsp` never have two requests in progress), and `mapLimit` cases for invalid limits and a throwing predicate.
- `test/filestore.test.cjs`: the existing cancel test passes `limit` 1 explicitly (round 1; with the shipped default it would pass without it as well, the explicit value keeps it valid after the gate opens). Assertions unchanged.
- `CHANGELOG.md`, `README.md`, `USER-GUIDE.md`: parallel reads are built, covered by mocks and switched off until a live run is recorded. The timing figures of round 1 are removed. `TEST-RESULTS.md` not touched.
- `PUBLISHING.md`: the live run (what to do, what to record in `TEST-RESULTS.md`, which constant to change, which sentences to change afterwards).
- No user-visible message changed. No dependency added. Simulation not touched.

## Acceptance criteria
Scope of intake.md (spec FR-001 to FR-004, FR-010 to FR-013):
Criteria 1 to 8 hold for the tested limit 6, which the tests pass explicitly; the shipped build reads one request at a time (feedback-1.md), asserted by the release-gate test.

1. [x] Parallel reads, never more than 6 in progress (FR-001, FR-002, SC-001; with the gate open): "inventory: at most 6 reads in progress…" asserts the mock's maximum equals 6 for a 60-file, 7-folder tree and for a wide tree of 40 folders (listings share the bound); the import test asserts the same; `mapLimit` unit test asserts `PARALLEL_READ_LIMIT === 6` and max 6.
2. [x] Nothing parallel before the sign-in exchange completes (FR-003): same test, fresh session: first request has no cookie and `Fetch`, is answered before the second arrives, and all 67 later requests carry the session cookie and the real token (so one token fetch, not six).
3. [x] Writes strictly sequential, preload last, readback in full (FR-004, SC-004, SC-006): "deployment: reads run in parallel, every write is alone…" deploys a new 24-file app and then an incremental change over HTTPS with random delays: 0 overlaps, every POST/PUT arrives with nothing in progress, each file write is directly followed by the GET of that file (alone, no `If-None-Match`), upload order equals `plan.upload`, preload last, folders parent-first, while the mock's maximum is above 1 (inventories were parallel).
4. [x] Import uses the same reads and progress is correct out of order (FR-010): "import: parallel reads, progress counts 1 to N…": calls are exactly [1,40]…[40,40] while the mock answered files out of order; files byte-exact; result equal to the `limit` 1 import; a failed read gives "Unexpected HTTP 500".
5. [x] Plan identical to sequential (FR-011, SC-003): "inventory and plan are identical to the sequential read…": 5 rounds with random delays, `JSON.stringify` of inventory, key order and of `plan()` with and without a baseline equal to the `limit` 1 run; answers verified to have arrived out of order; includes a `__proto__` file.
6. [x] Errors: "an error in one read stops the inventory…": message "Unexpected HTTP 500" (same at `limit` 1); client-side start count does not grow after the failure; mock has 0 in progress at rejection. 401 to several reads at once: one "Authentication failed or expired", no retry, no discovery request.
7. [x] Cancel: "cancel during a parallel inventory…" at 0, 1, 4, 30 and 67 starts: `Cancelled`, exactly that many reads started and arrived, 0 in progress at rejection, none later.
8. [x] `MAX_NODES` still stops early: "listing: a tree over the object limit stops after a few listings".
9. [x] No runtime dependency (FR-013): `package.json` unchanged.
10. [ ] SC-005 (measure before and after): not met in this build. Only a local timing run against a mock exists (see Validation); the real measurement is part of the live run in `PUBLISHING.md`.

Not built (rescoped by intake.md, not failures): FR-005 to FR-009, User Story 3, SC-002, and User Story 2 scenario 2's "even if a remembered entry exists" (there are no remembered entries; the readback is the unchanged full GET).

## Validation
- `cd <worktree> && bash factory/checks.sh` (round 2): passed ("checks passed"; 147 tests, 146 pass, 0 fail, 1 skipped as on the base).
- `node --test test/parallel.test.cjs`: 24 runs, 4 at a time in parallel, 0 failures (round 2).
- Local timing run against a mock (round 1; in-memory reader with a 100 ms timer per request, 200 files, one inventory pass, scratch script not committed, so not reproducible from the repo): limit 1: 20.5 s; limit 6: 3.6 s. Not quoted in the docs any more.
- `npm run host` not run (no desktop editor); `test/host.cjs` not touched.
- No SAP system was available. Whether a real system accepts 6 parallel reads on one session is unverified; that is why they ship switched off.

## Log
### Round 1
- Read AGENTS.md, the constitution, intake.md, spec.md, FEATURE-PLAN.md Feature 8, and `session.ts`, `filestore.ts`, `sap.ts`, `core.ts`, `importer.ts`, `diagnostics.ts`; checked `diff.ts` and `pull.ts` (no shared path).
- Built `mapLimit`, the level-wise `list()`, parallel `inventory()` and `importBsp()`; kept diagnostics sequential.
- First version of the error test compared against arrivals at the mock and was flaky (arrival lags behind the client's start); now counted at the client. The import test compares the set of file reads, not their arrival order.
- After a self-review: listings are parsed and counted inside the task so `MAX_NODES` stops a huge tree early instead of after a whole level.
- Commits: `5d51269` engine and tests, `4943e0f` docs, `b4bb447` early object count.
- For the reviewer: a failed or cancelled import leaves the files already written in the new folder, as before; with parallel reads up to 5 more files may have been written by then.

### Round 2
Feedback-1.md (option b): parallel reads stay built and tested but ship switched off.
- Gate: `READ_LIMIT: number = 1` beside `PARALLEL_READ_LIMIT = 6` in `src/filestore.ts`, comment names the condition; `FilestoreRepository` got a `readLimit` parameter so the deployment test still runs with 6.
- Tests: all parallel tests pass 6 explicitly; new release-gate test asserts the shipped default is 1 and that the default paths never have two requests in progress.
- Review note 1: `mapLimit` rejects a limit that is not an integer >= 1 ("Invalid read limit"; internal, shown to a user it would be the generic allowlist text). Tested.
- Review note 2: the cancel predicate is called inside the `try`. Tested with a throwing predicate.
- Review note 6: timing figures removed from `CHANGELOG.md`.
- Diagnostics comment now says why (reviewer's remark).
- Review notes 3 and 7: no code change; named in the `PUBLISHING.md` live run (logon/session log entries, largest file on a slow link).
- Review notes 4 and 5: no change, accepted as is in decision-1.md.
- Docs: README, USER-GUIDE, CHANGELOG reworded; `PUBLISHING.md` lists the live run.
- Statements of round 1 corrected above: the summary, the `extension.ts` remark, criterion 10 (SC-005 is not met by a mock figure) and the Validation section.
- Commits: `Ship live reads one at a time behind a release gate`, `Document parallel reads as switched off until a live run`.
