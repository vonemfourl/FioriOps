# Feature Specification: Assurance follow-up of spec 021

**Feature Branch**: `036-assurance-follow-up`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4, roadmap release 0.4.0, job 040-C: finish the assurance work of spec 021 (phases E and F): recheck connection deletion in the editor host with repeated isolated profiles instead of trusting one green run; obtain an independent review of the write path, import and pull, cookie scope, message handling and snapshot policy; take the owner decisions on constitution principles V and VI, the experimental transport gate and cancellation during the final verification (a cancelled final verification stays unverified); interview the teams that the user-name-and-password sign-in and the proxy limits exclude, and use spec 016 to choose one sign-in method.

## User Scenarios & Testing

### User Story 1 - The Delete flake is shown gone, or caught with evidence (Priority: P1)

The host test (`test/host.cjs`) once saw a deleted connection come back (CI runs 49895136548 and 49902242623); `--sync=off` was added to `test/run.cjs` and later runs passed. One green run does not show the cause is gone. After this feature `npm run host -- --repeat 10` runs the host test ten times, each in a new user-data folder with `--sync=off`, and prints one line per run plus a summary. Around each connection Add and Delete the host test records the sequence of observed states (connection count in the API, in global state, after the command returns, and after the stored value has settled) without names, URLs or secrets, and prints it when an assertion fails. CI runs the repeat as a separate job on demand.

**Why this priority**: The roadmap names this the first assurance item; a flaky delete of a saved connection undermines trust in every other result.

**Independent Test**: `node test/run.cjs --repeat 2` with `CODE_BIN` set runs twice and prints two result lines; `test/run.test.cjs` checks the argument parsing and the per-run folder logic without an editor.

**Acceptance Scenarios**:

1. **Given** `--repeat 10`, **When** the runner starts, **Then** it starts ten editor processes one after another, each with its own new `--user-data-dir` under the OS temp folder and `--sync=off`, and exits 1 when any run fails.
2. **Given** a run in which a deleted connection is listed again, **Then** the failure output contains the recorded transitions, for example `add: api 1, stored 1 | delete: api 0, stored 0 | settle 500 ms: api 1, stored 1`, and no connection name, URL or password.
3. **Given** the host test, **When** Delete returns, **Then** the test waits until global state reports the deletion (polling every 50 ms, at most 2 s) before asserting, and asserts again after a further 500 ms.
4. **Given** ten green runs on the owner's machine and in CI, **Then** `TEST-RESULTS.md` records "host test: 10 of 10 runs passed" with date, editor version and OS; until then it records the item as pending.

---

### User Story 2 - A cancelled final verification stays unverified (Priority: P1)

Today the final verification of a deployment (the last full read of the BSP in `deploy()`, `src/core.ts`) cannot be cancelled: the "Verifying ZAPP on SAP" progress has no Cancel. Spec 022 (finding 3.1b) recommends allowing it with the result "Uploaded, not verified". With the owner's approval (Open Decision D3), the verification progress offers Cancel. A cancel stops the final read between two requests; the history entry's result is **Unverified**; the message says "Uploaded, not verified: every file was read back after its upload, but the final check of ZAPP was cancelled. Run Continue Deployment to verify." The baseline is not advanced. Changes to Deploy shows "Uploaded, not verified" with Continue Deployment, as after a cancel. Continue Deployment then plans, finds every file on SAP as planned, and goes through the existing retry path that adopts SAP's files as the baseline (`adopt()`, which asks "Use the files on ZAPP as the baseline?" as today); on Continue the Unverified history entry becomes Verified. Nothing is uploaded.

**Why this priority**: A long final read on a large BSP cannot be stopped today; when it can, it must never be reported as Verified.

**Independent Test**: `test/core.test.cjs` with a `Simulator` subclass whose final `inventory()` honours the cancel; `test/live.test.cjs` against the loopback SAP with a delay per answer, so the final read spans several requests and the fake editor's cancel of the "Verifying" progress lands between them. (The plain `Simulator` answers the final inventory at once and ignores the cancel, so a Simulation command test cannot produce Unverified.)

**Acceptance Scenarios**:

