# Feature Specification: Benchmark before parallel reads

**Feature Branch**: `035-benchmark-before-parallel-reads`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4, roadmap release 0.4.0, job 040-B: extend `test/bench.cjs` (latency 0/20/50/100 ms, 10/100/500/1,000 files, cold and warm runs, a zero-change path), compare serial and parallel reads for identical plans and final digests, and keep `READ_LIMIT = 1` until live parity is recorded. Builds on spec 010 (fast inventory), spec 021 phase D and the read-reduction ADR of 2026-12-16 (option D shipped; B and C deferred).

## User Scenarios & Testing

### User Story 1 - The owner can decide on parallel reads from current numbers (Priority: P1)

The owner runs `node test/bench.cjs --delays 0,20,50,100 --files 10,100,500,1000 --trials 5` on the release candidate. The output is one Markdown table and, with `--json`, one JSON file. For each delay, file count, read limit (1 and 6) and temperature (cold, warm) it gives the median and p95 time of each phase (preview, inventory, upload, verification, total), requests, bytes sent and received, and the highest number of requests in progress. Each row is the same for serial and parallel in plan and final digests; if not, the run fails. The header names the command, the extension version (`package.json`) and commit, fixture seed, Node version, OS, CPU model and trial count, and says that these are loopback numbers, not SAP numbers.

**Why this priority**: The historical 34.7 s versus 6.1 s (0.3.3, 500 files, 20 ms) is the only figure in the repository; the owner needs current, reproducible numbers before raising `READ_LIMIT`.

**Independent Test**: `node test/bench.cjs --delays 0 --files 10 --trials 1` finishes in seconds and prints the table; the gated test `test/bench.test.cjs` runs the same core with tiny sizes.

**Acceptance Scenarios**:

1. **Given** the default command `node test/bench.cjs 20` (the old form), **When** it runs, **Then** it still works and measures 10, 100 and 500 files at 20 ms, as recorded in `TEST-RESULTS.md`, with the new columns added.
2. **Given** any run, **Then** the zero-change step (a third run with nothing changed) plans 0 uploads and makes 0 write requests.
3. **Given** serial and parallel runs of one fixture, **Then** their inventories, plans (upload, conflicts, unchanged, deleted) and final digests are equal, or the bench exits with code 1 naming the first difference.
4. **Given** `--json out.json`, **Then** the file holds every row and the metadata, and no host name, user, password or path outside the repository.

---

### User Story 2 - Failures behave the same at six reads as at one (Priority: P1)

Before parallel reads can be switched on, the tests must show that a timeout, a throttling answer (HTTP 503 or 429), a cancel, a lost sign-in (401 mid-run) and a malformed or incomplete listing stop the operation the same way with six reads in flight as with one: the usual message, no further request started, every request in flight awaited, no plan returned. The existing first-401 stop (SA-15) and drain behaviour stay.

**Why this priority**: Parallel reads must not change what users see on failure.

**Independent Test**: New cases in `test/parallel.test.cjs` against its loopback mock.

**Acceptance Scenarios**:

1. **Given** one read that never answers until the session timeout, **When** the inventory runs at limit 6, **Then** it rejects with "Network timeout" and starts no read after the timeout.
2. **Given** one read answered 503 (and, separately, 429), **Then** the inventory rejects with "Unexpected HTTP 503" ("Unexpected HTTP 429") and starts no further read.
3. **Given** a listing that is not a feed, and a listing that lists a child outside its folder, **Then** the inventory rejects with "Unexpected document" at limit 6 as at limit 1.
4. **Given** the same failing fixture at limit 1 and 6, **Then** the shown message is identical.

---

### User Story 3 - A file that appears on SAP during a deployment is reported (Priority: P2)

During a deployment's writes a teammate adds `i18n/i18n_fr.properties` to the BSP, or changes a file the deployment kept on SAP. Today the final verification in `deploy()` (`src/core.ts`) checks only the planned local files, so the run ends "Verified" and nobody is told. After this feature the run still ends Verified when every planned file is as planned, and the log and the final notification add "SAP changed during the deployment: 1 file not part of it (i18n/i18n_fr.properties). Preview to review it." The paths are stored in the journal entry.

**Why this priority**: It is roadmap 040-B item 4 and protects the read reduction options B and C later; it does not block switching the constant.

**Independent Test**: `test/core.test.cjs` with a `Simulator` subclass that adds a file during `put()`.

