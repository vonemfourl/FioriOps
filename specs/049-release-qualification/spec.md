# Feature Specification: Release qualification for 1.0.0

**Feature Branch**: `049-release-qualification`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4, roadmap release 1.0.0, job 100-A ("Qualify the release"): capability evidence matrix, operations and authorization guide derived from the code, upgrade migration tests, minimum and current editor runs, independent reviews, release decision. Depends on every earlier spec of the roadmap (024–048) for the capabilities it lists; the matrix lists only what has landed when it is built.

## Problem Statement

`TEST-RESULTS.md` records one section per version with commands and outcomes, and one owner report of a live run whose details stay private. It does not say, per capability, which kind of evidence exists (mocks, Simulation, editor host, live SAP) and what it does not cover, so a reader cannot tell "tested against a mock" from "seen on SAP". The SAP requests the extension sends are spread over `src/session.ts`, `src/filestore.ts`, `src/cts.ts`, `src/launch.ts` and the readers of specs 045 and 046; an SAP administrator has no single list of what is read, what is written and what access each needs (`docs/reviews/goldfish_review_report.md`, R1-13: "Service paths and authorization objects are not in the repository (open)"). Nothing tests that state stored by 0.3.3 or 0.3.4 (history, selections, hand-offs, request lists) still reads correctly after the 1.0 schema changes of specs 024, 026, 043 and 045. A 1.0 label needs these, plus reviews by people other than the author.

## Goals

- A capability evidence matrix in `TEST-RESULTS.md` with one row per user-visible capability and the strongest evidence kind, date, result, limits.
- `OPERATIONS.md`, shipped and linked from the README: every SAP request by method and path template, what triggers it, whether it reads or writes, and what the user's SAP account needs, with a test that keeps it complete.
- `test/upgrade.test.cjs`: state written by 0.3.3 and 0.3.4 fixtures is read by the current code without loss or error.
- Editor host runs on the minimum supported editor (`engines.vscode` `^1.96.0`, so 1.96.x) and on current stable.
- A release checklist with independent security and UX reviews and the owner's release decision, each recorded.

## Non-Goals

- New features. A defect found here is fixed with its own test, nothing else.
- Naming SAP authorization objects or roles not confirmed by evidence (see Open Decisions).
- Publishing the release (owner, `PUBLISHING.md` Steps).

## User Scenarios & Testing

### User Story 1 - A reader sees what is proven and how (Priority: P1)

**Independent Test**: `test/qualification.test.cjs` parses the matrix.

**Acceptance Scenarios**:

1. **Given** the matrix, **Then** every row has: capability, evidence kind (one of `mock`, `Simulation`, `editor host`, `packaged host`, `live SAP (owner-reported)`, `live SAP (release-qualified)`, `people`), version, date (YYYY-MM-DD), result (`passed`, `failed`, `not run`), evidence (a test file name, a trace name, or "owner report, private"), limits (free text, may be "none known").
2. **Given** a row with a `live SAP` kind, **Then** its evidence names a dated "Real SAP systems" entry of `TEST-RESULTS.md`; no SAP host, client, user, package, BSP name, transport number, system ID, release, `SAP_BASIS` or `SAP_UI` level or patch appears (R8). `live SAP (owner-reported)` is the owner's private run; `live SAP (release-qualified)` needs an approved public reference environment named in the row and is the only kind that may back a named support claim ("supported on SAP_BASIS …") in README or USER-GUIDE.
3. **Given** a capability whose strongest evidence is `mock`, **Then** the README and USER-GUIDE text for it carries the mock label already required by the constitution (principle VII); the test checks the four capabilities named in FR-002.
4. **Given** the 1.0 candidate, **Then** `TEST-RESULTS.md` holds a section `## 1.0 measures` with one row per measure of the roadmap's "How to measure a 10/10 product" table (first simulated deployment, healthy repeat, unchanged incremental writes, unreported overwrites, actionable failures, runtime npm dependencies, verified compatibility, would recommend): target, observed value or `not run`, evidence, date; and the engineering re-score of `docs/scorecard.md` for 1.0 with its date.

---

### User Story 2 - An SAP administrator reads one page (Priority: P1)

**Acceptance Scenarios**:

