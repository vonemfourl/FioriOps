STATUS: READY

# Build: Fast Inventory with Bounded Parallel Reads (rescoped: no version-tag checks)

## Summary
- Inventory (Preview, the checks before and after a deployment) and Import read up to 6 folder listings or files from SAP at once; the root listing is sent alone first, so the sign-in exchange happens once, before any fan-out.
- Writes, folder creation, the preload upload and the readback after each upload are untouched and stay sequential; a loopback HTTPS test shows no write overlapping any other request.
- Result and plan are identical to the sequential read (kept reachable as `limit` 1); first error stops with today's message, cancel starts nothing new, and requests in flight are awaited.
- Not built, as rescoped by intake.md: remembered version tags, conditional requests, a setting (FR-005 to FR-009, User Story 3, SC-002).
- Covered by mocks only. Nothing was run against a real SAP system; README, USER-GUIDE and CHANGELOG say so.

## Changes
- `src/filestore.ts`
  - `READ_LIMIT = 6` and `mapLimit(items, limit, fn, isCancelled)`: results in input order, cancel check before each start, after the first failure or cancel nothing new starts, in-flight tasks are awaited, then the first error rejects (workers never reject themselves, so a second failure is not left unhandled).
  - `list()`: level-by-level walk. The root is one lone request; each level below goes through `mapLimit`, so listings never exceed the limit in total (not 6 per level). Listings are parsed and counted against `MAX_NODES` as they arrive; prefix, duplicate and 404 checks run afterwards in input order, as before. New trailing parameter `limit = READ_LIMIT`.
  - `inventory()`: listing completes first, then file reads through `mapLimit`. Each task hashes its body and returns only the digest; the running byte total is still checked per file. The index is filled in sorted listing order, not completion order. New trailing parameter `limit`.
- `src/importer.ts`: `importBsp()` reads and writes each file inside a `mapLimit` task, calls `progress(++done, total)` on completion, builds the index in listing order. New trailing parameter `limit`.
- `src/diagnostics.ts`: passes `limit` 1 to `list()`, so the diagnostic report reads exactly as before (one request at a time). Explicit choice: the report describes the target system and should not exercise an unverified behaviour.
- `src/session.ts`, `src/sap.ts`, `src/core.ts`, `src/diff.ts`, `src/pull.ts`, `src/extension.ts`: not changed. `diff.ts` and `pull.ts` do not use `list`/`inventory`.
  - `extension.ts` (BSP name prompt, existence check via `list()`) inherits the parallel listing.
  - Session analysis: `read()` never retries and never re-fetches a token; only `write()`/`cts()` do, and they stay sequential. Every request carries Basic auth, so the only risk was several requests leaving with an empty cookie jar and `X-CSRF-Token: Fetch`. The lone root listing removes it for every caller. An expired session answers each in-flight read with 401; each rejects with the same text, the first is reported, nothing is retried.
- `test/parallel.test.cjs` (new): loopback HTTPS mock of the filestore (cookie, CSRF token, search, transport check, GET/POST/PUT with ETags) that tracks requests in progress.
- `test/filestore.test.cjs`: the existing cancel test now passes `limit` 1 (one line plus a comment). Its cancel predicate and its assertion count arrivals at the server (`seen.length === after`), which is only exact with one read at a time. Its assertions are unchanged. Cancel with parallel reads is tested in `parallel.test.cjs` with a client-side count. `test/sap.test.cjs` ("cancel during the inventory before the first write") passes unmodified.
- `CHANGELOG.md`, `README.md`, `USER-GUIDE.md`: one entry / one sentence each, stating mock-only coverage. `TEST-RESULTS.md` not touched.
- No user-visible message changed. No dependency added. Simulation (`Simulator`) not touched.

