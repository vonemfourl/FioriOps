# Feature Specification: First-run experience tests

**Feature Branch**: `048-first-run-ux-test`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4, roadmap release 0.9.0, job 090-B ("Test the experience"). Depends on spec 047 (offline playground). Today the first-run path is tested only indirectly: `test/commands.test.cjs` runs commands in the fake editor of `test/vscode-fake.cjs` against Simulation with a prepared project, and `test/host.cjs` (only with `CODE_BIN`, `npm run host`) checks activation, four providers, command registration, history and wizard dismissal in a development host, not the packaged VSIX.

## Problem Statement

The roadmap's 0.9.0 exit evidence is "first verified simulated deployment in under two minutes" for a new user with nothing installed but the editor. No test today proves that the packaged extension, in a clean profile, offline, without a project CLI, gets there without touching the network or SecretStorage, that a cancelled first step leaves no state behind, that every status is readable without colour or icon, or how long real new users take. Some of these can be automated in this repository; others (screen readers, observed sessions) need people and a desktop, and must be planned so that their results are recorded honestly.

## Goals

- Automated, in `npm test`: clean-profile first-run tests in the fake editor with network, SecretStorage and process tripwires, covering the demo, its errors, reset, empty workspaces and first-run cancellation.
- Automated, in `npm test`: a text-equivalence check that every status shown in a tree row or notification is carried by words, not only by an icon, and that no colour is hard-coded.
- Automated with `CODE_BIN`: a packaged-VSIX run in a clean, offline profile that times the demo to its first Verified result; run locally by the owner and as a CI job beside the existing `host` job of `.github/workflows/ci.yml` (which already downloads stable VS Code and runs under `xvfb-run`).
- Manual, by the owner: a screen-reader, high-contrast, narrow-sidebar and keyboard-only checklist, and observed sessions with new users under a written protocol; aggregated results recorded in `TEST-RESULTS.md`.

## Non-Goals

- Telemetry or any data collection inside the extension.
- Changing the demo's content (spec 047) except where a test here finds a defect.
- Claiming accessibility conformance to a standard.

## User Scenarios & Testing

### User Story 1 - The first run is offline and leaves nothing behind (Priority: P1)

**Independent Test**: `test/firstrun.test.cjs` in the fake editor with fresh `globalState` and `workspaceState`, no connections, tripwires installed before `load()`.

**Acceptance Scenarios**:

1. **Given** a clean profile and an empty workspace (no folder), **When** the extension activates and the views refresh, **Then** zero network calls, zero SecretStorage calls, zero child processes, and no key is written to either state except the ones `activate()` writes today (none; asserted as an empty key list).
2. **Given** **Try the Interactive Demo**, then preview, deploy, the guided edit, Deploy Changed Files, an unguided edit (refused), **Demo: Reset the Sample**, **Then** across all of it: zero network calls, zero SecretStorage calls, no process other than `git`.
3. **Given** each question of the first preview in a normal project (system, source, package, BSP) dismissed in turn, **Then** no error notification appears, no `sel<root>` is written for a dismissal before the target is complete (re-verify after spec 026, which moves this write), and no history entry exists.
4. **Given** an empty workspace, **When** Preview Deployment runs, **Then** the warning "Open a local project with webapp/manifest.json." appears and nothing else.

---

### User Story 2 - Every status has words (Priority: P1)

**Acceptance Scenarios**:

1. **Given** the rows of Applications, Changes to Deploy (preview, cancelled run, cannot-deploy report, local edit, readiness of spec 041), History and Transports (spec 046, when landed), **Then** every row whose icon is a status icon (`pass`, `pass-filled`, `error`, `warning`, `debug-continue`, `circle-outline`, the icons used in `src/` today, plus any status icon added by specs 041–046) states its status in words in its label or description (FR-003).
2. **Given** `src/`, **Then** no hex colour and no `ThemeColor` is used (status is never colour-only).
3. **Given** every command bound to a key (spec 042), **Then** it is also in the Command Palette.

---

### User Story 3 - The packaged VSIX in a clean profile reaches Verified quickly (Priority: P2)

With `CODE_BIN` set, `npm run firstrun` builds the VSIX, installs it into a new extensions folder, starts the editor with a new user-data folder, Settings Sync off, a proxy setting that points at a closed local port (so any network attempt fails visibly), and runs the demo flow through the editor's own command API with scripted answers. It prints the elapsed time from the moment the empty window shows the Applications Welcome view (the extension activated in the empty folder) to the Verified history entry (roadmap measure: "from opening the clean Welcome view"), the time from the demo command alone, the number of questions, and the tripwire counts.

