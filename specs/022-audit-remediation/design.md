# 022 · Remediation of the forensic audit of 0.3.3

Status: Phase 1 implemented (`67c75cf`…`710ff09`); revised after review round 1 (stages 5–9, see [review/consolidated_review_report.md](review/consolidated_review_report.md)); the owner approved implementation on 2026-12-17 · Evidence at commit `9b2501c` · Source: [audit.md](audit.md) · Rules: [constitution](../../.specify/memory/constitution.md), [AGENTS.md](../../AGENTS.md)

## Problem

An external audit of FioriOps 0.3.3 ([audit.md](audit.md)) reports security, design, performance and test-quality defects. Since it was written, the owner reports a live run on an SAP development system in which every case passed. The owner forbids publishing any SAP system detail, and directs that every concern of the audit be fixed, including those whose wording does not match the code.

This design gives each claim a verdict from the code, so the evidence stays accurate, and a separate action. It fixes everything that can be built and tested here, and lists what still needs a measurement on SAP or an owner decision.

## Goals

1. Every claim of the audit gets a verdict (confirmed, partly true, not confirmed) and an action.
2. Every Phase 1 step has a guard. A local fix gets a `node:test` case that fails on the code before the fix. The exceptions are named: structural steps (A1–A3) are guarded by golden traces that stay byte-identical plus the tests named in their row; B13 (no reproducible failure) and B14 (the fakes themselves) are guarded by the existing suites, which they make stricter.
3. The live result reaches `TEST-RESULTS.md` without any SAP system detail.

## Non-goals

- No change to the requests a deployment sends to SAP, except that a wrong password costs one failed sign-in instead of several (B12). `READ_LIMIT` stays 1; ADR options B and C stay with the owner.
- No sign-in method other than a password (owner, 2026-12-16).
- No change to the constitution without the owner.

## Constraints

The rules of [AGENTS.md](../../AGENTS.md) hold, including `bash factory/checks.sh` with its 150-line function limit after every step. The repository is public: no SAP host, client, user, package, BSP name, transport number, release, log or screenshot goes into code, tests, docs or commits.

## Terms

- **BSP**: the SAP object that holds a UI5 application's files. **ADT filestore**: the SAP service FioriOps reads and writes them through. **Transport request** (`corrNr`): the SAP change record a write in a transportable package belongs to.
- **Preview**: a read-only plan. Its **review** is the record of what it showed (local and SAP digests, target, mode); a Deploy button carries the review's id and deploys only if nothing changed (`reviewMismatch()` in `src/core.ts`).
- **Inventory**: reading every file of the BSP to digest it (`inventory()` in `src/filestore.ts`).
- **Text mode / binary mode**: SAP stores a file as a page fragment (timestamp ETag) or a MIME object (hash ETag); FioriOps guesses which from the ETag (`storedAsBinary()`).
- **Simulation**: the built-in fake SAP used for demos and tests.
- **Allowlists**: `SHOWN` in `src/extension.ts` and `message()` in `src/session.ts`, the only texts shown or logged for an error (AGENTS rule 6).
- Audit IDs (SA-07, SA-15) are those of `docs/SECURITY-AUDIT.md`; ADR options A–D are those of `docs/adr/2026-12-16-fewer-reads-per-deployment.md`.

## Verdicts and actions

Action: **A** = Phase 1 structural track, **B** = Phase 1 local fix, **Live** = needs a measurement on SAP, **Owner** = owner decision, **Kept** = no change, with reason.

