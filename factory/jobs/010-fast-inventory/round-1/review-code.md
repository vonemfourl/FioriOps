VERDICT: PASS

## Summary
- `mapLimit` in `src/filestore.ts` is a correct bounded worker pool: results in input order, cancel checked before each start, nothing starts after the first failure or cancel, tasks in flight are awaited, workers never reject (no unhandled rejection).
- The bound is global: `list()` finishes before the file reads start, and each listing level goes through one `mapLimit`, so listings and reads never add up to more than 6. The root listing is one lone request in every caller.
- `src/session.ts`, `sap.ts`, `core.ts`, `extension.ts` are unchanged. Writes, the read before each write, the readback and `validate` are all awaited one by one; no parallel read can overlap a write. The deployment test in `test/parallel.test.cjs` proves it on the mock (0 overlaps, every write alone, readback directly after each file write).
- The changed cancel test is not weakened: same assertions, pinned to the sequential path it was written for; the parallel path is tested more strictly in `parallel.test.cjs` (5 cancel points, client start count equals server arrivals, nothing in progress at rejection).
- Docs state mock-only coverage and make no real-system claim; `TEST-RESULTS.md`, `package.json` and `session.ts` are untouched. The 1 skipped test is the existing Windows junction test (`test/pull.test.cjs:219`), not new.

## Findings
None.

## Notes
Checked and found in order:
- Session with 6 concurrent GETs (`src/session.ts:182-298`): the only instance state is `cookies` and `token`. `read()` never retries and never fetches a token; only `write()`/`cts()` do, and they stay sequential. Request headers are built synchronously per request, replies only set cookies/token (last one wins, same session, same values). There is no busy flag, last-ETag field or other per-request state on the instance.
- Sign-in before fan-out: the lone root listing covers inventory, import and the BSP existence check (`src/extension.ts:681`); a 404 root returns without fan-out. `diff.ts` and `pull.ts` read single files only. In a deployment `validate()` has already signed in before the inventory.
- A 401 to several reads: each rejects with the same allowlisted text, the first is reported, the rest are awaited and dropped; tested.
- Concurrent operations: every command that calls `list`/`inventory`/`importBsp` runs under the unchanged `busy` lock (`src/extension.ts:1984-2035`); pulls hold it too. Only `fdm.open` (no SAP request) runs while busy. A comparison (`fdm.diff`) is refused while busy and otherwise does one single-file GET on its own new session (`src/extension.ts:1755`). So no parallel fan-out can run next to a deployment's writes.
- Diagnostics pinned to `limit` 1: fine, and the reason is in build.md. The code comment (`src/diagnostics.ts:167`) says what, not why; "so the report does not depend on parallel reads, which are unverified on real systems" would be more useful.
- Ran `node --test test/parallel.test.cjs` 4 times and `filestore`/`sap` tests once: all pass.

Non-blocking:
1. `src/filestore.ts:96` `mapLimit` with `limit` <= 0 (or NaN) and a non-empty list starts no worker and resolves with an array of holes, which `inventory()` would turn into an index of `undefined` digests. No caller can pass that today (constant 6, or literal 1 in diagnostics and tests; there is no setting). If the limit ever becomes configurable, add `check(limit >= 1, ...)` first.
2. `src/filestore.ts:105` `isCancelled()` is called outside the `try`. A throwing predicate would reject `Promise.all` while other reads are still in flight. All predicates in the repo are plain flag reads, so this is theoretical.
3. Behaviour that is only as good as before, not worse, but worth knowing for the real-system check: if a server sets no session cookie or returns no token on the root listing, or the session expires in the middle of a fan-out, up to 6 requests re-authenticate with Basic auth at once and may open several server sessions; the stored token can then belong to another session than the stored cookie. A later write gets 403 "Required" and the existing single retry in `write()` repairs it. Sequential reads had the same mismatch risk one request at a time. The mock cannot show how a real system behaves here; the docs already say parallel reads are unverified.
4. With several different failures in one level (for example a 404 folder and a 500), the reported message is now the first in time, not the first in listing order; a 404 below the root is also reported only after its level has finished. Both messages are from the allowlist and the inventory is rejected either way.
5. Import: after a failed read, up to 5 more files may be written to the new folder before the rejection (build.md says so). Same class of leftover as before.
6. `CHANGELOG.md`: the 3.6 s / 20.5 s figures come from an uncommitted scratch script with an in-memory reader, not from the committed tests the sentence points to. They are labelled as mock figures, so no rule is broken, but they cannot be reproduced from the repo; consider dropping the numbers or saying "in a local timing run".
7. The request timeout in `session.ts` is a total per request, started when the request is sent. Six downloads sharing a slow link can each take longer than one alone, so a large file near the limit could now end in "Network timeout" where the sequential read did not. Something to watch in the real-system check.