## Acceptance criteria
Scope of intake.md (spec FR-001 to FR-004, FR-010 to FR-013):
1. [x] Parallel reads, never more than 6 in progress (FR-001, FR-002, SC-001): "inventory: at most 6 reads in progress…" asserts the mock's maximum equals 6 for a 60-file, 7-folder tree and for a wide tree of 40 folders (listings share the bound); the import test asserts the same; `mapLimit` unit test asserts `READ_LIMIT === 6` and max 6.
2. [x] Nothing parallel before the sign-in exchange completes (FR-003): same test, fresh session: first request has no cookie and `Fetch`, is answered before the second arrives, and all 67 later requests carry the session cookie and the real token (so one token fetch, not six).
3. [x] Writes strictly sequential, preload last, readback in full (FR-004, SC-004, SC-006): "deployment: reads run in parallel, every write is alone…" deploys a new 24-file app and then an incremental change over HTTPS with random delays: 0 overlaps, every POST/PUT arrives with nothing in progress, each file write is directly followed by the GET of that file (alone, no `If-None-Match`), upload order equals `plan.upload`, preload last, folders parent-first, while the mock's maximum is above 1 (inventories were parallel).
4. [x] Import uses the same reads and progress is correct out of order (FR-010): "import: parallel reads, progress counts 1 to N…": calls are exactly [1,40]…[40,40] while the mock answered files out of order; files byte-exact; result equal to the `limit` 1 import; a failed read gives "Unexpected HTTP 500".
5. [x] Plan identical to sequential (FR-011, SC-003): "inventory and plan are identical to the sequential read…": 5 rounds with random delays, `JSON.stringify` of inventory, key order and of `plan()` with and without a baseline equal to the `limit` 1 run; answers verified to have arrived out of order; includes a `__proto__` file.
6. [x] Errors: "an error in one read stops the inventory…": message "Unexpected HTTP 500" (same at `limit` 1); client-side start count does not grow after the failure; mock has 0 in progress at rejection. 401 to several reads at once: one "Authentication failed or expired", no retry, no discovery request.
7. [x] Cancel: "cancel during a parallel inventory…" at 0, 1, 4, 30 and 67 starts: `Cancelled`, exactly that many reads started and arrived, 0 in progress at rejection, none later.
8. [x] `MAX_NODES` still stops early: "listing: a tree over the object limit stops after a few listings".
9. [x] No runtime dependency (FR-013): `package.json` unchanged.
10. [x] SC-005 (measure): mock timing only, see Validation.

Not built (rescoped by intake.md, not failures): FR-005 to FR-009, User Story 3, SC-002, and User Story 2 scenario 2's "even if a remembered entry exists" (there are no remembered entries; the readback is the unchanged full GET).

## Validation
- `cd <worktree> && bash factory/checks.sh`: passed ("checks passed"; 146 tests, 145 pass, 0 fail, 1 skipped as on the base).
- `node --test test/parallel.test.cjs`: 32 runs, 4 at a time in parallel, 0 failures.
- Mock timing (in-memory reader with a 100 ms timer per request, 200 files in 3 folders, one inventory pass, not a Preview and not a real system; scratch script, not committed): `limit` 1: 20.5 s; `limit` 6: 3.6 s.
- `npm run host` not run (no desktop editor); `test/host.cjs` not touched.
- No SAP system was available. Whether a real system accepts 6 parallel reads on one session is unverified.

## Log
### Round 1
- Read AGENTS.md, the constitution, intake.md, spec.md, FEATURE-PLAN.md Feature 8, and `session.ts`, `filestore.ts`, `sap.ts`, `core.ts`, `importer.ts`, `diagnostics.ts`; checked `diff.ts` and `pull.ts` (no shared path).
- Built `mapLimit`, the level-wise `list()`, parallel `inventory()` and `importBsp()`; kept diagnostics sequential.
- First version of the error test compared against arrivals at the mock and was flaky (arrival lags behind the client's start); now counted at the client. The import test compares the set of file reads, not their arrival order.
- After a self-review: listings are parsed and counted inside the task so `MAX_NODES` stops a huge tree early instead of after a whole level.
- Commits: `582a2bf` engine and tests, `4414268` docs, `462d151` early object count.
- For the reviewer: a failed or cancelled import leaves the files already written in the new folder, as before; with parallel reads up to 5 more files may have been written by then.