| #    | Claim                                                                        | Verdict       | Evidence                                                                                                                                                           | Action           |
| ---- | ---------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| 1.1  | The project's `js-yaml` runs in the extension host                           | Confirmed     | `preloadConfig()` in `src/build.ts`. Code from the workspace runs in the process that holds the session password                                                   | B4               |
| 1.2a | `Profile.ca` is not validated and is read synchronously on every request     | Confirmed     | `fieldError()` accepts any text; `exchange()` calls `readFileSync(this.p.ca)` before the timeout is armed; a read error ends as the generic message                | B3               |
| 1.2b | A custom `ca` replaces the default roots                                     | Confirmed     | Node `tls` `ca` option. It acts as a pin, kept on purpose (see Alternatives)                                                                                       | B3 (message)     |
| 1.3a | `tsconfig.json`/`jsconfig.json` arrive with an import                        | Partly true   | They are imported. Plugin loading also needs a plugin package; import refuses `node_modules`, but one in a parent folder cannot be ruled out                       | B11              |
| 1.3b | An app deploys files its own import or pull then refuses                     | Confirmed     | `projectName()` deploys `*.config.js` and nested `webapp/manifest.json`; `refuseToolNames()` refuses the whole operation                                           | B11              |
| 1.4a | Basic authentication on every request; a new session per command             | Confirmed     | `auth:` in `exchange()`; `session()` in `src/connections.ts`                                                                                                       | Live             |
| 1.4b | Parallel reads can lock the user out                                         | Partly true   | Latent: `READ_LIMIT = 1` ships; with 6 reads in flight up to 6 failed sign-ins                                                                                     | B12              |
| 1.5a | Diagnostics redaction is case-sensitive and misses encoded forms             | Confirmed     | `scrub()` in `src/diagnostics.ts` uses `split(w)`                                                                                                                  | B5               |
| 1.5b | `SHOWN` is unanchored                                                        | Not confirmed | The pattern is one anchored group. Its real weakness: it matches a prefix, so text appended after a known start is shown                                           | A1               |
| 1.5c | Up to 200 characters of SAP's message are shown                              | Confirmed     | `adtMessage()`, under the provisional amendment of constitution principle V                                                                                        | Owner            |
| 2.1a | Transport deployment ships without a live record                             | Confirmed     | `TRANSPORT_DEPLOY = true`; the 0.3.3 change log names live tests that `TEST-RESULTS.md` does not record                                                            | B15, Owner       |
| 2.1b | Text-mode files may accept a stale `If-Match`                                | Confirmed     | The one recorded stale update of a text-mode file was accepted (0.2.0, `docs/reviews/goldfish_review_report.md` R1-04)                                             | Live             |
| 2.2  | File-by-file writes have no lock and no rollback                             | Confirmed     | `deploy()` in `src/core.ts`                                                                                                                                        | Owner (deferred) |
| 2.3  | No way to delete orphans                                                     | Confirmed     | constitution principle "never delete"; spec 008                                                                                                                    | Owner            |
| 2.4  | Storage mode guessed from the ETag format                                    | Confirmed     | `storedAsBinary()`                                                                                                                                                 | Live             |
| 2.5a | A leading `---` makes `ui5-deploy.yaml` unreadable                           | Confirmed     | `scan()` in `src/ui5deploy.ts` (logged, then ignored)                                                                                                              | B7               |
| 2.5b | Numeric character references are not decoded                                 | Confirmed     | `decode()` in `src/xml.ts`                                                                                                                                         | B6               |
| 2.6  | The busy lock blocks Show Log and History                                    | Confirmed     | command loop in `activate()`                                                                                                                                       | B2               |
| 2.7a | Simulation keeps file bodies in workspace state                              | Confirmed     | `Simulator`, `record()`                                                                                                                                            | Kept: demo only  |
| 2.7b | Deleting a connection leaves `active` and its keys                           | Confirmed     | `manage()` in `src/connections.ts`                                                                                                                                 | B8               |
| 2.7c | Un-awaited cleanup at activation causes the editor test's Delete flake       | Not confirmed | A fresh editor profile holds no handoff key; nothing is written                                                                                                    | B13 (hardening)  |
| 3.1a | A Preview and its Deploy read the whole BSP three or four times              | Confirmed     | Preview, planning of the Deploy, `deploy()` before the first write, final verification (`test/bench.cjs`: 500 files, 1667 requests for one Incremental)            | Live (ADR B/C)   |
| 3.1b | The final verification cannot be cancelled                                   | Confirmed     | by design, comment on `deploy()`                                                                                                                                   | Owner            |
| 3.2  | No keep-alive agent                                                          | Confirmed     | `exchange()`                                                                                                                                                       | Live             |
| 3.3a | `git rev-parse` has no timeout                                               | Confirmed     | `newJournal()`                                                                                                                                                     | B9               |
| 3.3b | A Deploy from a preview builds again                                         | Confirmed     | `planStage()`                                                                                                                                                      | B10              |
| 3.3c | `node --version` on every build                                              | Confirmed     | `prepare()`. One spawn beside a build of up to 180 s, and part of the build fingerprint compared by the review                                                     | Kept             |
| 4.1  | `deployment.ts` stages share one wide context                                | Partly true   | `Before`, `Planned`, `Shown` are intersections of the stages' return types                                                                                         | A2               |
| 4.2a | `prepare()` reports known errors as the generic build failure                | Confirmed     | inner `catch` of `prepare()`: "Sources or tooling changed. Preview again.", staging errors and "Invalid preload" become the generic build message, without a cause | A1 + B1          |
| 4.2b | State keys have no schema                                                    | Confirmed     | `"sel" + root` and others; no defect found that it causes                                                                                                          | Kept             |
| 4.3a | The editor fake skips `validateInput` and never calls cancellation listeners | Confirmed     | `test/vscode-fake.cjs`                                                                                                                                             | B14              |
| 4.3b | The editor test's quick pick ignores a promised item list                    | Confirmed     | `test/host.cjs`                                                                                                                                                    | B14              |
| 4.3c | The SAP fake ignores sign-in headers and serves one BSP name                 | Confirmed     | `test/fake-sap.cjs`                                                                                                                                                | B14              |
| 4.3d | Tests scan source text                                                       | Partly true   | `test/package.test.cjs` scans `run()` for handled ops, because an unknown op would start the wizard; `test/launch.test.cjs` scrapes `SHOWN`                        | A3, A1           |