**Acceptance Scenarios**:

1. **Given** the run, **Then** it ends Verified with zero network attempts and zero SecretStorage calls, and the elapsed machine time is printed (target: under 120 s including the editor start; this is machine time, not a user measure).
2. **Given** no `CODE_BIN`, **Then** the script exits with the existing message "Set CODE_BIN …" and code 1, as `npm run host` does, and the release's "First run" row in `TEST-RESULTS.md` says "packaged host: pending (no editor available)" rather than a time.

---

### User Story 4 - People try it (Priority: P3)

The owner follows `docs/ux-study.md`: recruits five or more developers new to FioriOps, obtains consent, gives the same written task ("Deploy the demo application, change its title, deploy the change"), does not coach, and records per session: time from opening the Welcome view to the first Verified result, completion of each tutorial step, number of prompts answered, confusion points (free text, no names), and, separately, asks actual pilot users (developers who used FioriOps on their own project, not only the demo) the single yes/no question "Would you recommend FioriOps to a colleague?". Results are aggregated in `TEST-RESULTS.md`: for the timed task median, p90, completion rate, n, dates, cohort; for the recommend question numerator, denominator, response rate (answers / people asked), cohort and dates (roadmap target above 90%, never claimed from a small sample); raw notes stay outside the repository.

**Acceptance Scenarios**:

1. **Given** fewer than five sessions, **Then** `TEST-RESULTS.md` states the number and makes no rate claim.
2. **Given** the manual accessibility checklist (screen reader on one OS, high contrast, 200-pixel sidebar, keyboard only), **Then** each item is recorded as passed, failed with a note, or not run.

### Edge Cases

- A test machine without `git`: the tripwire allows `git` but does not require it.
- Windows CI: the fake-editor tests run on Windows runners as all of `npm test`; paths use `fs.realpathSync.native`.
- A defect found by User Story 2 in existing rows: fixed by putting the status word first in that row's description, with the golden traces that show the row updated in the same commit (each listed in the commit message).
- The proxy blackhole in User Story 3 relies on the editor honouring `http.proxy`; extension code that bypasses it is still recorded by the in-process tripwire (FR-006), which counts only calls from the FioriOps folder.

## Requirements

### Functional Requirements