1. **Given** all uploads done and the final inventory running, **When** Cancel is chosen, **Then** no further read starts, the journal result is `Unverified`, and the baseline is unchanged.
2. **Given** an Unverified entry, **Then** Changes to Deploy shows "Uploaded, not verified" with Continue Deployment, Applications shows "last deployment unverified · Retry", and History shows the entry with a warning icon.
3. **Given** Continue Deployment after Unverified and SAP unchanged, **When** the baseline question is answered Continue, **Then** zero files are uploaded, the baseline is saved and the same history entry's result is Verified.
4. **Given** Continue Deployment after Unverified and a file changed on SAP since, **Then** the usual conflict rules apply and nothing is overwritten without confirmation.
5. **Given** a cancel during uploads (not verification), **Then** behaviour is unchanged (Cancelled, between two files).

---

### User Story 3 - An independent reviewer gets a defined scope (Priority: P2)

The owner hands a reviewer `docs/reviews/independent-review-scope.md`. It names the areas (SAP write path, import and pull, cookie scope, message handling, the snapshot and storage policy), the files of each, the guarantees to test (constitution III to V, the path guards, `plain()`, bounded replies), what is out of scope (SAP-side authorisation design, the live system), how to report (a private channel named in `SECURITY.md`; never a public issue with system details) and the open owner decisions the reviewer should not assume resolved. Findings come back into `docs/SECURITY-AUDIT.md` as new SA items with verdicts, as spec 006 did.

**Why this priority**: The review itself is outside the repository; a precise scope makes it comparable with the audit of 0.3.3.

**Independent Test**: `test/package.test.cjs` asserts that the scope document names every file listed in its areas and that each exists.

**Acceptance Scenarios**:

1. **Given** the scope document, **Then** each area lists its files, and each listed file exists in `src/`.
2. **Given** the scope document, **Then** it names automatic deletion and transport release as excluded behaviours the reviewer should confirm absent.

---

### User Story 4 - The first enterprise sign-in method is chosen from interviews (Priority: P3)

The owner interviews developers whose teams cannot use FioriOps because SAP needs SSO, client certificates, or a proxy the extension does not support. `docs/research/sign-in-interviews.md` gives the questions, the consent text, and an anonymised summary table (team size band, sign-in method required, proxy type, would adopt yes/no). No names, companies or hosts are recorded. After at least five interviews the owner picks one method of spec 016; spec 016 gets a "Decision" section naming it and the approved test environment. The prototype is then built under spec 016, behind its own provider, with cancellation, expiry and re-authentication tests; nothing in this spec claims support for a method.

**Why this priority**: It decides the next large investment but changes no code now.

**Independent Test**: The document exists with the sections named in FR-009; `test/package.test.cjs` checks the headings.

**Acceptance Scenarios**:

1. **Given** the interview guide, **Then** it contains the consent text, the question list and the summary table with the anonymised columns only.
2. **Given** a filled summary, **Then** `test/evidence.test.cjs` (spec 034) passes over it.

### Edge Cases

- **No desktop editor here**: the repeat runner needs `CODE_BIN`; in this container the runs are pending and recorded as such, never as passed.
- **A repeat run hangs**: each run has a 10-minute timeout; a timed-out run counts as failed with "timeout".
- **Cancel exactly when the final read finishes**: the inventory resolved; the result is Verified (the cancel came too late to stop anything).
- **Unverified entries of older versions**: none exist; old entries keep their results.
- **A stale Continue Deployment of an Unverified run** (a newer run on the same target was verified since): refused by spec 024's superseded check; the Unverified entry is not changed.
- **The owner has not decided D3**: Phase 2 is not started; the final verification stays uncancellable and User Story 2, FR-005, FR-006 and FR-010 wait.
- **Settle wait exceeds 2 s**: the assertion fails with the transitions printed; that is the evidence the flake still exists.

## Requirements

### Functional Requirements