Noted, no action now: lockfiles hashed up to three times, the synchronous parse of `Component-preload.js`, the double UTF-8 check in `body()`, preview buffers kept in memory and `findFiles` after each command are minor at the measured sizes (`test/bench.cjs`); Windows `Uri.path`, CSRF binding, XML namespaces and the assumed 412 of the fakes are covered by the live run, not by more fake detail.

## Phase 1

Track A first (structural, traces unchanged), then track B (local fixes). Each step is one commit; `bash factory/checks.sh` passes after each. Where a step would push a function over 150 lines (`prepare()` in `src/build.ts` is at about 147), the step extracts a helper first.

### Track A

- **A1 Typed errors.** A `Shown` error class in `src/build.ts`, beside `Cancelled`, marks a message written for the user; `ensure(ok, text)` throws it. Every message `SHOWN` matches today is thrown with `ensure()` or `new Shown()`, and nothing else; `check()` keeps throwing a plain `Error`. `shown()` in `src/extension.ts` shows a `Shown` (through `plain()`) and passes anything else to `message()`. `SHOWN`, the prefix pass-through in `prepare()` and the scrape in `test/launch.test.cjs` go. `message()` keeps its exact list for session errors. AGENTS rule 6 becomes: "throw `Shown` (`ensure()`) for a message written for the user; `message()` in `src/session.ts` lists session errors".
- **A2 Stage interfaces.** `Before`, `Planned` and `Shown` (renamed `Displayed`, freeing the name) in `src/deployment.ts` become named interfaces that list the fields each stage reads.
- **A3 Typed dispatch.** The ops of `run()` become a union type checked by `tsc` against `package.json`'s commands. An unknown op logs "Unknown command" and does nothing, instead of starting the wizard. The source scan in `test/package.test.cjs` is replaced by a test that runs every contributed command in the test editor and asserts none logs "Unknown command".

### Track B