- **FR-001**: `test/firstrun.test.cjs` MUST install tripwires before `load()`: wrappers around `https.request`, `http.request`, `net.connect`, `tls.connect` that record and throw; around `ctx.secrets.get/store/delete` that record; around `child_process.execFile`, `execFileSync`, `spawn` that record the command and throw for anything but `git`. Each test restores the originals in `after`.
- **FR-002**: User Story 1's four scenarios MUST be tests.
- **FR-003**: `test/a11y.test.cjs` MUST build rows with the exported row builders (`planRows`, `cancelRows`, `unfitReport`, `localRows`, `readinessRow` when present, `historyGroups`/`listRows` when present) over fixtures, and the Applications and History rows by running `showRows()` through the fake editor, then assert for each row with a status icon that `label + " " + description` contains, case-insensitive, one entry of a status-word list kept in the test. The list starts with the texts rows use today: `Up to date`, `changed on SAP`, `Cannot deploy`, `problem`, `nothing was sent`, `First deployment`, `last deployment`, `Verified`, `Cancelled`, `Interrupted`, `In progress`, `conflict`; specs 041–046 add `Pass`, `Fail`, `Warning`, `Unknown`, `Not applicable`, `restore stopped`, `confirmed`, `missing`, `partial`. `pass-filled` on a connection row (active connection) is exempt: the row's description already says `active` (re-check in Phase 2).
- **FR-004**: `test/a11y.test.cjs` MUST assert no match of `/#[0-9a-fA-F]{3,8}\b|ThemeColor/` in `src/*.ts`.
- **FR-005**: `test/run-firstrun.cjs` (script `firstrun` in `package.json`) MUST: `npm run package`; create temp `extensions`, `user-data` and `demo-root` folders; run `CODE_BIN --extensions-dir <e> --install-extension <vsix>`; write `<u>/User/settings.json` as `{"http.proxy": "http://127.0.0.1:9", "http.proxyStrictSSL": true, "security.workspace.trust.enabled": false}`; run `@vscode/test-electron` `runTests` with `extensionDevelopmentPath` = `test/firstrun-host`, `extensionTestsPath` = `test/firstrun-host/run.cjs`, `launchArgs` = [`<empty workspace folder>`, `--extensions-dir=<e>`, `--user-data-dir=<u>`, `--disable-telemetry`, `--sync=off`]. The window opens on an empty folder created by the script, so no workspace folder is added during the run (adding the first folder would restart the extension host and end `run.cjs`). Workspace trust is switched off by setting because a test cannot answer the trust dialog; the trust prompt is measured in the manual checklist and the sessions (User Story 4).
- **FR-006**: `test/firstrun-host/run.cjs` MUST: install tripwires that record (never throw) calls of `https.request`, `http.request`, `net.connect`, `tls.connect`, `globalThis.fetch`, `child_process.execFile`/`spawn` whose `new Error().stack` contains the installed FioriOps extension folder (built-in extensions share the host and must not be counted or broken); activate `keivi.fioriops`; through the extension's test API (`inject`), set scripted answers and an `openFolder` recorder that returns the demo path without opening a window; run `fdm.playground`, then run the demo flow with `{ root: <recorded demo path> }` as the argument (the registration loop already passes `arg` when `arg.root` is set); poll `api.history()` until Verified (timeout 300 s); print `elapsed`, `questions`, `network`, `secrets`, `spawn` (non-`git`) as one JSON line; exit 1 when any count is not zero or the run is not Verified. SecretStorage calls are counted by wrapping `ctx.secrets` through the test API.
- **FR-007**: `docs/ux-study.md` MUST contain the protocol of User Story 4: consent text, task text, measures, what is recorded and where, what is published, and the accessibility checklist.
- **FR-008**: `TEST-RESULTS.md` MUST gain a "First run" section with the automated results of each release candidate and, when run, the manual results, each labelled by kind (fake editor, packaged host, people).
- **FR-009**: Every warning or error message shown in the User Story 1 scenarios (empty workspace, unguided edit, reset outside the demo, dismissed questions) MUST name what to do next; `test/firstrun.test.cjs` asserts each recorded message contains one of a fixed list of next-action phrases kept in the test ("Open", "Preview again", "reset the demo", "use your own project", "Add SAP Connection") (roadmap measure "Actionable failures 100%").
- **FR-010**: `test/firstrun-host/run.cjs` MUST take `t0` when the extension activates in the empty folder (the Welcome view is what the window shows then) and print `elapsed` (t0 → Verified) and `fromDemo` (demo command → Verified).

### Key Entities

- **Tripwire record**: `{ network: string[]; secrets: string[]; spawn: string[] }`.
- **Session record** (outside the repository): time to Verified, steps completed, prompts, confusion notes, recommend yes/no.

## Success Criteria

- **SC-001**: Zero network, zero SecretStorage and zero non-`git` process calls across User Story 1 in `npm test`.
- **SC-002**: 100% of status rows in the fixtures pass the words rule.
- **SC-003**: The packaged run prints a JSON line with `network: 0`, `secrets: 0` and an elapsed time; its value is recorded in `TEST-RESULTS.md` labelled "machine time, packaged host".
- **SC-004**: Published session results always carry n, dates and cohort; the recommend result always carries numerator, denominator, response rate, cohort and dates.
- **SC-005**: 100% of the first-run messages of User Story 1 carry a next action (FR-009).

## Proposed Architecture

Test-only additions; no change to `src/` unless User Story 2 finds a defect.

```text
npm test ─► test/firstrun.test.cjs (fake editor + tripwires)  ─► US1
         └► test/a11y.test.cjs (row builders + static scan)    ─► US2
CODE_BIN ─► npm run firstrun ─► package VSIX ─► install into temp extensions dir
                              └► test-electron: firstrun-host/run.cjs (tripwires, demo flow, timing)
owner    ─► docs/ux-study.md protocol ─► aggregated results in TEST-RESULTS.md
```

## Alternatives Considered