- **FR-001**: `test/run.cjs` MUST accept `--repeat N` (1 to 50, default 1) and start N sequential editor runs, each with a new user-data folder and `--sync=off`, a 10-minute timeout each, and print `run i/N: pass|fail|timeout` and a summary; exit 1 on any failure.
- **FR-002**: `test/host.cjs` MUST record connection-count transitions (API and stored) around Add and Delete, wait for the stored value to settle, assert twice, and print the transitions on failure, without names, URLs or secrets. Every existing assertion of `test/host.cjs` MUST stay as it is: the transitions are added to the failure messages, and no assertion is removed, weakened or made conditional.
- **FR-003**: The extension's test API (returned by `activate()` in `ExtensionMode.Test` only) MUST expose `stored()` returning the number of saved connections in global state.
- **FR-004**: `.github/workflows/ci.yml` MUST gain a `host-repeat` job that runs `npm run host -- --repeat 10` under `xvfb-run` on `workflow_dispatch` only.
- **FR-005** (Open Decision D3 = allow): The final verification MUST honour a cancel between reads; the result is `Unverified`; the baseline is not advanced; the message of User Story 2 is shown.
- **FR-006**: `Unverified` MUST be treated as unresolved everywhere a result other than `Verified` is (Continue Deployment offered, Applications "last deployment unverified · Retry", History warning icon), and a Continue Deployment that adopts SAP's files MUST turn that entry into Verified.
- **FR-007**: `docs/reviews/independent-review-scope.md` MUST define areas, files, guarantees, exclusions, reporting channel and open decisions.
- **FR-008**: Owner decisions MUST be recorded as ADRs when taken; until then `PUBLISHING.md` lists them as open with the recommendation.
- **FR-009**: `docs/research/sign-in-interviews.md` MUST contain: purpose, consent text, questions, anonymised summary table, decision rule (at least five interviews; the method most often required that an approved environment exists for).
- **FR-010**: Every Continue Deployment action created for an Unverified run (the Changes to Deploy row and the notification button) MUST carry `journal: <Entry.id>` next to `root`, as spec 024 requires for every retry action. `adopt()` MUST turn into Verified only the entry that the action's `journal` names, and only while that entry is Unverified and not superseded (spec 024's rules); without a `journal` it falls back to the newest entry of that root and target, as before spec 024.
- **FR-011**: The unsupported sign-in configurations MUST stay documented until spec 016 ships a method: single sign-on, client certificates and proxies (`README.md` requirements line, `TROUBLESHOOTING.md` sign-in rows). The interview guide links them, and nothing in this spec claims support for a method or for a mock-only prototype.
- **FR-012**: The repeat runner MUST keep `--sync=off` and a fresh `--user-data-dir` in the launch arguments of every run; `test/run.test.cjs` pins both.

## Success Criteria

- **SC-001**: Ten consecutive isolated host runs pass on the owner's machine and in the CI repeat job, recorded in `TEST-RESULTS.md`; or a failing run's transitions are recorded and a fix is specified.
- **SC-002**: A cancelled final verification never produces a Verified entry (tests in the core and live suites).
- **SC-003**: The review scope and interview guide pass `test/package.test.cjs` and `test/evidence.test.cjs`.
- **SC-004**: `bash factory/checks.sh` passes after every phase.

## Assumptions

- The owner has a desktop VS Code for `CODE_BIN`; CI's `host` job already downloads one under `xvfb-run`.
- The `Ui.progress` adapter passes a working cancellation token for a `cancellable: true` progress, as it does for the upload progress today.
- An independent reviewer and interviewees are found by the owner; this spec only prepares the material.

## Problem Statement

Spec 021 phases E and F are open: the editor-host Delete flake was mitigated but not proven gone; no independent review of the security-relevant code has happened since the 0.3.3 audit; four owner decisions (V, VI, the experimental transport gate, cancellable final verification) are recommended in spec 022 but not taken; and the sign-in limits that exclude enterprise teams have no evidence base for choosing what to build.

## Goals & Non-Goals

**Goals**: repeatable host evidence; a defined review scope; the cancel-during-verification behaviour implemented for the recommended decision; an interview kit that leads to one spec 016 method.

**Non-Goals**:

- Building any sign-in method (spec 016, after the interviews).
- Performing the review or the interviews (owner and reviewer).
- Changing protected files (`.specify/memory/constitution.md`, `factory/checks.sh`, `factory/config.json`); principle amendments are ADRs the owner writes.
- Deletion on SAP or transport release (excluded).

## Proposed Architecture

```text
test/run.cjs        parseRepeat(argv) ; loop runTests(...) with fresh user-data-dir ; summary
test/run-args.cjs   pure argument parsing and folder naming (tested without an editor)
test/host.cjs       transitions recorder around add/delete ; settle wait ; api.stored()
src/extension.ts    test API: stored()
src/core.ts         deploy(..., isCancelled, verifyCancelled) ; final inventory honours verifyCancelled -> Unverified
src/deployment.ts   record(): verification progress cancellable, flag passed to deploy(); unverified(); adopt() resolves Unverified
src/extension.ts    History icon for Unverified; api() extraction
docs/reviews/independent-review-scope.md, docs/research/sign-in-interviews.md
```