- **B1 Build errors say what failed.** After A1 the catch of `prepare()` rethrows `Shown` and `Cancelled`; anything else becomes the generic build message with `{ cause }`. `failure()` logs the cause's class name only. Newly shown, as `Shown`: "Sources or tooling changed. Preview again.", "Invalid preload", and the staging messages "Expected regular file", "Linked build output file", "Invalid build output type".
- **B2 Show Log and History run during an operation.** They read nothing from SAP and change nothing, so they neither check nor take the lock, and skip the loop's `finally` (which would release a running operation's lock). Refresh stays locked: it would show a run's intermediate state.
- **B3 The CA file is checked once.** The `SapSession` constructor reads it synchronously, once: `statSync` must show a regular file of at most 1 MiB, and the text must contain `-----BEGIN CERTIFICATE-----`; otherwise it throws "Cannot read the CA certificate file." (added to `message()`). `exchange()` uses the stored text. `fieldError("ca")` checks the text only (an absolute path); it runs on every keystroke and touches no file. Replace semantics stay; the connection guide says the file must hold every root and intermediate certificate the server's chain needs.
- **B4 The YAML rewrite runs in a child process.** The UI5 build already runs in a child Node process; the rewrite joins it. The parent runs the same Node binary with `-` and passes a fixed script on stdin and a JSON argument `{cli, yaml, out, exclude}`; the child loads `js-yaml` through `createRequire(cli)`, writes the rewritten `ui5.yaml` to `out` and exits 0. Exit code 3 means "no application ui5.yaml", 4 means "specVersion below 2.3"; the parent maps them to the two existing messages. Timeout 30 s. `SECURITY.md` SA-07 is marked fixed (`test/dist.test.cjs` runs a real `@ui5/cli`).
- **B5 Redaction ignores case and percent-encoding.** Each secret is matched case-insensitively, as written and as `encodeURIComponent()` writes it.
- **B6 Numeric character references are decoded** (`&#NN;`, `&#xHH;`, `&#XHH;`) in the same single pass as the named ones, so `&amp;#60;` stays `&#60;`. Code points outside 0x1–0x10FFFF, surrogates, and control characters other than tab, LF and CR stay as written. Decoded names still pass the name and path guards: a listing entry that decodes to `../x` is refused there.
- **B7 A leading `---`** (alone, or followed by a comment) is accepted as the first line of `ui5-deploy.yaml` that is not a comment; a second document marker still makes the file unreadable.
- **B8 Deleting a connection** resets `active` when it names that connection and removes the global keys `pkgs<id>` and `req<id><pkg>` for each package in `pkgs<id>`. Editing a connection, which mints a new id, removes the same keys. When a package drops off the list of eight, its `req` key goes too. Workspace keys (`bsp<id><root>`) stay: they are per workspace and unread for a missing connection.
- **B9 `git rev-parse` gets a 5 s timeout.**
- **B10 A Deploy from a preview does not build again.** `Preview` keeps the review id, the built files and `verify` of the preview's `prepare()`. When the Deploy button's review id matches the stored preview for that root, planning calls `verify()` instead of `prepare()`: a failure becomes `refuse("local")` exactly as a local change does today (warning, rows, Preview Again). SAP is still read and compared through `reviewMismatch()` before any confirmation, as today; request choice and history are unchanged.
- **B11 Tool files are skipped and reported, not refused.** Import and multi-file pull leave out every name `toolName()` matches (dot names, `node_modules`, project files, `*.config.*`, nested `webapp/manifest.json`, and now `tsconfig.json` and `jsconfig.json`) and list them in the result and the log; none is written locally. A single such file has no pull button and every layer of pull refuses it, as before. Deployments leave out `tsconfig.json` and `jsconfig.json` (no use on SAP); the doc comments of `toolName()` and `projectName()` are updated.
- **B12 The first request of an operation goes alone.** `SapSession` holds further requests until its first is answered; a 401 then fails them all with "Authentication failed or expired", as today.
- **B13 Activation awaits the handoff cleanup** before the first refresh.
- **B14 Stricter fakes.** The editor fake runs `validateInput` and rejects a scripted answer it refuses; it calls cancellation listeners once when the token is cancelled. `test/host.cjs` awaits a promised item list. `serve()` in `test/fake-sap.cjs` answers 401 unless the request carries the expected Basic credentials or its session cookie, and serves any BSP name, including a namespaced one.
- **B15 The live result is recorded without detail.** One line in `TEST-RESULTS.md`: "2026-12-17, owner report: live run on an SAP development system with the cases of `docs/live-test-prompt.md`; all passed. System, release and objects are kept private by owner decision." The change log's "tested on an SAP development system" points to it. It does not satisfy constitution VI's release requirement until the owner rules (Phase 3).

## Phase 2: measurements still needed on SAP

The reported live run used `READ_LIMIT = 1` and recorded no measurements. Still needed, each without system detail: whether a stale timestamp ETag is refused (2.1b); whether ADT keeps a session by cookie (1.4a); whether `login/fails_to_user_lock` allows more than one failed sign-in per operation (1.4b); whether idle connections are closed (3.2); whether listings carry an ETag or timestamp (3.1a, ADR B/C); which listing field tells text from binary (2.4).

## Phase 3: owner decisions