- **Measure first-run time inside the extension.** Rejected: no analytics (roadmap "How to measure": no background analytics).
- **Run the packaged test only on the owner's desktop.** Rejected: the `host` job of `.github/workflows/ci.yml` already downloads stable VS Code as an explicit step and runs `npm run host` under `xvfb-run`; a `firstrun` job with the same steps catches regressions on every push. The local script keeps the `test/run.cjs` rule of never downloading an editor itself.
- **Answer the trust prompt in the packaged run.** Rejected: test automation cannot answer the dialog; trust is switched off by setting in the run (FR-005) and the prompt is observed in the manual sessions, so the machine time excludes it and says so.
- **Automate screen-reader checks.** Rejected: no reliable automation of a real screen reader in this setup; the checklist is manual and recorded as such.

## Risks & Mitigations

- **Tripwires miss a path** (for example `fetch` or `undici`): FR-001 also wraps `globalThis.fetch` when present.
- **Packaged run differs from a user's editor**: recorded as machine time with the editor version.
- **The trust prompt cannot be automated.** The packaged run switches trust off by setting (FR-005), so it measures machine time without the prompt; the prompt is covered by the manual checklist and the sessions.
- **Tripwires break built-in extensions.** They only record, and only calls from the FioriOps folder (FR-006).

## Open Decisions

1. **Minimum number of observed sessions** before publishing a completion rate. Options: 5, 8, 12. Recommended default: 5, with n always shown.
2. **Who runs sessions** (owner only, or volunteers following the protocol). Recommended default: owner only until the protocol was used once.

## Assumptions