1. **Given** `OPERATIONS.md`, **Then** it lists each request with method, path template (placeholders `<bsp>`, `<file>`, `<request>`, `<user>`, `<package>`), purpose, trigger (command or step), effect (read or write), allowed destination (the configured system's origin only; the browser for launch URLs), refusal behaviour (what the user sees on 401, 403, an HTML sign-in page and a redirect, from `statusError()` and the SSO text of `src/session.ts`), and required access stated as an observable capability ("can read the ADT discovery document", "can create a BSP in the package", "can write to a transport request owned by the user") with "confirm the exact authorization with your SAP Basis team".
2. **Given** a new `/sap/` path literal anywhere in `src/*.ts`, **When** `npm test` runs, **Then** a test fails until `OPERATIONS.md` lists it.
3. **Given** the guide, **Then** it states what is never done: no deletion on SAP, no transport release, no request outside the configured system's origin, no write outside the UI5 filestore prefix and the fixed CTS and app-index paths.

---

### User Story 3 - An upgrade loses nothing (Priority: P1)

**Acceptance Scenarios**:

1. **Given** workspace and global state as 0.3.3 wrote it (fixture), **When** the current extension activates and the user opens History, Applications, previews, retries an Interrupted run, and imports, **Then** no error is shown, history rows show the old entries with their results, the remembered target is offered, the hand-off is honoured, and saved requests are offered.
2. **Given** the same for 0.3.4, **Then** the same.
3. **Given** a history entry from 0.3.4 without fields added later (`schema`, `files`, `snapshot`, `index`, `parent`), **Then** restore (spec 044) reports it as unavailable with the R5 text, health (spec 045) shows the index as not recorded, and nothing writes the entry back changed except the next `record()` trim.
4. **Given** connections and secrets from 0.3.4, **Then** they are found under the same ids.
5. **Given** state from the oldest released version still read by the code (0.2.0 at `56f690b`; keys that later versions migrate or ignore), **Then** activation shows no error and nothing is lost that a later version still reads.
6. **Given** a multi-root workspace with two applications, each with 0.3.4 state, **Then** each root keeps its own remembered target and history rows.
7. **Given** expired storage (a hand-off older than 30 days, snapshot run folders past their retention, a pending marker of spec 028 that no longer matches), **Then** each is dropped or ignored as its spec says, with no error.
8. **Given** the command IDs contributed at `1a58e72`, **Then** every one is still contributed (none renamed or removed), and saved targets with `source: "webapp"` and `source: "dist"` still preview in Simulation.

---

### User Story 4 - Minimum and current editors (Priority: P2)

**Acceptance Scenarios**:

1. **Given** VS Code 1.96.x and current stable, **When** `npm run host` and `npm run firstrun` (spec 048) run, **Then** both pass; the versions, operating system and dates are rows of the matrix with kind `editor host` / `packaged host`. Every operating system the README claims (Linux, Windows, macOS) has a row; one not run is `not run`, and the README does not claim it until it passes.
2. **Given** an API used in `src/extension.ts` that 1.96 lacks, **Then** the 1.96 run fails and the release waits (either the API use is guarded or `engines.vscode` is raised with a CHANGELOG line).

---

### User Story 5 - Others review, the owner decides (Priority: P2)

**Acceptance Scenarios**:

1. **Given** the release candidate, **Then** `docs/reviews/1.0-security.md` and `docs/reviews/1.0-ux.md` exist, each written by a reviewer other than the author of the changes (a person, or a separate review session that did not write the code, named as such), with findings and their disposition.
2. **Given** open findings of severity high, or any open finding of data loss, unreported overwrite, secret exposure or false verification, or an advertised live path without live evidence, **Then** the release checklist shows "blocked".
3. **Given** the owner's decision, **Then** `PUBLISHING.md` records it with date and the matrix commit.
4. **Given** the open audit items listed in `PUBLISHING.md` ("Open owner decisions" and audit notes), **Then** each is closed or carried with a written reason in the checklist.

### Edge Cases

- A path built at run time from pieces (`ADT + "cts/transports"`): FR-005 joins adjacent literal concatenations on one line; a path split over named constants across lines is listed in a fixed array `extra` inside the test, with a comment naming the constant, and Phase 1 step 1 fills it from a grep of `const .* = "/sap/`.
- The served-path reader of spec 045 (`/sap/bc/ui5_ui5/...`) and the launch URL of `src/launch.ts` are listed as reads made by the user's browser (launch) or by FioriOps (health); the guide says which.
- A capability with no evidence at all: row result `not run`, and the README must not claim it.
- State fixtures must contain only made-up values (`sap.example.com`, `ZAPP`, `D01K900123`, `DEVELOPER`).

## Requirements

### Functional Requirements

- **FR-001**: `TEST-RESULTS.md` MUST gain a section `## Capability evidence (1.0.0)` directly after "Limits of this evidence", holding one Markdown table with columns `Capability | Kind | Version | Date | Result | Evidence | Limits`.
- **FR-002**: The matrix MUST contain at least these capabilities, each split by kind where more than one kind exists: connection add/test; import; preview; create (new BSP); update (existing files); delta (incremental deployment); conflict detection and confirmed overwrite; full deployment to `$TMP`; deployment to a transportable package; transport request create/choose; transport recording (046); cancel and retry; compare; pull; application index; runtime (045 finding 4); launch; restore (044); parallel inventory (`READ_LIMIT`, spec 035); Simulation; history; preflight (041); repeat deploy (042); snapshots (043); app health (045); transport inspector (046); demo (047); first run (048). Unknown cells stay visible as `not run`. User Story 1.3 checks the mock label for four capabilities (transportable deployment, transport request creation, restore, transport inspector) until each has a `live SAP` row.
- **FR-003**: `OPERATIONS.md` MUST exist at the repository root, be linked from README "Security and privacy" as `[SAP requests and access](OPERATIONS.md)`, be named in `.vscodeignore` (`!OPERATIONS.md`), and hold: an introduction (one paragraph), a table per User Story 2.1, a "Never done" list per User Story 2.3, a "Where to look on SAP" paragraph ("the SAP security audit log and the HTTP log of your system" without transaction names that the repository has no evidence for), and the Basis note.
- **FR-004**: The rows of `OPERATIONS.md` MUST be derived from the code as of the build: `src/session.ts` (`/sap/bc/adt/discovery`, `/sap/opu/odata/UI5/ABAP_REPOSITORY_SRV/$metadata`, the package quick search, the app-index path `/sap/bc/adt/filestore/ui5-bsp/appindex/`, the write prefix), `src/filestore.ts` (objects path, object quick search), `src/cts.ts` (`transportchecks`, `transports`, and spec 046's list request when landed), `src/launch.ts` (launchpad and `/sap/bc/ui5_ui5/` URL, opened by the browser), spec 045's served reads when landed. Method per row is taken from the call site (`read()` → GET, `write()` → POST or PUT as in the call, `cts()` → POST).
- **FR-005**: `test/qualification.test.cjs` MUST collect every string matching `/\/sap\/[\w$/.%-]+/` from `src/*.ts` (after joining adjacent `+` concatenations of literals on the same line), strip query strings, and assert each prefix appears in `OPERATIONS.md`.
- **FR-006**: `test/upgrade.test.cjs` MUST load fixtures `test/fixtures/upgrade/0.3.3.json` and `test/fixtures/upgrade/0.3.4.json`, each `{ global: {...}, workspace: {...}, secrets: {...} }`, into the fake editor's Mementos and secrets before `load()`, then run User Story 3's flow in Simulation.
- **FR-007**: The fixtures MUST be built from the state shapes at commits `8fe8010` (0.3.3 as released and reviewed: the roadmap counts "29 commits since 8fe8010"), `1a58e72` (0.3.4) and `56f690b` (0.2.0, oldest saved keys), read with `git show <commit>:src/deployment.ts` and `git show <commit>:src/connections.ts`; keys: `history`, `sel<root>`, `src<k>`, `last<k>`, `bsp<id><root>`, `requests`, `catalog`, `handoff<hash>`, `req<conn><pkg>`, `pkgs<conn>`, `connections`, and the secret per connection id. Each fixture has a top-level `_commit` key naming the commit (JSON has no comments); the test ignores it.
- **FR-008**: `TEST-RESULTS.md` MUST record the 1.96.x and stable host runs as matrix rows. `.github/workflows/ci.yml` `host` job MUST gain a matrix over `['1.96.4', 'stable']` passed to `downloadAndUnzipVSCode` (1.96.4 being the last 1.96 patch; re-check the version list before the job is added and use the newest 1.96.x).
- **FR-009**: `PUBLISHING.md` MUST gain `## 1.0.0 release checklist` with: matrix complete; `OPERATIONS.md` reviewed by an SAP administrator (owner arranges, recorded yes/no); upgrade tests pass; host runs on 1.96.x and stable; security and UX reviews present with no open high findings; live SAP evidence for each capability that the README describes without a mock label; owner decision (date, commit). Each line has a status `open` / `done (date)`.
- **FR-010**: The two review documents MUST follow `docs/reviews/listing-reception-standard.md`'s rule that no claim exceeds the evidence, and list scope, reviewer kind, date, findings (id, severity high/medium/low, text, disposition).
- **FR-011**: The 1.0 documentation MUST be updated and checked by `test/qualification.test.cjs` for its headings: `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `SAP-UAT-GUIDE.md` (acceptance guide), `PUBLISHING.md` (checklist), `CHANGELOG.md`; together they document credential lifecycle (add, change, delete, where stored), local history and storage (history, snapshots, reports, their limits), trust boundaries (workspace trust, project tooling, SAP), proxy and sign-in limits, security reporting, recovery drills, and unsupported cases.
- **FR-012**: `USER-GUIDE.md` MUST gain the public recovery guide, a section "Recover from a failed or wrong deployment": cancelled, interrupted and uncertain runs; Continue Deployment; Restore Previous Version and its limits (no deletion, created files stay, colleague changes block); manual SE80/SE09 steps; what FioriOps never does.
- **FR-013**: `TEST-RESULTS.md` MUST hold the reproducible benchmark commands of spec 035 (`test/bench.cjs` invocation, fixture seed, machine, versions, trial count) and the raw sanitised results, or `not run`.
- **FR-014**: The release checklist (FR-009) MUST also hold: runtime npm dependencies 0 (`package.json` has no `dependencies`; `npx vsce ls --no-dependencies` listing reviewed; the VSIX installed in a clean profile, spec 048); open audit items of `PUBLISHING.md` addressed; the blocker list of User Story 5.2; the 1.0 measures and scorecard re-score of User Story 1.4; every probe script of the additional review test scripts passing with `--assert` (FR-015).
- **FR-015**: Before the owner decision, all seven review probes (`review-pull-matrix.cjs`, `review-retry-pinning.cjs`, `review-status-handoff.cjs`, `review-build-isolation.cjs`, `review-cts-and-preload.cjs`, `review-capacity-and-protocol.cjs`, `review-zero-rework-gate.cjs`) MUST pass with `--assert` against the release candidate, or each failing invariant MUST already be a `node:test` case that passes (promoted) with the reason recorded.

### Key Entities

- **Matrix row**: capability, kind, version, date, result, evidence, limits.
- **Operation**: method, path template, purpose, trigger, effect, access, refusal behaviour (what the user sees on 401, 403, HTML sign-in page; taken from `statusError` and the SSO texts of `src/session.ts`).
- **Upgrade fixture**: global state, workspace state, secrets of a released version.

## Success Criteria

- **SC-001**: Every `/sap/` path in `src/` is in `OPERATIONS.md` (test).
- **SC-002**: Both upgrade fixtures pass User Story 3 with zero error notifications.
- **SC-003**: The matrix has no row without kind, date and result; no live row without a dated owner entry.
- **SC-004**: The release checklist has every line `done` before the owner records the decision.
- **SC-005**: Every measure of the roadmap's 10/10 table has a row in `## 1.0 measures` (test).
- **SC-006**: Upgrade tests pass for 0.2.0, 0.3.3 and 0.3.4 state, multi-root and expired storage (User Story 3.1–3.8).

## Proposed Architecture

Documents and tests; no engine change unless a test finds a defect.

```text
src/*.ts ──scan──► test/qualification.test.cjs ◄── OPERATIONS.md (shipped, README-linked)
                                         └──── TEST-RESULTS.md matrix (parsed)
test/fixtures/upgrade/0.3.x.json ──► test/upgrade.test.cjs (fake editor, Simulation)
ci.yml host job × [1.96.x, stable]  ──► matrix rows
docs/reviews/1.0-*.md + PUBLISHING.md checklist ──► owner decision
```

## Alternatives Considered

- **Name SAP authorization objects in the guide.** Rejected: the repository holds no evidence for which objects each request checks (R1-13 open); a wrong object list misleads administrators. The guide states capabilities and asks Basis to confirm; naming objects is an Open Decision tied to live evidence.
- **Put the guide in `docs/`.** Rejected: `test/package.test.cjs` allows shipped `docs/` files only as README demo clips; a root file like `USER-GUIDE.md` follows the existing pattern.
- **Generate the guide from the code.** Rejected: purpose, trigger and access need prose; the completeness test keeps the hand-written page honest at lower cost.
- **Upgrade tests by installing old VSIX builds.** Rejected: no tags or archived VSIX exist in the repository; fixtures built from the commits' types are reproducible offline.
- **Self-review by the authoring session.** Rejected by the roadmap ("independent reviews").

## Risks & Mitigations

- **Matrix drifts from reality**: parsed by a test for shape; content reviewed in the checklist.
- **README link changes break `close-transport-gate.patch`**: the README hunks are at `@@ -4` and `@@ -150`; the new link is a line in "Security and privacy" (about line 145), before the second hunk. Run `git apply --check` on the patch after the edit (`test/package.test.cjs` does) and refresh the patch's line numbers if it fails.
- **1.96 download unavailable in CI**: the job fails visibly; the owner runs it locally with `CODE_BIN`.

## Open Decisions

1. **Authorization objects in `OPERATIONS.md`.** Options: (a) capabilities only, Basis confirms; (b) name objects after a live trace on the owner's system, kept generic. Recommended default: (a); (b) only with evidence recorded privately and the generic object names reviewed by the owner.
2. **Who reviews.** Options: a person named by the owner; a separate review session per document. Recommended default: separate review sessions now, a person before publication of 1.0.0.
3. **Minimum editor version.** Options: keep `^1.96.0`; raise if spec 042's keybinding `when` clause or spec 046's view API needs newer. Recommended default: keep, decided by the 1.96 run.

## Assumptions

- Specs 024–048 have landed or are listed with result `not run`; each landed spec's tests exist to cite.
- The "Real SAP systems" section stays owner-reported and private in detail.
- No git tags exist; commits `8fe8010`, `1a58e72` and `56f690b` are the 0.3.3, 0.3.4 and 0.2.0 sources (from `git log`; `fcfe436` is the 0.3.3 housekeeping commit before the release fixes, so it is not used).

## Source Traceability

Sources: **Roadmap** = owner's review and plan to 1.0 (`FioriOps.md`, job 100-A and the sections that apply to every job); **Exec plan** = zero-rework execution plan (guardrails §1, release table §4); **Probes** = additional review test scripts (Script 7 and the per-job command sequence). Status: **Covered** (already in this spec), **Fixed** (added by the source audit; the new item is named), **Departs** (deliberate, with the reason). Nothing is left open.

| Source                                   | Item                                                                                                                                                                                                                                                                                                                                                 | Spec ref                                                                                           | Status  | Note                                                                                |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------- |
| Roadmap · 100-A                          | Capability matrix backed by `TEST-RESULTS.md`: extension version, capability, test type, date, result, evidence, limits                                                                                                                                                                                                                              | FR-001; US1.1                                                                                      | Covered |                                                                                     |
| Roadmap · 100-A                          | Keep SAP_BASIS, SAP_UI, patch and system identifiers private (R8)                                                                                                                                                                                                                                                                                    | US1.2; test "no private SAP identifiers in the matrix"                                             | Fixed   |                                                                                     |
| Roadmap · 100-A                          | Use an approved public reference environment for named support claims                                                                                                                                                                                                                                                                                | US1.2 (`live SAP (release-qualified)`); test "a named support claim needs a release-qualified row" | Fixed   |                                                                                     |
| Roadmap · 100-A                          | Split connection, import, create, update, delta, conflict, pull, transport recording, index, runtime, restore, parallel inventory                                                                                                                                                                                                                    | FR-002                                                                                             | Fixed   | Create, update, conflict, transport recording, runtime and parallel inventory added |
| Roadmap · 100-A                          | Keep mock, Simulation, host and live evidence separate                                                                                                                                                                                                                                                                                               | US1.1 kinds                                                                                        | Covered | Live split into owner-reported and release-qualified                                |
| Roadmap · 100-A                          | Operations guide: method, path template, purpose, trigger, read/write effect, allowed destination, required access, refusal behaviour, from `session.ts`, `filestore.ts`, `cts.ts`                                                                                                                                                                   | US2.1; FR-003, FR-004, FR-005                                                                      | Fixed   | Destination and refusal columns added                                               |
| Roadmap · 100-A                          | Obtain Basis confirmation for release-specific authorizations; never guess authorization objects                                                                                                                                                                                                                                                     | US2.1 (Basis note); FR-009 (administrator review); Open Decision 1                                 | Covered |                                                                                     |
| Roadmap · 100-A                          | Update README, user guide, troubleshooting, `SECURITY.md`, acceptance guide, publishing checklist, changelog                                                                                                                                                                                                                                         | FR-011                                                                                             | Fixed   |                                                                                     |
| Roadmap · 100-A                          | Document credential lifecycle, local history and storage, trust boundaries, proxy/sign-in limits, security reporting, recovery drills, unsupported cases                                                                                                                                                                                             | FR-011; FR-012; test "the 1.0 documents cover their topics"                                        | Fixed   |                                                                                     |
| Roadmap · 100-A                          | Reproducible benchmark commands and raw sanitised results                                                                                                                                                                                                                                                                                            | FR-013                                                                                             | Fixed   | From spec 035 (`test/bench.cjs`), or `not run`                                      |
| Roadmap · 100-A                          | Exercise upgrades from 0.3.4, 0.3.3 and older saved keys                                                                                                                                                                                                                                                                                             | US3.1, US3.2, US3.5; FR-006, FR-007                                                                | Fixed   | 0.2.0 fixture added; 0.3.3 commit corrected to `8fe8010`                            |
| Roadmap · 100-A                          | Interrupted jobs, fresh installs, multi-root workspaces, expired storage                                                                                                                                                                                                                                                                             | US3.1 (retry Interrupted); spec 048 (fresh install); US3.6, US3.7                                  | Fixed   |                                                                                     |
| Roadmap · 100-A                          | Old commands, build modes and saved targets still work                                                                                                                                                                                                                                                                                               | US3.8                                                                                              | Fixed   |                                                                                     |
| Roadmap · 100-A                          | Minimum supported VS Code and current stable on the operating systems claimed                                                                                                                                                                                                                                                                        | US4; FR-008                                                                                        | Fixed   | Operating-system rows added                                                         |
| Roadmap · 100-A                          | Independent security and UX reviews                                                                                                                                                                                                                                                                                                                  | US5.1; FR-010; Open Decision 2                                                                     | Covered |                                                                                     |
| Roadmap · 100-A                          | Address the open audit items in `PUBLISHING.md`                                                                                                                                                                                                                                                                                                      | US5.4; FR-014                                                                                      | Fixed   |                                                                                     |
| Roadmap · 100-A                          | Block publication for unresolved high-severity findings, data loss, unreported overwrites, secret exposure, false verification or missing evidence for an advertised live path                                                                                                                                                                       | US5.2; FR-014                                                                                      | Fixed   | Full blocker list                                                                   |
| Roadmap · 100-A                          | Submit the release decision to the owner                                                                                                                                                                                                                                                                                                             | US5.3; FR-009                                                                                      | Covered |                                                                                     |
| Roadmap · How to measure a 10/10 product | Re-score engineering quality with `docs/scorecard.md` at each release                                                                                                                                                                                                                                                                                | US1.4; FR-014                                                                                      | Fixed   |                                                                                     |
| Roadmap · How to measure a 10/10 product | Each 10/10 measure (first simulated deployment, healthy repeat, unchanged incremental writes 0, unreported overwrites 0, actionable failures 100%, runtime npm dependencies 0, verified compatibility, recommend > 90%) reported                                                                                                                     | US1.4; SC-005                                                                                      | Fixed   |                                                                                     |
| Roadmap · How to measure a 10/10 product | Runtime npm dependencies 0: inspect package metadata and packaged VSIX; test a clean install                                                                                                                                                                                                                                                         | FR-014                                                                                             | Fixed   |                                                                                     |
| Roadmap · How to measure a 10/10 product | Verified compatibility: every supported capability links to release-specific evidence; unknown cells stay visible                                                                                                                                                                                                                                    | FR-002 (`not run`); US1                                                                            | Covered |                                                                                     |
| Exec plan §4 · 1.0.0                     | Per-capability evidence matrix keeping private SAP identifiers out of git; Basis HTTP/authorization guide from `session.ts`/`filestore.ts`/`cts.ts`; upgrade-migration tests across 0.3.3 → 0.3.4 → 1.0.0 state keys                                                                                                                                 | FR-001–FR-007                                                                                      | Covered |                                                                                     |
| Probes · per-job sequence                | All job-specific probes pass with `--assert` once their jobs have landed                                                                                                                                                                                                                                                                             | FR-015                                                                                             | Fixed   | Release gate runs all seven                                                         |
| Roadmap · Engineering rules              | Read constitution, ADRs, `specs/README.md`, `factory/README.md`, `factory/config.json`; one worktree job at a time; intake, build, gate, review and decision under `factory/jobs/<job>/`; UI and security reviews routed; three-round limit; short commits; unreleased changelog                                                                     | Acceptance gate steps 5, 8                                                                         | Fixed   | Gate section added                                                                  |
| Roadmap · Engineering rules              | `vscode` only in `src/extension.ts`; interactions through `src/ui.ts`; decisions in the headless engine tested against `out/*.js` with `node:test`; no runtime npm dependency; existing `fdm.*` commands, workspace trust, source and build modes and settings stay compatible                                                                       | No engine change planned (Proposed Architecture)                                                   | Covered |                                                                                     |
| Roadmap · Engineering rules              | SecretStorage only; HTTPS, certificate, origin and path checks, bounded reads, CSRF, safe file names; `Shown`/`ensure()` for reviewed messages, `message()`/`plain()` for session and SAP text; no raw server text, arbitrary URLs, credential-bearing fixtures or telemetry                                                                         | FR-003 ("Never done" list); US1.2 privacy                                                          | Covered |                                                                                     |
| Roadmap · Engineering rules              | Preview, compare, baseline adoption and health checks cause zero SAP mutations; mutations counted by operation; explicit consent per mutation; never delete on SAP, release, deploy on save, silently switch target or blindly retry an ambiguous write                                                                                              | Documents and tests only; OPERATIONS.md lists every write                                          | Covered |                                                                                     |
| Roadmap · Engineering rules              | Real ETags, conditional creation, `corrNr`, per-file readback, final inventory, write-ahead journal; never wildcard `If-Match`; a failed verification stays unresolved; build, diff and snapshot logic agree about what was compared                                                                                                                 | Not applicable: no write path changed                                                              | Covered |                                                                                     |
| Roadmap · Engineering rules              | Exclude AI chat, generated commit messages, standalone apps, dashboards duplicating native views, unrelated platform expansion; spec 008 out                                                                                                                                                                                                         | Non-Goals; scope                                                                                   | Covered | Nothing of the kind is added                                                        |
| Roadmap · Verification and handoff       | `npm ci --ignore-scripts`, `npm run build`, focused `node --test`, `bash factory/checks.sh`; golden traces reviewed line by line, never overwritten to turn a test green; packaged behaviour with `npm run package`, `npx vsce ls --no-dependencies`, clean profile; missing host or system recorded as pending; loopback never replaces a live pass | Acceptance gate steps 2, 6, 7                                                                      | Fixed   | Gate section added                                                                  |
| Roadmap · Verification and handoff       | Seven-line handoff report; definition of done (reproducible behaviour, every write explained, unverified results identified, safe recovery)                                                                                                                                                                                                          | Acceptance gate step 8                                                                             | Fixed   | Gate section added                                                                  |
| Roadmap · Verification table             | Protocol and performance: benchmark runner; editor: minimum and current hosts                                                                                                                                                                                                                                                                        | FR-008, FR-013                                                                                     | Covered |                                                                                     |
| Exec plan §1.1, §5 rule 1                | Function-length headroom: extract first (traces byte-identical) before adding lines to a function of 120 lines or more (`planStage` 150, `chooseApp` 142, `prepare` 140, `activate` 139, `chooseRequest` 125, `planRows` 130); target ≤ 120                                                                                                          | Acceptance gate step 1                                                                             | Covered | No `src/` change planned; a defect fix found by the upgrade tests follows step 1    |
| Exec plan §1.2 rule 1 (SA-07)            | Never `require()` a workspace package (`js-yaml`, `@ui5/*`) in the extension host; project inspection only in a bounded child process                                                                                                                                                                                                                | No project package is loaded by this job                                                           | Covered |                                                                                     |
| Exec plan §1.2 rule 2                    | Raw SHA-256 plus byte length for local-change guards, build reuse and snapshot integrity; CRLF-normalised `digest()` only for SAP text comparison                                                                                                                                                                                                    | Not applicable                                                                                     | Covered |                                                                                     |
| Exec plan §1.2 rule 3                    | Coupled files: `CHANGELOG.md` (Unreleased), `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md`; `close-transport-gate.patch` checked in the same commit whenever `README.md`, `package.json`, `src/cts.ts` or `test/sap.test.cjs` changes                                                         | Acceptance gate step 4; FR-011, FR-012; Phase 4                                                    | Fixed   | Patch check widened from README-only to all four files                              |
| Exec plan §1.2 rule 4                    | Protected files (`factory/checks.sh`, `factory/config.json`, `.specify/memory/constitution.md`) unchanged without an owner decision and ADR; no push, publish or merge to `main`                                                                                                                                                                     | Acceptance gate step 5                                                                             | Fixed   |                                                                                     |
| Exec plan §1.2 rule 5                    | `Shown` only for reviewed messages with validated or `printable()`/`plain()` values; `check()` for invariants; no raw `error.message` in `Shown`                                                                                                                                                                                                     | Requirements (message texts); Acceptance gate step 6 (Script 7)                                    | Covered |                                                                                     |
| Exec plan §1.2 rule 6                    | Test secrets from `crypto.randomUUID()`; canonical paths with `fs.realpathSync.native`; `--sync=off` kept in `test/run.cjs`                                                                                                                                                                                                                          | Acceptance gate step 3                                                                             | Fixed   |                                                                                     |
| Exec plan §1.2 rule 7                    | Failing-first test recorded red before `src/` changes; never `UPDATE_TRACES=1` to silence a diff; `git diff test/traces/` read line by line                                                                                                                                                                                                          | Test Plan (failing first); Acceptance gate step 2                                                  | Covered |                                                                                     |
| Exec plan §1.2 rule 8                    | Owner-reported DEV, loopback mock, Simulation and release-qualified evidence kept apart in prose, tables and labels                                                                                                                                                                                                                                  | US1 kinds; FR-002 mock labels; constitution VII                                                    | Covered |                                                                                     |
| Exec plan §4 · 1.0.0                     | `PUBLISHING.md`, `TEST-RESULTS.md`, `SECURITY.md`, `README.md` updated for qualification                                                                                                                                                                                                                                                             | Target Scope; FR-011                                                                               | Covered |                                                                                     |
| Probes · Script 7                        | `review-zero-rework-gate.cjs --assert` passes: zero runtime dependencies, no function over 150 lines (no function of this job's diff in the 135–150 warning band), `vscode` import boundary, `plain()` sanitisation, no raw `e.message` in `Shown`, patch applies, test hygiene, R8 documentation honesty                                            | Acceptance gate step 6                                                                             | Fixed   | Acceptance criterion for this job                                                   |
| Probes · per-job sequence                | Run `bash factory/checks.sh`, then the meta-gate, then job probes with `--assert`; probes stay outside tracked commits (`$PROBES`, for example `${TMPDIR:-/tmp}/fdm-probes/`) until promoted into `test/*.test.cjs`                                                                                                                                  | Acceptance gate step 6                                                                             | Fixed   | Release gate: all seven probes with `--assert` (FR-015)                             |
| Roadmap · How to measure a 10/10 product | Actionable failures 100%: every tested failure names the failed operation, safe target, known effects, uncertain work and a next action                                                                                                                                                                                                              | US1.4 ("Actionable failures 100%" row in `## 1.0 measures`)                                        | Fixed   |                                                                                     |
| Roadmap · Proposed release order         | 1.0.0 exit: evidence-backed support matrix, audited release and public recovery guide                                                                                                                                                                                                                                                                | FR-001, US5, FR-012                                                                                | Fixed   | Public recovery guide added (FR-012)                                                |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `OPERATIONS.md`
- `test/qualification.test.cjs`
- `test/upgrade.test.cjs`
- `test/fixtures/upgrade/0.2.0.json`, `test/fixtures/upgrade/0.3.3.json`, `test/fixtures/upgrade/0.3.4.json`
- `docs/reviews/1.0-security.md`, `docs/reviews/1.0-ux.md` (templates first; filled by reviewers)

Modified:

- `TEST-RESULTS.md` (matrix section, `## 1.0 measures`, benchmark commands and raw results)
- `USER-GUIDE.md` ("Recover from a failed or wrong deployment"; FR-011 topics), `TROUBLESHOOTING.md`, `SAP-UAT-GUIDE.md` (FR-011)
- `README.md` (one link line in "Security and privacy")
- `.vscodeignore` (`!OPERATIONS.md`)
- `specs/020-reliability-0.3.3/close-transport-gate.patch` (only if `git apply --check` fails after the README edit: refresh line numbers, content unchanged)
- `.github/workflows/ci.yml` (host job version matrix)
- `PUBLISHING.md` (release checklist; Steps step 5 expected VSIX file list gains `OPERATIONS.md`)
- `CHANGELOG.md` (Unreleased: "SAP requests and access guide"; "Upgrade tests")
- `SECURITY.md` (one line pointing to `OPERATIONS.md`; FR-011 topics: credential lifecycle, storage, trust boundaries, reporting)

No `src/` change planned. A defect found by `test/upgrade.test.cjs` is fixed in the file that reads the state, with the failing test committed first; re-verify after specs 024, 026, 043, 045 (they change `Entry` and selection state).

### Phase 1 — Operations guide and its test

1. `test/qualification.test.cjs` test "every SAP path in src is in OPERATIONS.md" per FR-005; run: fails (no file).
2. Write `OPERATIONS.md` per FR-003/FR-004, filling each row from the call sites (grep `read(`, `write(`, `cts(` in `src/`). Refusal column from `statusError` and the SSO texts of `src/session.ts`.
3. README link; `.vscodeignore`; `npm test` (`test/package.test.cjs` checks the link resolves in the VSIX and the patch applies). Check the guide for `/ZFDM_|client 100\b|sign-off/i` (shipped-text ban).

### Phase 2 — Upgrade fixtures and tests

1. `git show 8fe8010:src/deployment.ts`, `git show 1a58e72:src/deployment.ts` and `git show 56f690b:src/` (0.2.0 keys): copy the `Entry`, `Journal`, selection and hand-off shapes into a scratch note; build each fixture with two history entries (one Verified full deployment to `$TMP`, one Interrupted incremental to `ZPKG` with request `D01K900123`), one `sel<root>`, `src`/`last` for the target key, one `bsp`, one hand-off, `requests` with one entry, `pkgs`/`req` for one connection, `connections` with one Simulation connection `DEV` client `001` user `DEVELOPER`, and its secret.
2. `test/upgrade.test.cjs`: for each fixture, tests of User Story 3; failing first is natural where later specs changed shapes.
3. Fix readers if needed (with tests).

### Phase 3 — Matrix

1. Test "capability matrix rows are complete" per User Story 1.1/1.2 (parses the table, checks enums and date format, checks `live SAP` evidence references, scans for the made-up-value rule by rejecting any `D01K9` number not in an allowlist and any host other than `sap.example.com`).
2. Test "mock-only capabilities are labelled" per FR-002.
3. Fill the matrix from `test/*.test.cjs` names and traces; `not run` where nothing exists.

### Phase 4 — Editors, reviews, checklist

1. `ci.yml`: host job matrix (FR-008).
2. Review templates; reviewers fill them (owner arranges).
3. `PUBLISHING.md` checklist (FR-009); `SECURITY.md` line; CHANGELOG.
4. `bash factory/checks.sh`.

### Test Plan

`test/qualification.test.cjs`:

- "every SAP path in src is in OPERATIONS.md" (FR-005): fails if a `/sap/...` prefix from `src/*.ts` is missing.
- "OPERATIONS.md states what is never done" (US2.3): the four "never" statements present.
- "capability matrix rows are complete" (US1.1, US1.2).
- "mock-only capabilities are labelled" (US1.3).
- "no private SAP identifiers in the matrix": no `SAP_BASIS`/`SAP_UI` followed by a level, no `SP\d`, no three-letter system ID pattern next to "system", in `TEST-RESULTS.md` rows (US1.2).
- "a named support claim needs a release-qualified row": README and USER-GUIDE contain no `SAP_BASIS` or release name unless a `live SAP (release-qualified)` row exists (US1.2).
- "every 10/10 measure has a row" (US1.4, SC-005).
- "OPERATIONS.md has destination and refusal columns" (US2.1).
- "the 1.0 documents cover their topics": headings of FR-011 and FR-012 present.
- "the checklist names every blocker": `PUBLISHING.md` checklist contains the blocker list, the audit items line, the dependency line and the probes line (FR-014, FR-015).

`test/upgrade.test.cjs`:

- "0.3.3 state: history, target, hand-off and requests still work" (US3.1).
- "0.3.4 state: history, target, hand-off and requests still work" (US3.2).
- "an old entry is unavailable for restore and shows no index outcome" (US3.3), re-verify after specs 044 and 045.
- "connections and secrets keep their ids" (US3.4).
- "0.2.0 keys still activate cleanly" (US3.5).
- "multi-root: each root keeps its target and history" (US3.6).
- "expired storage is dropped quietly" (US3.7).
- "every 0.3.4 command still exists; webapp and dist targets still preview" (US3.8): the command list from `git show 1a58e72:package.json` is a subset of the current one.

`test/package.test.cjs` (existing): link resolves, patch applies, shipped-text ban.

### Acceptance gate and handoff (every job)

These steps apply to job 100-A in addition to the phases above (roadmap "Engineering rules" and "Verification and handoff"; exec plan §1 and §5; probes "Per-job command sequence").

1. **Length headroom first.** Before the first `src/` edit run `node factory/lengths.cjs 115 || true`. No `src/` change is planned; a reader fixed because of an upgrade test follows the extraction rule if its function is 120 lines or more.
2. **Failing first.** Each Test Plan case that asserts new behaviour is written, compiled (`npm run build`) and run red for the expected reason before `src/` changes; the red output is kept in `factory/jobs/049-release-qualification/`. Golden traces are never regenerated in place with `UPDATE_TRACES=1`; every changed line of `git diff test/traces/` is explained in the job record.
3. **Test hygiene.** Secrets in new tests come from `crypto.randomUUID()`; canonical paths use `fs.realpathSync.native`; `--sync=off` stays in `test/run.cjs`.
4. **Coupled files.** `CHANGELOG.md` (Unreleased) and each of `README.md`, `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `ARCHITECTURE.md`, `PUBLISHING.md` are checked and updated where this job affects them. Whenever `README.md`, `package.json`, `src/cts.ts` or `test/sap.test.cjs` changes, run `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` and refresh the patch in the same commit if it fails.
5. **Protected files and branch.** `factory/checks.sh`, `factory/config.json` and `.specify/memory/constitution.md` are not edited; check the configured base branch in `factory/config.json` against the checkout; no push, publish or merge to `main`.
6. **Gate.** `npm ci --ignore-scripts`; `npm run build`; `node --test test/qualification.test.cjs test/upgrade.test.cjs test/package.test.cjs`; `bash factory/checks.sh`; then `node "$PROBES/review-zero-rework-gate.cjs" --assert` (0 failures; no function this job adds or changes in the 135–150 warning band). Release gate: all seven probes with `--assert` (`review-pull-matrix.cjs`, `review-retry-pinning.cjs`, `review-status-handoff.cjs`, `review-build-isolation.cjs`, `review-cts-and-preload.cjs`, `review-capacity-and-protocol.cjs`, `review-zero-rework-gate.cjs`), per FR-015. `README.md` changes, so the patch check of step 4 is mandatory. The probe scripts stay outside tracked commits (`$PROBES`, for example `${TMPDIR:-/tmp}/fdm-probes/`).
7. **Packaged and editor checks.** `npm run package`; `npx vsce ls --no-dependencies` shows `OPERATIONS.md` added and nothing else new; `npm run host` on 1.96.x and stable and `npm run firstrun` (spec 048) per FR-008; any run that could not happen is a `not run` matrix row.
8. **Record and handoff.** `factory/jobs/049-release-qualification/` holds intake, build, gate, review (code, security, UI; plus the independent 1.0 reviews of User Story 5) and decision. The handoff report has seven lines: job and reviewed commit; user-visible outcome; changed files and decisions (with `node factory/lengths.cjs 120` output); acceptance criteria → tests → observed results; SAP mutations and local data retained; skipped checks and evidence still needed; remaining risks and next independent job. Done means a reviewer can reproduce the behaviour, explain every proposed or completed write, identify any unverified result and recover safely within the documented limits.