| Decision                                                                                         | Recommendation                                                                                                                    |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Constitution VI asks `TEST-RESULTS.md` to name the SAP release; the owner forbids system details | Amend VI: the release may be given as a product line ("S/4HANA", "NetWeaver 7.5x") or kept private by owner decision              |
| Transport deployment stays on (2.1a)                                                             | Keep on: the owner reports the live run passed                                                                                    |
| Constitution V amendment (1.5c)                                                                  | Confirm it, with the 200-character bound and `plain()`                                                                            |
| Orphan deletion (2.3)                                                                            | A separate command, confirmed per file and sent with `If-Match`, never part of a deployment; needs an amendment of "never delete" |
| Cancellable final verification (3.1b)                                                            | Allow it; result "Uploaded, not verified": each file was read back, the final full read was cancelled                             |
| Atomic deployment through `ABAP_REPOSITORY_SRV` (2.2)                                            | Deferred: a different product path                                                                                                |

## Alternatives considered

- **CA (B3):** merging with the public roots would make chains through public CAs work, but would widen trust for users who pin a private root. Kept: replace, with a clear message.
- **YAML (B4):** passing the exclusions without `js-yaml` would need a YAML writer here; `src/ui5deploy.ts` only reads, and `ui5.yaml` can hold anything. Chosen: a child process, script on stdin, no temporary script file.
- **Deploy from a preview (B10):** also skipping the planning read of SAP would save one inventory, but a change on SAP would then be found after a transport request was created and history written. Left to the ADR B/C decision.
- **Tool files (B11):** refusing `tsconfig.json` like the other tool files would make more applications un-importable. Chosen: skip and report all of them.
- **Typed errors (A1):** making every `check()` shown would expose about 150 internal messages never reviewed for the user. Chosen: an explicit `ensure()` for the reviewed set.

## Risks and mitigations

| Risk                                | Mitigation                                                                                                                                      |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| A1 changes which messages are shown | The converted set is exactly the messages `SHOWN` matches; a test checks every `ensure()`/`Shown` literal in `src/` against the removed pattern |
| A2/A3 change behaviour              | Golden traces stay byte-identical; done before any trace-changing step                                                                          |
| B10 deploys a stale build           | `verify()` compares sources and build inputs with the preview's; SAP is still compared before confirmation                                      |
| B12 delays reads                    | Only the first request of an operation waits: one round trip                                                                                    |
| B11 hides a file the user expected  | Every skipped name is listed in the result and the log                                                                                          |

## Detailed Implementation Plan

C = create, M = modify. Tests are `node:test` cases unless marked.