- Spec 047 has landed (`fdm.playground`, the demo and its tripwires' expectations).
- Specs 041, 046 may have landed; FR-003 includes their row builders when they exist (re-verify after specs 041 and 046).
- `@vscode/test-electron` is already a dev dependency (used by `test/run.cjs`).

## Source Traceability

Sources: **Roadmap** = owner's review and plan to 1.0 (`FioriOps.md`, job 090-B and the sections that apply to every job); **Exec plan** = zero-rework execution plan (guardrails §1, release table §4); **Probes** = additional review test scripts (Script 7 and the per-job command sequence). Status: **Covered** (already in this spec), **Fixed** (added by the source audit; the new item is named), **Departs** (deliberate, with the reason). Nothing is left open.

| Source                                   | Item                                                                                                                                                                                                                                                                                                                                                 | Spec ref                                                                                     | Status  | Note                                                                                                                                                   |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Roadmap · 090-B                          | Run the packaged extension in a clean profile, offline, with no project CLI                                                                                                                                                                                                                                                                          | US3; FR-005, FR-006                                                                          | Covered |                                                                                                                                                        |
| Roadmap · 090-B                          | Assert zero network and SecretStorage access in the tutorial, including errors and reset                                                                                                                                                                                                                                                             | US1.2; FR-001; SC-001                                                                        | Covered |                                                                                                                                                        |
| Roadmap · 090-B                          | Test empty workspaces                                                                                                                                                                                                                                                                                                                                | US1.1, US1.4                                                                                 | Covered |                                                                                                                                                        |
| Roadmap · 090-B                          | Keyboard navigation                                                                                                                                                                                                                                                                                                                                  | US2.3 (key binding in palette); US4.2 manual checklist                                       | Covered |                                                                                                                                                        |
| Roadmap · 090-B                          | Screen readers, high contrast, narrow sidebars                                                                                                                                                                                                                                                                                                       | US4.2 manual checklist; FR-007                                                               | Covered | Manual by the owner; recorded as passed, failed or not run                                                                                             |
| Roadmap · 090-B                          | First-run cancellation                                                                                                                                                                                                                                                                                                                               | US1.3                                                                                        | Covered |                                                                                                                                                        |
| Roadmap · 090-B                          | Observe new users without coaching                                                                                                                                                                                                                                                                                                                   | US4; FR-007                                                                                  | Covered |                                                                                                                                                        |
| Roadmap · 090-B                          | Record time to first verified simulated run, completion, prompts and confusion points                                                                                                                                                                                                                                                                | US4; FR-008                                                                                  | Covered |                                                                                                                                                        |
| Roadmap · 090-B                          | Keep text equivalents for all colours and icons                                                                                                                                                                                                                                                                                                      | US2; FR-003, FR-004; SC-002                                                                  | Covered |                                                                                                                                                        |
| Roadmap · How to measure a 10/10 product | First simulated deployment under 120 s from opening the clean Welcome view; publish median, p90 and completion rate                                                                                                                                                                                                                                  | US3; FR-010; US4 aggregation                                                                 | Fixed   | Packaged run now times from the Welcome view, not only from the demo command                                                                           |
| Roadmap · How to measure a 10/10 product | Would recommend above 90%: actual pilot users, same yes/no question; numerator, denominator, cohort, response rate, dates; no broad claim from a small sample                                                                                                                                                                                        | US4; SC-004; Open Decision 1                                                                 | Fixed   | Pilot users, numerator, denominator and response rate added                                                                                            |
| Roadmap · How to measure a 10/10 product | Collect usability evidence locally or through voluntary studies; no background analytics                                                                                                                                                                                                                                                             | Non-Goals; Alternatives (no in-extension measurement)                                        | Covered |                                                                                                                                                        |
| Exec plan §4 · 0.9.0                     | Under 120 s in a clean offline profile with no Node.js, no `@ui5/cli`, no network and zero SecretStorage calls                                                                                                                                                                                                                                       | US3; FR-006 tripwires (no spawn except `git`)                                                | Covered | Absence of a system Node.js is not simulated; the spawn tripwire proves none is started                                                                |
| Roadmap · Engineering rules              | Read constitution, ADRs, `specs/README.md`, `factory/README.md`, `factory/config.json`; one worktree job at a time; intake, build, gate, review and decision under `factory/jobs/<job>/`; UI and security reviews routed; three-round limit; short commits; unreleased changelog                                                                     | Acceptance gate steps 5, 8                                                                   | Fixed   | Gate section added                                                                                                                                     |
| Roadmap · Engineering rules              | `vscode` only in `src/extension.ts`; interactions through `src/ui.ts`; decisions in the headless engine tested against `out/*.js` with `node:test`; no runtime npm dependency; existing `fdm.*` commands, workspace trust, source and build modes and settings stay compatible                                                                       | Test-only; `src/extension.ts` test API change only in `ExtensionMode.Test` (Phase 3 step 3)  | Covered |                                                                                                                                                        |
| Roadmap · Engineering rules              | SecretStorage only; HTTPS, certificate, origin and path checks, bounded reads, CSRF, safe file names; `Shown`/`ensure()` for reviewed messages, `message()`/`plain()` for session and SAP text; no raw server text, arbitrary URLs, credential-bearing fixtures or telemetry                                                                         | Tripwires record secret and network use; no telemetry (Non-Goals)                            | Covered |                                                                                                                                                        |
| Roadmap · Engineering rules              | Preview, compare, baseline adoption and health checks cause zero SAP mutations; mutations counted by operation; explicit consent per mutation; never delete on SAP, release, deploy on save, silently switch target or blindly retry an ambiguous write                                                                                              | Simulation only; no SAP request in any first-run test                                        | Covered |                                                                                                                                                        |
| Roadmap · Engineering rules              | Real ETags, conditional creation, `corrNr`, per-file readback, final inventory, write-ahead journal; never wildcard `If-Match`; a failed verification stays unresolved; build, diff and snapshot logic agree about what was compared                                                                                                                 | Not applicable: no SAP write path changed                                                    | Covered |                                                                                                                                                        |
| Roadmap · Engineering rules              | Exclude AI chat, generated commit messages, standalone apps, dashboards duplicating native views, unrelated platform expansion; spec 008 out                                                                                                                                                                                                         | Non-Goals; scope                                                                             | Covered | Nothing of the kind is added                                                                                                                           |
| Roadmap · Verification and handoff       | `npm ci --ignore-scripts`, `npm run build`, focused `node --test`, `bash factory/checks.sh`; golden traces reviewed line by line, never overwritten to turn a test green; packaged behaviour with `npm run package`, `npx vsce ls --no-dependencies`, clean profile; missing host or system recorded as pending; loopback never replaces a live pass | Acceptance gate steps 2, 6, 7                                                                | Fixed   | Gate section added                                                                                                                                     |
| Roadmap · Verification and handoff       | Seven-line handoff report; definition of done (reproducible behaviour, every write explained, unverified results identified, safe recovery)                                                                                                                                                                                                          | Acceptance gate step 8                                                                       | Fixed   | Gate section added                                                                                                                                     |
| Roadmap · Verification table             | Editor and local safety: packaged playground and accessibility checks                                                                                                                                                                                                                                                                                | `test/firstrun.test.cjs`, `test/a11y.test.cjs`, `test/firstrun-host/run.cjs`                 | Covered |                                                                                                                                                        |
| Exec plan §1.1, §5 rule 1                | Function-length headroom: extract first (traces byte-identical) before adding lines to a function of 120 lines or more (`planStage` 150, `chooseApp` 142, `prepare` 140, `activate` 139, `chooseRequest` 125, `planRows` 130); target ≤ 120                                                                                                          | Acceptance gate step 1; Phase 3 step 3 (test API in `activate()`)                            | Fixed   | The `inject` change sits in the existing Test-mode object; if `activate()` (139) would grow, the test API object is first extracted into `testApi(cx)` |
| Exec plan §1.2 rule 1 (SA-07)            | Never `require()` a workspace package (`js-yaml`, `@ui5/*`) in the extension host; project inspection only in a bounded child process                                                                                                                                                                                                                | No project package is loaded by this job                                                     | Covered |                                                                                                                                                        |
| Exec plan §1.2 rule 2                    | Raw SHA-256 plus byte length for local-change guards, build reuse and snapshot integrity; CRLF-normalised `digest()` only for SAP text comparison                                                                                                                                                                                                    | Not applicable                                                                               | Covered |                                                                                                                                                        |
| Exec plan §1.2 rule 3                    | Coupled files: `CHANGELOG.md` (Unreleased), `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md`; `close-transport-gate.patch` checked in the same commit whenever `README.md`, `package.json`, `src/cts.ts` or `test/sap.test.cjs` changes                                                         | Acceptance gate step 4; FR-007, FR-008; CHANGELOG line                                       | Fixed   | Patch check widened from README-only to all four files                                                                                                 |
| Exec plan §1.2 rule 4                    | Protected files (`factory/checks.sh`, `factory/config.json`, `.specify/memory/constitution.md`) unchanged without an owner decision and ADR; no push, publish or merge to `main`                                                                                                                                                                     | Acceptance gate step 5                                                                       | Fixed   |                                                                                                                                                        |
| Exec plan §1.2 rule 5                    | `Shown` only for reviewed messages with validated or `printable()`/`plain()` values; `check()` for invariants; no raw `error.message` in `Shown`                                                                                                                                                                                                     | Requirements (message texts); Acceptance gate step 6 (Script 7)                              | Covered |                                                                                                                                                        |
| Exec plan §1.2 rule 6                    | Test secrets from `crypto.randomUUID()`; canonical paths with `fs.realpathSync.native`; `--sync=off` kept in `test/run.cjs`                                                                                                                                                                                                                          | Acceptance gate step 3                                                                       | Fixed   |                                                                                                                                                        |
| Exec plan §1.2 rule 7                    | Failing-first test recorded red before `src/` changes; never `UPDATE_TRACES=1` to silence a diff; `git diff test/traces/` read line by line                                                                                                                                                                                                          | Test Plan (failing first); Acceptance gate step 2                                            | Covered |                                                                                                                                                        |
| Exec plan §1.2 rule 8                    | Owner-reported DEV, loopback mock, Simulation and release-qualified evidence kept apart in prose, tables and labels                                                                                                                                                                                                                                  | FR-008 (results labelled by kind: fake editor, packaged host, people); SC-003 (machine time) | Covered |                                                                                                                                                        |
| Exec plan §4 · 0.9.0                     | Offline zero-CLI playground verified in a clean profile                                                                                                                                                                                                                                                                                              | US1, US3                                                                                     | Covered |                                                                                                                                                        |
| Probes · Script 7                        | `review-zero-rework-gate.cjs --assert` passes: zero runtime dependencies, no function over 150 lines (no function of this job's diff in the 135–150 warning band), `vscode` import boundary, `plain()` sanitisation, no raw `e.message` in `Shown`, patch applies, test hygiene, R8 documentation honesty                                            | Acceptance gate step 6                                                                       | Fixed   | Acceptance criterion for this job                                                                                                                      |
| Probes · per-job sequence                | Run `bash factory/checks.sh`, then the meta-gate, then job probes with `--assert`; probes stay outside tracked commits (`$PROBES`, for example `${TMPDIR:-/tmp}/fdm-probes/`) until promoted into `test/*.test.cjs`                                                                                                                                  | Acceptance gate step 6                                                                       | Fixed   | No job-specific probe exists for 090-B; regression gates: `review-build-isolation.cjs` and `review-status-handoff.cjs` with `--assert`                 |
| Roadmap · How to measure a 10/10 product | Actionable failures 100%: every tested failure names the failed operation, safe target, known effects, uncertain work and a next action                                                                                                                                                                                                              | FR-009; SC-005; test "every first-run message says what to do next"                          | Fixed   |                                                                                                                                                        |
| Roadmap · Proposed release order         | 0.9.0 exit: first verified simulated deployment in under two minutes                                                                                                                                                                                                                                                                                 | US3 (machine time); US4 (people, median and p90)                                             | Covered |                                                                                                                                                        |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `test/firstrun.test.cjs`
- `test/a11y.test.cjs`
- `test/run-firstrun.cjs`
- `test/firstrun-host/package.json`, `test/firstrun-host/run.cjs`
- `docs/ux-study.md`

Modified:

- `package.json` (script `"firstrun": "node test/run-firstrun.cjs"`)
- `.github/workflows/ci.yml` (job `firstrun`: a copy of the `host` job's steps ending in `xvfb-run -a npm run firstrun` in place of `npm run host`; `npm run package` inside the script needs no secret)
- `TEST-RESULTS.md` ("First run" section)
- `src/extension.ts` (test API: `inject` also accepts `openFolder` override in `ExtensionMode.Test`; no behaviour change outside tests)
- Any `src/*.ts` row builder and the golden traces showing its rows, only if Phase 2 finds a status shown by icon alone (listed in the commit)
- `CHANGELOG.md` (one line: "First-run tests"), `specs/README.md` not touched

`.vscodeignore` unchanged: `test/` and `docs/ux-study.md` are not shipped (the allowlist does not name them).

### Phase 1 — Fake-editor first run

1. `test/firstrun.test.cjs`: helper `tripwires()` per FR-001 returning `{ record, restore }`; tests per User Story 1 using `editor(ws)` and `load(ed)` from `test/vscode-fake.cjs`, an empty workspace (`fs.mkdtempSync`, no folders) and the demo flow of spec 047's test (the five-line demo flow is copied into this file, not imported from `test/playground.test.cjs`, so the two test files stay independent).
2. Scenario 3: for each index `i` of the four questions, a fresh editor, push `i` real answers then `undefined`; assert `ed.messages` has no `error` level entry, `history` empty, and the workspace state keys after the run (compare with spec 026's committed-selection rule; until 026 lands, assert only no history and no error).
3. Run; fix any finding in `src/` with a failing test first.

### Phase 2 — Words for every status

1. `test/a11y.test.cjs` per FR-003/FR-004. For Applications and History rows, drive `fdm.preview`, a cancel (spec 004 flow as in `test/commands.test.cjs` "cancel"), and a Verified deploy; read `ed.rows("fdm0")`, `ed.rows("fdm3")`.
2. Run. For each failure: if the row's text already states its status in other words, add those words to the list (and note it in the commit); otherwise add a status word to the row's description in the producing function and update the golden traces that show that row, reviewing each changed line.

### Phase 3 — Packaged host run

1. `test/firstrun-host/package.json`: `{ "name": "fdm-firstrun-host", "publisher": "test", "version": "0.0.0", "engines": { "vscode": "^1.96.0" } }` (no `main`, no contributions, never shipped; `run.cjs` is only the tests entry).
2. `test/run-firstrun.cjs`: FR-005, including the user `settings.json` and the empty workspace folder.
3. `src/extension.ts`: in the Test-mode API, `inject` gains an optional `openFolder` override used by `editorUi().openFolder` (spec 047) when set, and the API exposes a `secrets` counter (calls of `ctx.secrets.get/store/delete`) for FR-006.
4. `test/firstrun-host/run.cjs`: per FR-006 and FR-010; `t0` when `keivi.fioriops` has activated in the empty folder; `tDemo` before `fdm.playground`.
5. Add the CI job `firstrun` (scope list). Run once on a desktop with `CODE_BIN` (owner) as well; record both in `TEST-RESULTS.md`, labelled "packaged host, CI (xvfb)" and "packaged host, desktop".

### Phase 4 — Study protocol

1. `docs/ux-study.md`: consent text (voluntary, no recording of screen or voice unless separately agreed, no names in notes), task text, measures (User Story 4), accessibility checklist (User Story 4 scenario 2), aggregation rules (SC-004), storage of raw notes outside the repository (like `docs/live-test-prompt.md` results).
2. `TEST-RESULTS.md` "First run" section with an empty table (columns: date, kind, version, n, median, p90, completion, recommend yes / asked / response rate, cohort, notes) and the rule "no row without a run"; a packaged run that could not happen is a row with result "pending".
3. `bash factory/checks.sh`.

### Test Plan (failing first where a behaviour is asserted)

`test/firstrun.test.cjs`:

- "activation in a clean profile sends nothing and stores nothing" (US1.1).
- "the demo end to end is offline and uses no secret" (US1.2).
- "dismissing each first question leaves no error and no history" (US1.3), four sub-cases.
- "an empty workspace explains what to open" (US1.4).
- "every first-run message says what to do next" (FR-009, SC-005): collects `ed.messages` of all scenarios above and checks each warning and error.

`test/a11y.test.cjs`:

- "status rows carry words": per row source in FR-003.
- "no colour is hard-coded".
- "every key binding has a palette command": each `contributes.keybindings[].command` is not hidden by `commandPalette` `when: "false"`.

`test/firstrun-host/run.cjs` (`CODE_BIN`: CI job `firstrun` and the owner's desktop): prints the JSON line; asserts `network === 0 && secrets === 0` and history Verified, exit code 1 otherwise.

### Acceptance gate and handoff (every job)

These steps apply to job 090-B in addition to the phases above (roadmap "Engineering rules" and "Verification and handoff"; exec plan §1 and §5; probes "Per-job command sequence").

1. **Length headroom first.** Before the first `src/` edit run `node factory/lengths.cjs 115 || true`. This job is test-only except the Test-mode API in `src/extension.ts`; `activate()` (139) gains no line (extract the test API object into `testApi(cx)` first if a line is needed); a status-word fix found by Phase 2 goes into the row builder, which stays ≤ 120.
2. **Failing first.** Each Test Plan case that asserts new behaviour is written, compiled (`npm run build`) and run red for the expected reason before `src/` changes; the red output is kept in `factory/jobs/048-first-run-ux-test/`. Golden traces are never regenerated in place with `UPDATE_TRACES=1`; every changed line of `git diff test/traces/` is explained in the job record.
3. **Test hygiene.** Secrets in new tests come from `crypto.randomUUID()`; canonical paths use `fs.realpathSync.native`; `--sync=off` stays in `test/run.cjs`.
4. **Coupled files.** `CHANGELOG.md` (Unreleased) and each of `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md` are checked and updated where this job affects them. Whenever `README.md`, `package.json`, `src/cts.ts` or `test/sap.test.cjs` changes, run `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` and refresh the patch in the same commit if it fails.
5. **Protected files and branch.** `factory/checks.sh`, `factory/config.json` and `.specify/memory/constitution.md` are not edited; check the configured base branch in `factory/config.json` against the checkout; no push, publish or merge to `main`.
6. **Gate.** `npm ci --ignore-scripts`; `npm run build`; `node --test test/firstrun.test.cjs test/a11y.test.cjs`; `bash factory/checks.sh`; then `node "$PROBES/review-zero-rework-gate.cjs" --assert` (0 failures; no function this job adds or changes in the 135–150 warning band). Job probe: none is defined for 090-B. Regression: `review-build-isolation.cjs` and `review-status-handoff.cjs` with `--assert`; a probe whose harness no longer matches the code is promoted into `test/*.test.cjs` and the record says so. `package.json` changes (script `firstrun`), so the patch check of step 4 is mandatory. The probe scripts stay outside tracked commits (`$PROBES`, for example `${TMPDIR:-/tmp}/fdm-probes/`).
7. **Packaged and editor checks.** `npm run firstrun` with `CODE_BIN` (owner desktop) and the CI job `firstrun`; both results go to `TEST-RESULTS.md` with their kind; a run that could not happen is recorded as pending. `npx vsce ls --no-dependencies` confirms no test file ships.
8. **Record and handoff.** `factory/jobs/048-first-run-ux-test/` holds intake, build, gate, review (code, UI) and decision. The handoff report has seven lines: job and reviewed commit; user-visible outcome; changed files and decisions (with `node factory/lengths.cjs 120` output); acceptance criteria → tests → observed results; SAP mutations and local data retained; skipped checks and evidence still needed; remaining risks and next independent job. Done means a reviewer can reproduce the behaviour, explain every proposed or completed write, identify any unverified result and recover safely within the documented limits.