## Alternatives Considered

1. **Trust the green CI runs since `--sync=off`.** Rejected: two failures in about ten runs means a green streak of a few runs is weak evidence; the roadmap asks for repeated isolated runs.
2. **Run the repeats in parallel.** Rejected: parallel editors compete for the display and CPU and add a new source of flakiness; sequential runs isolate the cause.
3. **Cancel the final verification as "Cancelled".** Rejected: Cancelled today means "stopped between two files, the rest not uploaded"; after the last upload that is false, and Continue Deployment's text would mislead.
4. **Keep the final verification uncancellable** (Open Decision D3 option b). Valid; the spec then drops User Story 2 and FR-005/006.
5. **Prototype a sign-in method before interviews.** Rejected: spec 016 orders certificates, SSO and BTP OAuth by assumption; building the wrong one first costs more than five interviews.

## Risks & Mitigations

- **Repeat job cost**: ten editor runs take about ten minutes. Mitigation: manual trigger only.
- **Transition records leak data**: only counts and step names are recorded; the test asserts that the printed text contains neither the test password nor the URL.
- **Unverified misread as failure**: the message says what was done and what to do; History distinguishes it.
- **`record()` is 107 lines**: the change adds about eight lines; still under the 120-line threshold that would require an extraction first.
- **`activate()` is 139 lines**: the test API gains one line; phase 0 extracts the returned API object first.

## Open Decisions