| Step | Files                                                                                                                                           | Guard or failing-first test                                                                                                                                                                                           |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1   | M `src/build.ts`, every module throwing a message `SHOWN` matches, `src/extension.ts`, `AGENTS.md`, `test/launch.test.cjs`, `test/sap.test.cjs` | traces unchanged; new test in `test/launch.test.cjs`: every `ensure(`/`new Shown(` literal in `out/` matches the old pattern; `shown(Error("Session expired x"))` gives the generic text                              |
| A2   | M `src/deployment.ts`                                                                                                                           | traces unchanged; `tsc`                                                                                                                                                                                               |
| A3   | M `src/extension.ts`, `test/package.test.cjs`, `test/commands.test.cjs`                                                                         | traces unchanged; new test in `test/commands.test.cjs` runs every `contributes.commands` entry and finds no "Unknown command"                                                                                         |
| B1   | M `src/build.ts`, `src/extension.ts`                                                                                                            | `test/dist.test.cjs`: a project whose preload lacks `<id>/Component` gives "Invalid preload" (today: the generic text)                                                                                                |
| B2   | M `src/extension.ts`                                                                                                                            | `test/commands.test.cjs`: while a preview waits at its target pick, `fdm.logs` runs without the busy warning and a second `fdm.preview` still gets it                                                                 |
| B3   | M `src/session.ts`, `src/connections.ts`, `USER-GUIDE.md`                                                                                       | `test/session.test.cjs`: a directory, a 2 MiB file and a non-PEM file give the new message; deleting the PEM after construction leaves requests working (read once)                                                   |
| B4   | M `src/build.ts`, `SECURITY.md`                                                                                                                 | `test/dist.test.cjs`: after a build with excludes, `require.cache` holds no `js-yaml`; existing exclusion tests stay green                                                                                            |
| B5   | M `src/diagnostics.ts`                                                                                                                          | `test/filestore.test.cjs`: secret `DevUser` redacts `devuser`; `dev@user` redacts `dev%40user`                                                                                                                        |
| B6   | M `src/xml.ts`; C `test/xml.test.cjs`                                                                                                           | `&#38;`, `&#x2F;`, `&#X2f;` decode; `&#0;`, `&#xD800;`, `&#x110000;`, `&amp;#60;` stay as specified; `test/filestore.test.cjs`: a listing entry `..&#x2F;x` is refused                                                |
| B7   | M `src/ui5deploy.ts`, `test/ui5deploy.test.cjs` (line 289's assertion is reversed on purpose)                                                   | leading `---` and `--- # c` read; `good + "---\n" + good` still fails                                                                                                                                                 |
| B8   | M `src/connections.ts`, `src/deployment.ts`                                                                                                     | `test/connections.test.cjs` or the existing connection suite: after Delete and after Edit, `active`, `pkgs<id>` and its `req` keys are gone, another connection's stay; a ninth package removes the dropped `req` key |
| B9   | M `src/deployment.ts`                                                                                                                           | test with a `git` on `PATH` that sleeps 30 s: the journal is created within 10 s                                                                                                                                      |
| B10  | M `src/deployment.ts`, `src/flow.ts`                                                                                                            | `test/commands.test.cjs`: Deploy from a preview calls `prepare()` once in total (test-mode counter on the `api`); `staleAfter("local")` and every SAP-change stale test stay green with goldens unchanged             |
| B11  | M `src/names.ts`, `src/importer.ts`, `src/pull.ts`, `src/build.ts`                                                                              | `test/importer.test.cjs` (or the suite holding import tests): import of a BSP with `tsconfig.json` and `model/app.config.js` succeeds, skips and lists both; single-file pull of one is refused                       |
| B12  | M `src/session.ts`                                                                                                                              | `test/session.test.cjs`: with `READ_LIMIT` raised in the test to 6 and a 401 on the first request, the server sees exactly one request                                                                                |
| B13  | M `src/extension.ts`                                                                                                                            | existing suites                                                                                                                                                                                                       |
| B14  | M `test/vscode-fake.cjs`, `test/host.cjs`, `test/fake-sap.cjs`; tests over a namespaced BSP                                                     | existing suites stricter; new namespaced-BSP test                                                                                                                                                                     |
| B15  | M `TEST-RESULTS.md`, `CHANGELOG.md`                                                                                                             | none (records)                                                                                                                                                                                                        |

After the steps: `CHANGELOG.md` (Unreleased), `SECURITY.md`, `ARCHITECTURE.md`, and a goldfish review of the code diff (the EGM review procedure of the same repository, applied to code).

## As built

- A1: `Shown` lives in `src/names.ts` (no dependencies), re-exported with `ensure()` from `src/build.ts`. The shown set was checked by running the suite with `check()` reporting any plain error that the removed list matched, plus a static scan; the test compares with the old list in that run, not in the suite.
- A2: the stage inputs are `Pick`s of the stage types (`PlanIn` … `StoppedIn`), found with `tsc`; the stage type `Shown` became `Displayed`.
- A3: the table is `dispatch()` in `src/extension.ts`; `DEPLOY_OPS` in `src/flow.ts`.
- B1: tested through `buildFailure()` and through `verify()` and the link check throwing `Shown`; no project produced "Invalid preload" deterministically. `failure()` logs a cause without a known message by its code or class name.
- B9: the two `git` calls also run at once, so the wait is at most 5 s.
- B10: a failed `verify()` builds again, so a local edit is refused by the unchanged review check.
- B12: tested with six parallel reads against a server that answers 401; a password that becomes invalid in the middle of an operation can still fail the reads in progress (`SECURITY.md`).
- B14: the SAP fake checks Basic credentials only (it issues no session cookie).

### Code review of Phase 1

A goldfish review of `git diff 9b2501c..HEAD -- src test` found no blocker. Fixed afterwards:

- A pull from a row now clears the kept build with the review (`forgetPreview`), as everywhere else.
- A BSP of tool files only is refused as having no files, not imported as an empty folder.
- The child process of the ui5.yaml rewrite ignores a broken stdin pipe.
- Two doc comments moved back to their functions.

Left as they are, with the reason: the rewrite cannot be cancelled during its 30 s limit (it runs before the build and is short); its failures keep the generic text (as before); `Shown` keeps the name `Error` (tests and logs read `Error: …`).