**Acceptance Scenarios**:

1. **Given** a file added on SAP after the pre-write inventory, **When** the final inventory runs, **Then** the result is Verified and `journal.drift` lists the path.
2. **Given** a file kept on SAP (not in the plan) changed during the run, **Then** it is listed in `drift` too.
3. **Given** no change, **Then** `drift` is absent and the messages are as today.

### Edge Cases

- **1,000 files at 100 ms serially** takes several minutes per trial (about 3,300 requests × 100 ms); the full matrix with 5 trials takes over an hour. The bench prints an estimate before it starts and `--files`/`--delays` select a subset.
- **Simulation pacing**: `simPace()` only paces Simulation; it is reported in a separate short table (Simulation upload time per file count) and never mixed with loopback numbers.
- **Machine noise**: medians and p95 over the trial count; the header records the machine; numbers are compared only within one run.
- **Build phase**: the loopback bench uses synthetic files, so no UI5 build runs; `--build` times `prepare()` once per file count on a generated copy of `test/freestyle` and reports it in its own column (independent of `READ_LIMIT`).
- **Cold vs warm**: cold uses a new `SapSession` (new TLS connection, CSRF fetch, cookies) per trial; warm reuses one session across trials of the same row.

## Requirements

### Functional Requirements

- **FR-001**: `test/bench.cjs` MUST accept `--delays`, `--files`, `--limits` (default `1,6`), `--trials` (default 3), `--seed` (default 1), `--json <path>`, `--build`, `--no-binary` (today's fixture exactly: text modules and the preload only, the incremental delta editing module 0 and the preload as `app(n, edit)` does today), and the old single positional delay.
- **FR-002**: Fixtures MUST be deterministic from the seed: text modules and binary images (one `.png` of 2 KiB per 20 files), with the seeded delta of the incremental step changing 1 text file and 1 binary file. With `--no-binary` (FR-001) the seed is ignored: the fixture is `app(n)` and the incremental is `app(n, "//x")` of today's `test/bench.cjs`, so module 0 and the preload change and no binary file exists.
- **FR-003**: Each row MUST report per phase (preview, inventory, upload, verification, total) median and p95 milliseconds; requests; write operations; bytes sent and received; peak concurrent requests and peak concurrent writes. The build phase is reported per file count in its own column with `--build` (the build does not depend on `READ_LIMIT`), and as "not measured" without it.
- **FR-004**: Each fixture MUST be run at every limit and the bench MUST compare inventories, plan lists and final digests across limits; a difference exits 1.
- **FR-005**: The output header MUST say: "Loopback mock with a fixed delay per answer. Not measured on SAP." It MUST also name the extension version and commit, the command, seed, Node version, OS and CPU model and trial count.
- **FR-006**: `READ_LIMIT` MUST stay `1`; nothing in this spec changes it.
- **FR-007**: `deploy()` MUST record remote paths that are not in the plan and differ between the pre-write and final inventories as `drift` on the journal, without failing verification of the planned files.
- **FR-008**: The fake server MUST count requests in progress, peak concurrency and bytes, and use a random password per server (`crypto.randomUUID()`), not `"pw"`.
- **FR-009**: Writes MUST stay serial at every read limit: the bench reports peak concurrent writes, and every row with a write has a peak of 1 (the run fails otherwise). The existing guard "deployment: reads run in parallel, every write is alone and is read back in full (mock)" in `test/parallel.test.cjs` stays unchanged.
- **FR-010**: Write operations MUST be counted by operation, not by HTTP method. The count is the adapter's `put()` calls, cross-checked with the fake server's record of content writes and creations. The CSRF fetch and the read-only transport check (a POST) are not writes.
- **FR-011**: The pre-write guard of `deploy()` MUST stay as it is: any remote change between the plan and the first write, to a planned or an untouched file, stops with "Remote changed. Preview again." Drift (FR-007) is only what changes after that check.
- **FR-012**: Until the owner raises `READ_LIMIT` after the live parity of spec 034 (LQ-P01), the limitation MUST stay published. `USER-GUIDE.md` says that reads go one at a time in this release and why, and the release-gate test "release gate: live reads ship one at a time and no setting overrides it (mock)" stays unchanged.
- **FR-013**: The first-401 stop and drain behaviour (SA-15) MUST be kept at limit 6 for a password refused at the first request and for one refused in the middle of an inventory. In both cases no read starts after the refusal, reads already in flight are awaited, and the message is the same at limit 1 and limit 6.

## Success Criteria

- **SC-001**: `node test/bench.cjs 20 --no-binary` prints a table whose incremental request counts at one read at a time in the cold-session rows (a new `SapSession` per step, as today's `run()` does) equal today's exactly: 50 for 10 files, 347 for 100, 1,667 for 500 (measured at HEAD with `node test/bench.cjs 0` on 2026-12-17, the same as `TEST-RESULTS.md`). The default fixture adds binary files, so its counts are higher; the header says so and names `--no-binary` as the historical comparison.
- **SC-002**: `test/bench.test.cjs` and the new `test/parallel.test.cjs` cases pass in `bash factory/checks.sh`, adding under 10 seconds.
- **SC-003**: `TEST-RESULTS.md` gets one new section with the command, metadata and table of one full run made by the implementer, labelled loopback.

## Assumptions

- `test/fake-sap.cjs` is representative enough to compare serial and parallel request patterns; it is not representative of SAP's latency distribution, which is why only relative numbers are used.
- `openssl` is available where the bench and the tests run (the fake server already needs it).
- Spec 034 provides the live parity run and the Basis answer on `login/fails_to_user_lock`; this spec does not change `READ_LIMIT`.

## Problem Statement

Parallel reads (spec 010) are built but switched off (`READ_LIMIT = 1` in `src/filestore.ts`). The only performance figures are loopback numbers from 0.3.3 at one latency. The bench measures neither latency variation, nor a zero-change run, nor bytes, nor concurrency, and does not check that parallel and serial runs produce the same plan. The release gate in `PUBLISHING.md` ("Parallel reads", steps 1 to 6) needs a measured improvement and parity before the constant changes. Separately, the final verification of a deployment checks only planned files, so a remote-only change during the run goes unreported.

## Goals & Non-Goals

**Goals**: a reproducible, sanitised benchmark with parity checks; failure-mode tests at six reads; drift during a deployment reported.

**Non-Goals**:

- Raising `READ_LIMIT` (needs the live run of spec 034 and the owner).
- Read-reduction options B (listing metadata instead of bodies) and C (read back only uploads); they wait for measured evidence and owner review (ADR 2026-12-16).
- Re-implementing option D (already shipped: shared package lookup and transport check).
- Reusing cached metadata as proof of content.
- Measuring against SAP (spec 034).

## Proposed Architecture

```text
test/bench.cjs        CLI parsing, matrix, table/JSON output (not run by npm test)
test/bench-core.cjs   fixture(seed, n), runOnce({files, base, limit, srv, full, session}) -> phases, counts; compare(a, b)
test/bench.test.cjs   gated: tiny matrix through bench-core; parity; zero-change; JSON has no secrets
test/fake-sap.cjs     serve(): stats { inFlight, peak, bytesIn, bytesOut }, random password default
test/parallel.test.cjs  failure modes at limit 6 vs 1
src/core.ts           deploy(): drift on the journal
src/deployment.ts     deployed()/record(): log and notification line for drift
```

Phase timing uses wrappers in `bench-core.cjs` around the real calls (`validate`, `inventory`, `plan`, `deploy`), the same sequence `src/deployment.ts` uses (option D sharing included), so no timing hook is added to `src/`.

## Alternatives Considered

1. **Timing hooks inside `src/` (phase callbacks in `deploy()`).** Rejected: production code would carry benchmark-only parameters; the bench can time around the same calls from outside, except that upload and verification happen inside one `deploy()` call. They are separated by a `RepositoryAdapter` wrapper in the bench that stamps the time of the first `put()` and of the final `inventory()`.
2. **A third-party benchmark harness.** Rejected: dev dependencies are allowed but unnecessary; `performance.now()` and a median/p95 helper are a few lines.
3. **Run the full matrix in CI.** Rejected: over an hour per run and noisy on shared runners; CI runs the tiny gated test only.
4. **Fail verification on drift.** Rejected: the planned files are verified; failing would mark a correct deployment unverified because of a teammate's unrelated addition. Reporting is enough and matches roadmap item 4 ("surface ... separately").

## Risks & Mitigations

- **Numbers read as SAP performance.** Mitigation: FR-005 header, the `TEST-RESULTS.md` label, and no number in README or the listing until spec 034 measures live.
- **Bench fixture changes historical counts.** Mitigation: `--no-binary` (FR-001) reproduces the historical fixture exactly and SC-001 is measured with it; the header explains the binary files.
- **Flaky gated test.** Mitigation: `bench.test.cjs` asserts counts and parity only, never times.
- **`deploy()` change touches the write path.** Mitigation: only the final check gains a comparison; no request is added (the final inventory already runs).

## Open Decisions

- **D1. Candidate cap.** The roadmap names 6 (`PARALLEL_READ_LIMIT`). If spec 034's Basis answer puts `login/fails_to_user_lock` at 6 or lower, the cap must drop below it (`PUBLISHING.md` step 5). Recommended: the bench accepts `--limits` so the owner can measure 3 and 4 too; no default change.
- **D2. Drift wording.** Recommended as in User Story 3.

## Source Traceability

Sources: **Review** = the 0.3.4 code review and development plan to 1.0 (job 040-B, "How to measure a 10/10 product", engineering rules, verification table); **Plan** = the zero-rework execution plan (§1 guardrails, §4 module map for 0.4.0); **Scripts** = the additional review test scripts (Script 6 SA-15 checks, Script 7 for every job). Status: Covered, Fixed (added or completed in this revision), Departs (with the reason), N/A.

| Source                                | Item                                                                                                                                   | Spec ref                                                                       | Status  | Note                                                                                                                                                                                                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review 040-B                          | Production `READ_LIMIT` is 1; candidate cap 6                                                                                          | FR-006, D1                                                                     | Covered |                                                                                                                                                                                                                   |
| Review 040-B                          | Keep writes serial                                                                                                                     | FR-009, bench test "writes never do", existing guard (Phase 4 list)            | Fixed   | Draft did not state it                                                                                                                                                                                            |
| Review 040-B                          | Rebenchmark the current candidate; historical 0.3.3 numbers are loopback only                                                          | SC-001, SC-003, FR-005                                                         | Covered | 50/347/1,667 re-measured at HEAD with `node test/bench.cjs 0`                                                                                                                                                     |
| Review 040-B                          | Option D already shares planning lookups; do not implement it twice                                                                    | Non-Goals, Proposed Architecture                                               | Covered |                                                                                                                                                                                                                   |
| Review 040-B item 1                   | Zero-change path; transferred bytes; text and binary content; seeded deltas                                                            | US1 scenario 2, FR-002, FR-003                                                 | Covered |                                                                                                                                                                                                                   |
| Review 040-B item 1, Plan §4          | Latency 0/20/50/100 ms; 10/100/500 files kept and a 1,000-file stress case; cold and warm; zero-change runs                            | US1, FR-001, edge cases                                                        | Covered |                                                                                                                                                                                                                   |
| Review 040-B item 1                   | Measure preview, build, inventory, upload, verification and total separately                                                           | FR-003, `--build`                                                              | Fixed   | Build column added to FR-003                                                                                                                                                                                      |
| Review 040-B item 1                   | Publish seed, command, machine, versions, trial count, median, p95, bytes, request counts, peak concurrency                            | US1, FR-003, FR-005                                                            | Fixed   | Extension version and commit added                                                                                                                                                                                |
| Review 040-B item 1, Plan §4          | Report Simulation pacing separately                                                                                                    | Edge case "Simulation pacing", Phase 3                                         | Covered |                                                                                                                                                                                                                   |
| Review 040-B item 2                   | Compare serial and parallel plans and final digests                                                                                    | FR-004, US1 scenario 3                                                         | Covered |                                                                                                                                                                                                                   |
| Review 040-B item 2                   | Timeouts, throttling, cancellation, authentication loss, malformed or incomplete listings                                              | US2, Phase 4                                                                   | Fixed   | Added 403, incomplete listing, 401 mid-run; cancellation pinned by the existing guard                                                                                                                             |
| Review 040-B item 2, Scripts Script 6 | Preserve the first-401 stop and drain (SA-15): six concurrent reads on a fresh 401 session send one request                            | FR-013, existing tests in `test/session.test.cjs` and `test/parallel.test.cjs` | Fixed   | Draft named it without a test                                                                                                                                                                                     |
| Review 040-B item 2                   | Verify the simultaneous failed-login risk with Basis per SA-15                                                                         | Assumptions (spec 034 M3, LQ-P01)                                              | Covered | Owner and Basis, outside the repository                                                                                                                                                                           |
| Review 040-B item 2                   | Never reuse cached metadata as proof of content                                                                                        | Non-Goals                                                                      | Covered |                                                                                                                                                                                                                   |
| Review 040-B item 3                   | Candidate build on an approved 50+ file BSP: preview lists, incremental verification, import, timing, session logs                     | Assumptions → spec 034 FR-009 (LQ-P01)                                         | Covered | Live part belongs to 040-A                                                                                                                                                                                        |
| Review 040-B item 3                   | Raise the constant only after parity, measured improvement and recorded live acceptance; otherwise retain 1 and publish the limitation | FR-006, FR-012                                                                 | Fixed   | Published limitation added                                                                                                                                                                                        |
| Review 040-B item 4, Plan §4          | Options B and C stay deferred until measured evidence and owner review                                                                 | Non-Goals                                                                      | Covered |                                                                                                                                                                                                                   |
| Review 040-B item 4                   | A remote-only file appearing during writes is surfaced separately                                                                      | US3, FR-007, Phase 5                                                           | Covered |                                                                                                                                                                                                                   |
| Review 040-B item 4                   | Keep the pre-write guard for untouched files                                                                                           | FR-011, Phase 5 test                                                           | Fixed   |                                                                                                                                                                                                                   |
| Plan §4 (0.4.0)                       | Never raise `READ_LIMIT` before the Basis lock margin and live parity                                                                  | FR-006, Non-Goals                                                              | Covered |                                                                                                                                                                                                                   |
| Review engineering rules              | Count mutations by operation, not by HTTP method                                                                                       | FR-010                                                                         | Fixed   |                                                                                                                                                                                                                   |
| Review 10/10 table                    | Unchanged incremental file writes: 0                                                                                                   | US1 scenario 2, bench test                                                     | Covered |                                                                                                                                                                                                                   |
| Review 100-A                          | Reproducible benchmark commands and raw sanitised results                                                                              | SC-003, `--json`, US1 scenario 4                                               | Covered |                                                                                                                                                                                                                   |
| Review verification table             | Protocol and performance: benchmark runner and partial-inventory tests                                                                 | Phases 2 and 4                                                                 | Covered |                                                                                                                                                                                                                   |
| Plan §1.2 rule 6                      | Random test secrets instead of `"pw"`                                                                                                  | FR-008                                                                         | Covered | Callers listed in the file boundary, checked with grep                                                                                                                                                            |
| Review 040-B item 4                   | Drift is user-visible: guides updated                                                                                                  | File boundary (`USER-GUIDE.md`, `TROUBLESHOOTING.md`)                          | Fixed   |                                                                                                                                                                                                                   |
| Plan §1, Review engineering rules     | Every-job rules                                                                                                                        | Detailed Implementation Plan › Every-job guardrails                            | Fixed   |                                                                                                                                                                                                                   |
| Scripts, Script 7                     | `review-zero-rework-gate.cjs --assert` passes                                                                                          | Every-job guardrails                                                           | Fixed   | `deploy()` and `deployed()` stay below 120 lines                                                                                                                                                                  |
| Scripts, Script 6                     | `review-capacity-and-protocol.cjs --assert` passes                                                                                     | Every-job guardrails                                                           | Fixed   | The SA-15, SSO and `/NSP/APP` checks pass at HEAD. Its two capacity checks (036-B.1, 036-B.2) fail until spec 031 is merged; roadmap order puts 031 first, so after it the whole script must pass with `--assert` |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `test/bench-core.cjs`
- `test/bench.test.cjs`

Modified:

- `test/bench.cjs`
- `test/fake-sap.cjs` (`serve()` stats and default password)
- `test/parallel.test.cjs`
- `test/core.test.cjs`, `test/flow.test.cjs`
- every other caller of `serve()` that relies on the `"pw"` default (listed by `grep -n 'serve(' test/*.cjs`; each `new SapSession(srv.profile, "pw")` becomes `new SapSession(srv.profile, srv.password)`); callers that pass `password` explicitly are unchanged. Known at HEAD: `test/bench.cjs` (session), `test/parallel.test.cjs` (SA-15 deployment case, `new SapSession(srv.profile, "pw")`) and `test/flows.test.cjs` (`ed.ctx.secrets.store(..., "pw")` for servers made with the default; becomes `srv.password`)
- `src/core.ts` (`Journal.drift?`, `deploy()` final check)
- `src/deployment.ts` (`deployed()` text for drift; `Entry` inherits `drift` from `Journal`)
- `src/flow.ts` (new `driftText()`)
- `TEST-RESULTS.md` (new 0.4.0 benchmark section), `PUBLISHING.md` ("Parallel reads": step 0 "run the bench"), `USER-GUIDE.md` (drift line after a deployment; reads one at a time, FR-012), `TROUBLESHOOTING.md` ("SAP changed during the deployment"), `CHANGELOG.md` (Unreleased)

Not touched: `src/filestore.ts` (`READ_LIMIT` stays 1), `README.md`.

### Phase 1 · Fake server instrumentation

`test/fake-sap.cjs` `serve(t, sap, { delay = 0, password = crypto.randomUUID() } = {})`:

- `stats = { inFlight: 0, peak: 0, bytesIn: 0, bytesOut: 0, requests: 0 }`; on request start `inFlight++`, `peak = max`; on `end` add `body.length` to `bytesIn`; in `send()` add the body length to `bytesOut` and `inFlight--` after `end`.
- Return `{ sap, seen, created, profile, stats, password }`.
- `grep -n "serve(" test/*.cjs`; every caller that constructs `new SapSession(srv.profile, "pw")` uses `srv.password` instead (today `test/bench.cjs`; check each match).

Test (failing first), `test/parallel.test.cjs`: "fake SAP counts peak concurrency and bytes" — six parallel reads through `serve()` with `delay: 20` give `stats.peak === 6` at limit 6 and `1` at limit 1.

### Phase 2 · Bench core and gated test

`test/bench-core.cjs` exports:

- `rng(seed)`: mulberry32.
- `app(n, edit = "")`: moved unchanged from `test/bench.cjs` (same names and bytes).
- `fixture(n, seed, { binary = true } = {})`: with `binary: false` it returns `app(n)` and ignores the seed; otherwise a `Map` of `"f" + floor(i/10) + "/m" + i + ".js"` → text as today; when `binary`, every 20th index also `"img/p" + i + ".png"` → 2,048 seeded random bytes; plus `Component-preload.js`.
- `delta(files, seed, { binary = true } = {})`: with `binary: false` it returns `app(files.size - 1, "//x")` (module 0 and the preload changed, as today's incremental); otherwise a copy with one text file (index from rng) appended `"//x" + seed` and one `.png` with its first byte flipped (when present).
- `timedRepo(repo, marks)`: wraps a `FilestoreRepository`; records `marks.firstPut` on the first `put`, `marks.finalInv` on the `inventory()` call after the first `put`.
- `runOnce({ files, base, limit, srv, full, session })`: as today's `run()` plus phase marks: `preview` = validate + inventory + plan of the reader; `inventory` = the reader's inventory alone; `upload` = first put to final inventory start; `verification` = final inventory; `total`. Skips `deploy()` when `p.upload.length === 0` (as `run()` in `src/deployment.ts` does) and reports zero writes. `writes` is the number of `put()` calls through `timedRepo` (which also tracks puts in progress as `peakWrites`), checked equal to the fake server's content writes and creations. Returns `{ phases, requests, writes, peakWrites, bytesIn, bytesOut, peak, inventory: index, lists: { upload, conflicts, unchanged, deleted }, final: next?.index }`.
- `summary(values)`: `{ median, p95 }` (nearest-rank).
- `compare(a, b)`: first differing key among `inventory`, `lists`, `final` or `undefined`.

`test/bench.test.cjs` (failing first; module missing):

- "bench: serial and parallel give the same inventory, plan and final digests (10 files, 0 ms)".
- "bench: the zero-change run plans 0 uploads and sends 0 writes".
- "bench: at limit 6 reads overlap and writes never do" (peak reads > 1, peak writes 1; FR-009).
- "bench: writes are counted by operation; the CSRF fetch and the transport check are not writes" (FR-010).
- "bench: the fixture is the same for the same seed and differs for another".
- "bench: without binary files, the incremental of 10 files at one read at a time takes 50 requests" (pins the historical count, re-measured at HEAD; one server, `runOnce` cold: a new session for the full step with `fixture(10, 1, { binary: false })` and no base, then a new session for the incremental with `delta(..., { binary: false })` and base = the full step's `final`; assert the incremental's `requests === 50`).
- "bench: the JSON report holds no password, user or URL" — runs the CLI in a child process with `--delays 0 --files 10 --trials 1 --json <tmp>` and greps the file for `srv.password`, `DEVELOPER`, `127.0.0.1`.

### Phase 3 · CLI

`test/bench.cjs`: argument parser (`node:util` `parseArgs`); positional numeric first argument = `--delays <n>`; defaults `delays [20]`, `files [10,100,500]`, `limits [1,6]`, `trials 3`, `seed 1`, `binary true` (`--no-binary` sets it false and is passed to `fixture()` and `delta()`). Prints an estimate (requests × delay × trials) before running. For each delay × files: one server per limit; per trial: cold = new session for Full, incremental and zero-change steps; warm = one session reused across trials. Output: header lines (command, extension version from `package.json` and `git rev-parse --short HEAD` ("unknown" without Git), seed, `process.version`, `os.platform()` `os.release()`, `os.cpus()[0].model`, trials, FR-005 sentence, and the fixture line: "Fixture: text modules and one binary image per 20 files; --no-binary gives the fixture of earlier results" or, with `--no-binary`, "Fixture: text modules only, as in earlier results"), then a table with columns `Files | Delay ms | Reads at once | Temp | Step | Preview ms (median/p95) | Inventory | Upload | Verification | Total | Requests | Writes | KiB in | KiB out | Peak | Peak writes`, plus `Build ms` per file count with `--build`; then a Simulation pacing table (`simPace(n)` × uploads for each file count, labelled "Simulation only"). `--json` writes `{ meta, rows }`. Exit 1 when `compare()` finds a difference between limits for the same fixture and step. `--build`: for each file count, copy `test/freestyle` to a temp dir, link `node_modules`, add `n` modules under `webapp/f*/`, time `prepare(root, "webapp")` once, report "Build (local UI5 tooling) ms".

No gated test runs the full matrix.

### Phase 4 · Failure modes at six reads

`test/parallel.test.cjs` new cases (failing first only where behaviour is missing; where it already holds, the test pins it and is recorded as a guard):

- "timeout in one read at limit 6: Network timeout, no read starts afterwards" (mock holds one path open; profile `timeout: 300`).
- "503 and 429 in one read at limit 6: the usual message, no further read".
- "a malformed listing and a child outside its folder at limit 6: Unexpected document, as at limit 1".
- "a 403 in one read at limit 6: the usual message, no further read".
- "an incomplete listing (a feed cut off mid-entry) at limit 6: Unexpected document, as at limit 1".
- "a password refused in the middle of an inventory at limit 6: no read starts after the first 401, reads in flight are awaited, the message equals limit 1's" (FR-013).
- "the same failing fixture gives the same message at limit 1 and limit 6" (loop over the failure kinds: timeout, 503, 429, 403, 401 mid-run, malformed, incomplete, outside folder).

Existing guards, kept unchanged and listed in the job's review notes as the evidence for the rest of the roadmap item: "cancel during a parallel inventory: no read starts afterwards, none is left running (mock)", "an error in one read stops the inventory with the usual message and starts no further read (mock)", "inventory and plan are identical to the sequential read for the same remote state (mock, random delays)", "import: parallel reads, progress counts 1 to N while files finish out of order (mock)", "deployment: reads run in parallel, every write is alone and is read back in full (mock)", "SA-15: once SAP refuses the password, the operation sends nothing more (mock)", "release gate: live reads ship one at a time and no setting overrides it (mock)" (all `test/parallel.test.cjs`), and "with parallel reads, a wrong password is refused once: the first request goes alone (SA-15)" (`test/session.test.cjs`).

### Phase 5 · Drift during a deployment

`src/core.ts`:

- `Journal` gains `drift?: string[]`.
- In `deploy()`, after `const end = await repo.inventory();` and the existing `ensure(...)`: `const planned = new Set(Object.keys(p.next.index)); const drift = Object.keys({ ...before, ...end }).filter((n) => !planned.has(n) && before[n] !== end[n]).sort(); if (drift.length) j.drift = drift;` (both `before` and `end` are `Index`; use `Object.hasOwn` checks for lookups).
  `src/deployment.ts`: where the verified result is logged and notified (`deployed()`), append when `j.drift?.length`: log line "SAP changed during the deployment: N files not part of it (first five names)." and the same text plus "Preview to review it." in the notification, with the existing buttons. Names pass `printable()`.

Tests (failing first), `test/core.test.cjs`:

- "deploy: a file added on SAP during the writes is reported as drift; the run is Verified".
- "deploy: a kept file changed during the writes is drift".
- "deploy: without changes there is no drift field".
- "deploy: a change to an untouched file between plan and first write still stops with Remote changed" (FR-011, pins the pre-write guard).
  `src/flow.ts`: `export function driftText(names: string[])` returns the log sentence; `deployed()` uses it. `test/flow.test.cjs`: "driftText: count and the first five names, printable".

### Phase 6 · Records

Run `node test/bench.cjs --delays 0,20,50,100 --files 10,100,500,1000 --trials 5 --json <tmp>/bench.json` once on the implementation machine; put the header and table into `TEST-RESULTS.md` under "0.4.0 benchmark (loopback mock)". `PUBLISHING.md` "Parallel reads": add step 0 "Run `node test/bench.cjs` with the release candidate and attach the table". `CHANGELOG.md` Unreleased: bench options, drift reporting.

### Every-job guardrails and acceptance commands

These apply to every phase of this job (execution plan §1, review "Engineering rules for every job" and "Verification and handoff").

- **Failing first**: each new test is run against the code before its phase and fails there for the stated reason; the red run is recorded in `factory/jobs/<job>/`.
- **Function length**: a function at 120 lines or more is not extended without a behaviour-preserving extraction commit first (golden traces byte-identical); the handoff lists `node factory/lengths.cjs 120`.
- **Boundaries**: only `src/extension.ts` imports `vscode`; editor state goes through `src/ui.ts`; nothing from the project's workspace (`js-yaml`, `@ui5/*`) is loaded into the extension host.
- **Digests**: local-file guards, build reuse and stored content compare raw SHA-256 plus byte length (`hash()`); `digest()` (CRLF-normalised) only for comparisons with SAP.
- **Messages**: reviewed user text through `ensure()`/`Shown`; SAP text through `plain()`; no raw server output, no credentials in fixtures, no telemetry.
- **Tests**: secrets from `crypto.randomUUID()` (never `"pw"`), canonical paths with `fs.realpathSync.native`, `--sync=off` kept in `test/run.cjs`.
- **Coupled files**: `CHANGELOG.md` (Unreleased) and, where affected, `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md`. After a change to `README.md`, `package.json`, `src/cts.ts` or `test/sap.test.cjs`, run `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` and refresh the patch in the same commit. Protected files (`factory/checks.sh`, `factory/config.json`, `.specify/memory/constitution.md`) are not edited; nothing is pushed, published or merged to `main`.
- **Traces**: never `UPDATE_TRACES=1` to silence a difference; `git diff test/traces/` is reviewed line by line and every changed line is justified.
- **SAP**: preview, compare, baseline adoption and health checks cause zero mutations, counted by operation (HTTP methods do not identify side effects); every mutation has explicit consent, a real `If-Match`, `corrNr` where required and a readback; never delete on SAP or release a request.
- **Evidence**: owner-reported live, loopback mock, Simulation and editor-host results stay separately labelled; a missing host or system is recorded as pending, never as passed.
- **Acceptance commands** (the review probes are kept outside the checkout, in `$PROBES`):

  ```sh
  npm run build && node --test test/bench.test.cjs test/parallel.test.cjs test/core.test.cjs test/flow.test.cjs
  bash factory/checks.sh
  node "$PROBES/review-zero-rework-gate.cjs" --assert
  node "$PROBES/review-capacity-and-protocol.cjs" --assert   # after spec 031; before it, its SA-15, SSO and /NSP/APP checks must pass
  ```

  The zero-rework gate must report 0 failures and no new hotspot warning for a function this job touched.

- **Handoff**: the roadmap's seven-part report (job and commit; outcome; files and decisions; criteria → tests → results; SAP mutations and local data; skipped checks and evidence still needed; risks and next job).

### Test Plan summary

| File                     | Test                                                                                          | Asserts                     |
| ------------------------ | --------------------------------------------------------------------------------------------- | --------------------------- |
| `test/parallel.test.cjs` | stats peak and bytes                                                                          | fake server instrumentation |
| `test/bench.test.cjs`    | parity, zero change, seed, JSON redaction                                                     | phase 2                     |
| `test/parallel.test.cjs` | timeout, 503/429, 403, malformed and incomplete listing, 401 mid-run, same message at 1 and 6 | phase 4, FR-013             |
| `test/bench.test.cjs`    | writes serial, writes counted by operation                                                    | FR-009, FR-010              |
| `test/core.test.cjs`     | drift added, kept changed, none; pre-write guard kept                                         | phase 5, FR-011             |
| `test/flow.test.cjs`     | `driftText`                                                                                   | phase 5                     |