- **D1. Constitution V amendment (spec 022, 1.5c).** Options: confirm the provisional 1.0.1 amendment (SAP's refusal text may be shown after `plain()`, 200 characters) (recommended), or revert to allowlist-only. Owner ADR; no code change either way in this spec.
- **D2. Constitution VI (release naming).** Shared with spec 034 D1; recommended: allow a product line or "kept private by owner decision".
- **D3. Cancellable final verification (spec 022, 3.1b).** (a) Allow, result Unverified (recommended, implemented in phase 2); (b) keep it uncancellable.
- **D4. Experimental transport gate.** Keep transport deployment on and labelled experimental until spec 034's transport cases pass (recommended, the ADR of 2026-12-16 stands); or close it with `close-transport-gate.patch`. No code change in this spec.
- **D5. Interview channel.** Recommended: the owner's existing contacts and the repository's Discussions page with a consent text; no tracking, no recordings.

## Source Traceability

Sources: **Review** = the 0.3.4 code review and development plan to 1.0 (job 040-C, engineering rules, verification and handoff); **Plan** = the zero-rework execution plan (§1 guardrails, §2 job 035-B pinning rules, §4 module map for 0.4.0); **Scripts** = the additional review test scripts (Script 7 for every job). Status: Covered, Fixed (added or completed in this revision), Departs (with the reason), N/A.

| Source                            | Item                                                                                                                             | Spec ref                                            | Status  | Note                                                                                                                                                                                                                        |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review 040-C                      | Recheck connection deletion with repeated isolated profiles in `test/host.cjs` after the Settings Sync and promised-list changes | US1, FR-001, FR-004                                 | Covered |                                                                                                                                                                                                                             |
| Plan §4 (0.4.0)                   | 10 or more consecutive isolated host runs, not one green CI run                                                                  | US1 scenario 1 and 4, SC-001                        | Covered | Pending here: no desktop editor (edge case)                                                                                                                                                                                 |
| Review 040-C                      | Capture sanitised state transitions and await persistence                                                                        | FR-002, FR-003, US1 scenarios 2 and 3               | Covered |                                                                                                                                                                                                                             |
| Review 040-C                      | Preserve failure assertions                                                                                                      | FR-002                                              | Fixed   | Draft did not say the existing assertions stay                                                                                                                                                                              |
| Review 040-C                      | A single green host run is insufficient to establish the cause                                                                   | US1, Alternatives 1                                 | Covered |                                                                                                                                                                                                                             |
| Plan §1.2 rule 6                  | `--sync=off` stays in the runner                                                                                                 | FR-012, `test/run.test.cjs`                         | Fixed   | Pinned per run                                                                                                                                                                                                              |
| Review 040-C                      | Independent review of write handling, import and pull, cookie scope, message handling and snapshot policy                        | US3, FR-007, Phase 3                                | Covered | Performed by the owner's reviewer                                                                                                                                                                                           |
| Review 040-C                      | Resolve principles V and VI, the experimental transport gate and cancellation during final verification by owner decision        | D1 to D4, FR-008                                    | Covered |                                                                                                                                                                                                                             |
| Review 040-C                      | A cancelled final verification remains unverified                                                                                | US2, FR-005, FR-006, SC-002                         | Covered |                                                                                                                                                                                                                             |
| Review 040-C                      | Owner decision before implementation of the cancellable verification                                                             | Phase 2 gate, edge case                             | Fixed   | Draft implemented D3 = allow before the decision                                                                                                                                                                            |
| Review 040-C                      | Exclude automatic deletion and transport release                                                                                 | US3 scenario 2, Non-Goals                           | Covered |                                                                                                                                                                                                                             |
| Review 040-C                      | Interview teams excluded by user name and password sign-in and by proxy limits                                                   | US4, FR-009                                         | Covered |                                                                                                                                                                                                                             |
| Review 040-C                      | Use spec 016 to prioritise one sign-in method backed by an approved environment                                                  | US4, FR-009 decision rule                           | Covered |                                                                                                                                                                                                                             |
| Review 040-C                      | Prototype behind an isolated provider; protect credentials; test cancellation, expiry and reauthentication                       | US4, Non-Goals                                      | Departs | The method is chosen from the interviews (FR-009); building one before the choice is Alternative 5. The prototype and its tests belong to spec 016 once its Decision section exists                                         |
| Review 040-C                      | Document unsupported configurations; never promise support from a mock-only implementation                                       | FR-011, package test                                | Fixed   | Already in `README.md` and `TROUBLESHOOTING.md`; now pinned                                                                                                                                                                 |
| Plan §2 (035-B)                   | Every Continue Deployment action carries `journal: j.id`; stale or superseded actions are refused                                | FR-010, Phase 2, commands test                      | Fixed   | Draft passed `{ label, root }` and adopted the newest entry                                                                                                                                                                 |
| Review engineering rules          | A failed verification stays unresolved until reconciled                                                                          | FR-006                                              | Covered | Re-verify after spec 026: Unverified ranks as an unresolved deployment in the shared status model                                                                                                                           |
| Plan §1.2 rule 6                  | Random test secrets                                                                                                              | Phase 2 live test (`crypto.randomUUID()`)           | Fixed   | Draft used `"secret"`                                                                                                                                                                                                       |
| Plan §1.1                         | `activate()` 139 lines: extraction before adding the test API field                                                              | Phase 0                                             | Covered | `record()` is 107 lines at HEAD (checked)                                                                                                                                                                                   |
| Plan §1.2 rule 4                  | Protected files untouched; principle amendments are owner ADRs                                                                   | Non-Goals, D1, D2                                   | Covered |                                                                                                                                                                                                                             |
| Review 10/10 table                | Actionable failures: operation, safe target, known effects, uncertain work and next action                                       | US2 message (`unverifiedText`)                      | Covered | Names what was done (uploaded, read back), what is uncertain (final check) and the next action (Continue Deployment)                                                                                                        |
| Plan §1, Review engineering rules | Every-job rules                                                                                                                  | Detailed Implementation Plan › Every-job guardrails | Fixed   |                                                                                                                                                                                                                             |
| Scripts, Script 7                 | `review-zero-rework-gate.cjs --assert` passes; `activate` must not gain lines, its hotspot warning goes away or stays as it is   | Every-job guardrails, Phase 0                       | Fixed   | Applying `close-transport-gate.patch` (D4 option b) does not trip the gate's "switched off" check, which reads `README.md`, `USER-GUIDE.md` and `SECURITY.md` only; the patch's README line says "Transports: switched off" |
| Scripts 1 to 6                    | No probe targets 040-C                                                                                                           | —                                                   | N/A     |                                                                                                                                                                                                                             |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `test/run-args.cjs`, `test/run.test.cjs`
- `docs/reviews/independent-review-scope.md`
- `docs/research/sign-in-interviews.md`

Modified:

- `test/run.cjs`, `test/host.cjs`
- `.github/workflows/ci.yml` (new `host-repeat` job)
- `src/extension.ts` (phase 0 extraction of the test API object; test API `stored()`; History label and icon)
- `src/core.ts` (`deploy()` final verification cancel)
- `src/deployment.ts` (`record()` verification progress and catch, new `unverified()`, `adopt()` and its `AdoptIn` type)
- `test/core.test.cjs`, `test/live.test.cjs`, `test/commands.test.cjs`, `test/package.test.cjs`
- `test/vscode-fake.cjs` (cancel of a progress chosen by title)
- `TEST-RESULTS.md` (host repeat section, pending until runs exist), `PUBLISHING.md` (open owner decisions D1 to D4), `USER-GUIDE.md` (Unverified result), `TROUBLESHOOTING.md` ("Uploaded, not verified"), `CHANGELOG.md` (Unreleased)

Not touched: `.specify/memory/constitution.md`, `factory/checks.sh`, `factory/config.json`, `specs/016-enterprise-sign-in/spec.md` (its Decision section is added after the interviews, by the owner's choice).

### Phase 0 · Extraction

`src/extension.ts`: move the object returned at the end of `activate()` (`{ views, refresh: refresh(), ...(ctx.extensionMode === v.ExtensionMode.Test ? { inject, profiles, history, edits: edits.settled } : {}) }`) into `function api(ctx, views, refresh, edits, profiles, history)` returning the same object; `activate()` ends with `return api(...)`. Gate green, traces identical. Commit.

### Phase 1 · Host repeat runner and transitions

`test/run-args.cjs`: `parseRepeat(argv: string[]): number` (accepts `--repeat N` or `--repeat=N`; integer 1..50; else throws `Error("--repeat takes 1 to 50")`); `userDir(i: number): string` = `fs.mkdtempSync(path.join(os.tmpdir(), "fdm-host-" + i + "-"))`.
`test/run.cjs`: keep the `CODE_BIN` check; `const n = parseRepeat(process.argv.slice(2))`; for `i` in 1..n sequentially: `runTests({ ..., launchArgs: ["--user-data-dir=" + userDir(i), "--disable-extensions", "--disable-gpu", "--disable-telemetry", "--sync=off", path.resolve("test")] })` raced against a 600,000 ms timer; print `run i/n: pass|fail|timeout`; remove the user-data folder after each run (`fs.rmSync(..., { recursive: true, force: true })`); at the end print `host: P of N runs passed` and set `process.exitCode = 1` when P < N. `package.json` script `host` stays `node test/run.cjs` (arguments pass through `npm run host -- --repeat 10`).

`src/extension.ts`: the test API object built by `api()` (inside the `ExtensionMode.Test` branch) gains `stored: () => (ctx.globalState.get("connections") as unknown[] | undefined)?.length ?? 0`. It reads `ctx.globalState` itself, not through `profiles()`, so the host test compares the stored value with what the views use.

`test/host.cjs`:

- `const steps = []; const note = (step) => steps.push(step + ": api " + api.profiles().length + ", stored " + api.stored());`
- After `exec("add", ...)`: `note("add")`. After each `exec("manage", 0, "Delete", "Continue")`: `note("delete")`; `await settle(() => api.stored() === 0, steps)` where `settle` is a new top-level helper of `test/host.cjs` (polls every 50 ms, at most 40 times, then `assert.ok(ok(), steps.join(" | "))`; the `until` inside `localEdit()` stays as it is); `await new Promise((r) => setTimeout(r, 500))`; `note("settle 500 ms")`; `assert.equal(api.profiles().length, 0, steps.join(" | "))` and `assert.equal(api.stored(), 0, steps.join(" | "))`.
- Assert `!steps.join("").includes(pass)` and `!steps.join("").includes("example.invalid")`.

`.github/workflows/ci.yml`: job `host-repeat` with `if: github.event_name == 'workflow_dispatch'`, same steps as `host`, last step `xvfb-run -a npm run host -- --repeat 10`; add `workflow_dispatch:` to `on:`.

Tests, `test/run.test.cjs` (failing first): "parseRepeat: default 1, both spellings, bounds 1..50, rejects other values"; "userDir: a new folder per run under the temp folder"; "launch arguments: every run keeps --sync=off and its own --user-data-dir" (FR-012; `run-args.cjs` exports `launchArgs(dir)`, which `run.cjs` uses).

Records: `TEST-RESULTS.md` gets "Host test, repeated (spec 036)": pending here (no desktop editor); the owner's and the CI job's results are added when they exist.

### Phase 2 · Cancellable final verification (D3 = allow)

Starts only after the owner records D3 in an ADR under `docs/adr/` (FR-008). With D3 = (b), this phase is dropped and the spec ends after phases 1 and 3.

`src/core.ts`:

- `export class Unverified extends Error { constructor() { super("Unverified"); } }` (not a `Cancelled`, so existing `instanceof Cancelled` branches do not catch it).
- `export const unverifiedText = (bsp: string) => "Uploaded, not verified: every file was read back after its upload, but the final check of " + bsp + " was cancelled. Run Continue Deployment to verify.";`
- `deploy()` gains a last parameter `verifyCancelled: IsCancelled = () => false`.
- Replace `const end = await repo.inventory();` with `const end = await repo.inventory(verifyCancelled).catch(async (e) => { if (!(e instanceof Cancelled)) throw e; j.result = "Unverified"; await save(); throw new Unverified(); });`.
- The comment on `deploy()` ("Not asked during the final verification") becomes "The final verification asks verifyCancelled between reads."

`src/deployment.ts`:

- `record()`: `let stopVerify = false;` before the first `ui.progress`; pass `() => stopVerify` as the new last argument of `deploy(...)`. The verification progress becomes `{ title: ..., cancellable: true }` with task `(_, token) => { token.onCancellationRequested(() => (stopVerify = true)); return running; }`. The existing `catch (e) { if (!(e instanceof Cancelled)) throw e; stopped(x, j, where); }` becomes `catch (e) { if (e instanceof Unverified) return unverified(x, j, where); if (!(e instanceof Cancelled)) throw e; stopped(x, j, where); }` (the `finally` keeps `j.end`, the save and the "Result:" log line).
- New `function unverified(x: StoppedIn, j: Entry, where: string)` next to `stopped()`: `counts.delete(root)` (Applications then shows "last deployment unverified · Retry" through its existing rule for results other than Verified); `replace(x.c, undefined)`; `ui.changes([{ label: "Uploaded, not verified", description: "continue to verify · nothing left to upload", icon: "warning", command: "fdm.retry", args: [{ label: "", root, journal: j.id }] }])`; `ui.log(unverifiedText(bsp))`; `ui.notify("warn", unverifiedText(bsp), { label: "Continue Deployment", command: "fdm.retry", arg: { label: "", root, journal: j.id } }, { label: "Show Changes", command: "fdm2.focus" })`.
- `adopt()`: `AdoptIn` gains `op`, `target` and `journal?: string` (the `journal` of the retry argument, FR-010). After `await state.update("src" + k, source);`, when `op === "retry"`: read `history(x.c)`; take the entry whose `id === journal` when `journal` is given (spec 024 has already refused a stale or superseded one), else the newest entry with `root === x.root` and `key(e.target) === key(target)`; when its result is `Unverified`, set `result = "Verified"` and `end = new Date().toISOString()`, save the history and `ui.log("Verified by Continue Deployment.")`. Entries with other results are unchanged (a Cancelled run completed by adoption keeps today's behaviour).

`src/extension.ts` `showRows()`: History rows map `Unverified` to icon `warning` (before the `"error"` fallback of the icon chain) and the Applications status keeps its generic rule (no change).

`test/vscode-fake.cjs` `withProgress`: when `cancel.title` (a `RegExp`) matches `o.title`, the token's `isCancellationRequested` is true from the start and each `onCancellationRequested(f)` calls `f` on the next microtask; `cancel.after` keeps working as today.

Tests (failing first):

- `test/core.test.cjs` "deploy: a cancel during the final verification records Unverified and keeps the files" — `Simulator` subclass whose `inventory(isCancelled)` throws `Cancelled` when `isCancelled?.()` is true; `verifyCancelled = () => true`; assert `Unverified` thrown, `j.result === "Unverified"`, `completed` equals `upload`.
- `test/core.test.cjs` "deploy: a cancel during uploads is still Cancelled between two files" (pins the old path with the new parameter present).
- `test/live.test.cjs` "live: Cancel during verification gives Unverified; Continue Deployment verifies without uploading" — `const pass = crypto.randomUUID(); serve(t, undefined, { password: pass, delay: 30 })`, Full of the fixture to `$TMP`, `ed.cancel.title = /^Verifying/`; assert `history[0].result === "Unverified"`, the warning text, the "Uploaded, not verified" row; then `ed.cancel.title = undefined`, `fdm.retry` answered with `Continue` at the baseline question; assert no `PUT`/`POST` to the filestore in `srv.seen` after the first run, `history.length === 1` and `history[0].result === "Verified"`.
- `test/commands.test.cjs` "History lists an Unverified entry with the warning icon" — seeds a history entry with result `Unverified` in workspace state and checks `ed.views[3]` (History) row icon.
- `test/commands.test.cjs` "the Unverified row and notification carry the run's journal ID; a stale one is refused" — asserts `args` `[{ label: "", root, journal: history[0].id }]`; after a later verified run on the same target, the old notification's argument opens no dialog and changes no entry (FR-010, with spec 024).

### Phase 3 · Review scope and interview guide

`docs/reviews/independent-review-scope.md` sections: "Purpose", "Areas" (table: area, files, guarantees): SAP write path — `src/core.ts`, `src/sap.ts`, `src/filestore.ts`, `src/session.ts`, `src/cts.ts`; import and pull — `src/importer.ts`, `src/importflow.ts`, `src/pull.ts`, `src/rowcommands.ts`; cookie scope — `src/cookies.ts`, `src/session.ts`; message handling — `src/names.ts`, `src/session.ts` (`message()`), `src/build.ts` (`ensure()`), `src/extension.ts` (adapter guard); snapshot and storage policy — `src/build.ts` (`snapshot()`, `stage()`), and `src/content.ts` once spec 039 exists. "Excluded behaviours to confirm absent" (deletion on SAP, transport release). "Out of scope" (SAP authorisation design, live systems). "Open owner decisions" (D1 to D4 of this spec). "Reporting" (private channel per `SECURITY.md`; findings as SA items in `docs/SECURITY-AUDIT.md`).
`docs/research/sign-in-interviews.md` sections: "Purpose", "Consent", "Questions" (current sign-in method required; proxy in use; who administers it; would a client certificate, browser SSO or BTP OAuth work; what blocks adoption today; team size band 1–5/6–20/21+), "Summary table" (columns: interview number, team size band, required method, proxy type, would adopt), "Decision rule", "What is never recorded" (names, companies, hosts, systems).

`test/package.test.cjs` new tests: "the independent review scope names existing files" (parse backticked `src/*.ts` paths from the document; each exists, except `src/content.ts`, which is allowed to be missing until spec 039); "the sign-in interview guide has its sections"; "unsupported sign-in configurations stay documented" (FR-011: `README.md` names single sign-on and client certificates as unsupported, `TROUBLESHOOTING.md` has the SSO and proxy rows).

`PUBLISHING.md`: open owner decisions list gains D1 to D4 with the recommendations. `USER-GUIDE.md` and `TROUBLESHOOTING.md`: "Uploaded, not verified". `CHANGELOG.md` Unreleased.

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
  npm run build && node --test test/run.test.cjs test/core.test.cjs test/live.test.cjs test/commands.test.cjs test/package.test.cjs
  bash factory/checks.sh
  node "$PROBES/review-zero-rework-gate.cjs" --assert
  CODE_BIN=<desktop editor> npm run host -- --repeat 10   # owner and CI job only; pending here
  ```

  The zero-rework gate must report 0 failures and no new hotspot warning for a function this job touched.

- **Handoff**: the roadmap's seven-part report (job and commit; outcome; files and decisions; criteria → tests → results; SAP mutations and local data; skipped checks and evidence still needed; risks and next job).

### Test Plan summary

| File                          | Test                                                                               | Asserts                               |
| ----------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------- |
| `test/run.test.cjs`           | `parseRepeat`, `userDir`, `launchArgs`                                             | phase 1 parsing and isolation, FR-012 |
| `test/host.cjs` (editor only) | transitions, settle wait, no secrets in output                                     | phase 1, run by `npm run host`        |
| `test/core.test.cjs`          | cancel in verification → Unverified; cancel in uploads unchanged                   | phase 2                               |
| `test/live.test.cjs`          | Unverified then Continue verifies                                                  | phase 2                               |
| `test/commands.test.cjs`      | History icon for Unverified; journal ID on the Unverified actions                  | phase 2, FR-010                       |
| `test/package.test.cjs`       | review scope files exist; interview guide sections; unsupported sign-in documented | phase 3, FR-011                       |
