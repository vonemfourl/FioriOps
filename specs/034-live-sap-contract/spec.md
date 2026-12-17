# Feature Specification: Validate the SAP contract on a private DEV system

**Feature Branch**: `034-live-sap-contract`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4, roadmap release 0.4.0, job 040-A: run specs 002 and 013 and `SAP-UAT-GUIDE.md` on the release candidate, on an explicitly authorised DEV system, starting from the owner's earlier DEV pass; take the six private measurements of spec 022 phase 2; keep every system detail outside the repository and publish only approved summaries. The run is the owner's; this spec covers the repository-side artifacts that make it repeatable and safe: the qualification checklist, the sanitised result template, the measurement support in the read-only diagnostics, and a public-evidence check in the gate.

## User Scenarios & Testing

### User Story 1 - The owner runs one qualification with one checklist (Priority: P1)

The owner opens `docs/live-qualification.md` on the laptop. It lists, in order: the agreement to make with Basis (release, client, disposable BSP, local and transportable test packages, test accounts, allowed operations, window, manual cleanup), the read-only discovery to start with, the stop rules, the qualification cases (LQ-01 onward) grouped as the roadmap's six scenario groups, and the six measurements (M1 to M6). Each case states its precondition, steps in the editor, expected result and the private evidence to keep. `docs/live-test-prompt.md` points Claude Code on the laptop at this checklist instead of composing its own cases.

**Why this priority**: The earlier DEV pass recorded no measurements and no per-case outcome in the repository; a fixed checklist makes the next pass comparable and reviewable.

**Independent Test**: `test/package.test.cjs` asserts that the checklist names every scenario group and measurement, and that the prompt references it.

**Acceptance Scenarios**:

1. **Given** the checklist, **Then** it covers: existing BSP and import; create and update (including a stale update and a duplicate-create race on disposable fixtures); delta and repeat (200 originals plus preload, then exactly four bodies with preload last, then zero writes); conflict and interruption; the eleven transport scenarios of Feature 12 plus the two 0.3.3 cases; runtime (application index enabled, disabled, unavailable and denied; standalone and Launchpad URLs).
2. **Given** the checklist, **Then** every case says what is kept privately (outside the checkout) and what may appear in the public summary (case ID, generic title, PASS/FAIL/BLOCKED/NOT RUN).
3. **Given** an unexpected mutation, authorisation error or target, **Then** the checklist's stop rule says to stop, record, and not retry.

---

### User Story 2 - The six measurements are possible without scripts that call SAP (Priority: P1)

The live prompt forbids calling SAP with curl or scripts. Two of the six measurements need facts that only the extension sees: which fields a filestore listing entry carries (version metadata, M5) and how SAP marks text versus binary storage (M6). After this feature **Run SAP Diagnostics** with a BSP adds, without any value, the element and attribute names a listing entry carries and, per file, the storage kind derived from its ETag form ("text", "binary", "unknown"). The other four measurements (M1 stale timestamp ETag refused, M2 session kept by cookie, M3 failed-sign-in margin, M4 idle connection closure) are made through the extension's normal commands and its log, or answered by Basis, as the checklist describes.

**Why this priority**: Without these fields M5 and M6 need raw server output, which the project never shows or logs.

**Independent Test**: `test/filestore.test.cjs` diagnoses a mock BSP and checks the new fields and that no value of a listing attribute appears in the report.

**Acceptance Scenarios**:

1. **Given** a BSP whose listing entries carry `atom:link`, `atom:title`, `atom:updated` and an `etag` attribute, **When** diagnostics run, **Then** `bsp.listingFields` is the sorted list of local names, without namespace prefixes because `src/xml.ts` strips them (for example `["entry", "etag", "href", "link", "rel", "title", "type", "updated"]`), and no attribute value.
2. **Given** a text file with a 14-digit ETag and a binary file with a 32-hex ETag, **Then** their `storage` is `text` and `binary`; another form is `unknown`.
3. **Given** the report, **Then** the existing guarantees hold: GET only, no credentials, cookies, tokens, origin or file contents.

---

### User Story 3 - Public evidence cannot leak system details (Priority: P1)

After the run the owner decides what goes into `TEST-RESULTS.md`, using `docs/live-result-template.md`: one line per case, the measurements as categories ("refused", "kept", "above 6", "closed after idle", "listing has version field: yes/no", "storage visible: yes/no"), and the release named only as the owner's constitution VI decision allows. A gate test scans the public files (`TEST-RESULTS.md`, `README.md`, `USER-GUIDE.md`, `SAP-UAT-GUIDE.md`, `PUBLISHING.md`, `CHANGELOG.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, `docs/**/*.md`) for things that look like real system details: host names other than `example.com`/`example.org`/`localhost`/`127.0.0.1`, transport numbers other than the documented placeholders, `sap-client=` values, and IP addresses other than loopback. A finding fails `npm test`. User names, package names and BSP names have no recognisable pattern; the gate does not detect them, and only the laptop prompt's grep with the owner's private map covers them.

**Why this priority**: The repository is public and the owner forbids system details in it; a gate catches a slip before a push.

**Independent Test**: `test/evidence.test.cjs` with fixtures that contain each forbidden pattern, and a run over the real files that passes at HEAD.

**Acceptance Scenarios**:

1. **Given** a line "deployed to D01K900123" (the placeholder) or `sap.example.com`, **Then** the check passes.
2. **Given** "request DEVK912345" or `https://sapdev.corp.local:44300` or `10.1.2.3`, **Then** the check fails and names file and line.
3. **Given** the template filled with placeholders, **Then** the check passes.

### Edge Cases

- **A case fails** (for example a duplicate create replaces a competing file): the checklist's contingency section says which code path to disable and that the decision is the owner's (Open Decision D3); for transport failures `specs/020-reliability-0.3.3/close-transport-gate.patch` is the prepared change.
- **The owner is not allowed to name the release**: the template's release line reads "kept private by owner decision" until constitution VI is amended (Open Decision D1).
- **Basis forbids a case** (for example the duplicate-create race): recorded NOT RUN with "not authorised", never PASS.
- **Lockout**: M3 is never measured by repeated failed sign-ins; Basis states the `login/fails_to_user_lock` value; only "above 6" or "6 or lower" is recorded.
- **No authorised window before the release**: 0.4.0 stays open (FR-012); engineering of later jobs continues, and nothing public changes.
- **The parallel-read case cannot run** (no approved 50+ file BSP, or Basis does not confirm the lock threshold): LQ-P01 is NOT RUN and `READ_LIMIT` stays 1, with the limitation published (spec 035).
- **Existing documentation drift**: `SAP-UAT-GUIDE.md` still begins "Status: pending. No live request or modification performed during development." while `TEST-RESULTS.md` records the owner's DEV pass; spec 033 aligns that wording. This spec depends on spec 033's wording and only adds the checklist reference.

## Requirements

### Functional Requirements

- **FR-001**: `docs/live-qualification.md` MUST contain the Basis agreement list, read-only discovery first, stop rules, cases LQ-01 to LQ-NN grouped by the six scenario groups, the measurements M1 to M6, the private/public split per case, and the contingency section.
- **FR-002**: `docs/live-result-template.md` MUST define the public summary: version under test, date, owner statement, release line, one row per case (ID, generic title, outcome), measurement categories, and "evidence kept privately by the owner".
- **FR-003**: `docs/live-test-prompt.md` MUST instruct the laptop session to use the checklist and the template, keep its privacy rules unchanged, and add the measurement procedures.
- **FR-004**: The diagnostics report MUST add `bsp.listingFields` (names only) and per-file `storage`; it MUST remain GET only and scrubbed.
- **FR-005**: `test/evidence.test.cjs` MUST fail on host names, IP addresses, transport numbers and client parameters outside an allowlist of placeholders, in the public files named in User Story 3. It does not detect user, package or BSP names; those remain covered only by the laptop prompt's grep with the owner's private map.
- **FR-006**: No file in the repository may contain results of the private run other than what the owner copies from the filled template.
- **FR-007**: Nothing in this spec changes deployment behaviour, `TRANSPORT_DEPLOY` or `READ_LIMIT`.
- **FR-008**: Each scenario group of the checklist MUST list the evidence the roadmap requires for it:
  - Existing BSP and import: manifest ID, package, text and binary reads, safe names and remote extras compared with a known application; SE80 storage mode and the text-mode update behaviour.
  - Create and update: a new local BSP with folders and files; bytes and metadata verified; a real ETag update; a stale update and a duplicate-create race on disposable fixtures. Also the note "A 404 followed by POST alone does not prove create-only behaviour", and the contingency "disable the path if SAP replaces a competing create" (D3).
  - Delta and repeat: 200 originals plus preload; then edit two controllers and one view that affect the bundle and expect exactly four file bodies with the preload last; add one bundled file, remove it locally and verify the retained remote copy; repeat unchanged and expect zero mutations, counted by operation (not by HTTP method).
  - Conflict and interruption: SAP changed after the preview, and again between the file read and its PUT, each requiring a stop, a journal entry and the preserved external edit; then build failure, cancel mid-run, interrupted verification, retry and independent readback.
  - Transport: choose, enter, create, wrong package, lock and released request; SE09/SE10 inspection of the actual request and task after each successful run; object granularity and exceptions recorded; never release.
  - Runtime: the request result recorded separately from proof of runtime freshness.
- **FR-009**: The checklist MUST contain the case group "Parallel inventory (candidate build)" with case LQ-P01, which follows `PUBLISHING.md` "Parallel reads" steps 2 to 5 on an approved `$TMP` BSP with 50 or more files. It compares the preview lists of a `READ_LIMIT = 1` build and a private `READ_LIMIT = 6` test build, runs an Incremental deployment to Verified and an Import, and records Preview timings, refused requests (401, 403, 429, 5xx, timeout) and the session-log category (SM04/SM21, no values). The Basis answer of M3 belongs to the same decision. The public outcome is the parity evidence that spec 035 and the owner need before `READ_LIMIT` changes; the repository's constant stays 1 (FR-007).
- **FR-010**: The checklist MUST contain a section "Changed since the earlier DEV pass". It maps each code path changed by specs 023 to 033 to the case that rechecks it on the release candidate, for example pull of a newer local save, retry pinned to its journal, consent per file, ambiguous transport creation, preload guard and skip, projected capacity and the import handoff.
- **FR-011**: The result template MUST give every row the capability it qualifies and the evidence class of its result, and record the approved build only privately:
  - Capabilities, matching the 1.0 capability matrix: connection, import, create, update, delta, conflict, pull, transport recording, index, runtime, parallel inventory.
  - Evidence classes: owner-reported live, loopback mock, Simulation, editor host. A loopback or Simulation pass is never written as a live pass, and a case without a run reads NOT RUN or pending.
  - Approved build: the commit and the VSIX SHA-256 go into the private evidence. The public summary names only the extension version.
- **FR-012**: Without an authorised DEV window, milestone 0.4.0 stays open: `TEST-RESULTS.md` keeps the live qualification pending and no capability is described as live-qualified.

### Key Entities

- **Case**: ID, group, precondition, steps, expected, private evidence, public outcome.
- **Measurement**: ID (M1 to M6), question, method (extension command, log line, Basis answer), public category.

## Success Criteria

- **SC-001**: The owner can run the qualification from the checklist alone; the laptop session asks no question the checklist answers.
- **SC-002**: `test/evidence.test.cjs` passes at HEAD and catches every pattern in its fixture.
- **SC-003**: After the run, `TEST-RESULTS.md` has one new section in the template's form and nothing else from the run.
- **SC-004**: `bash factory/checks.sh` passes.

## Assumptions

- The owner has, or can get, written approval from Basis for a DEV window, a disposable BSP and local and transportable test packages.
- Claude Code runs on the owner's laptop with the extension, SAP GUI (SE09/SE10, SE80) and `~/fioriops-live/` outside the checkout, as `docs/live-test-prompt.md` already assumes.
- Spec 033 has aligned the public wording of the earlier DEV pass before this spec's docs are edited.
- The XML tokenizer in `src/xml.ts` reads a filestore listing's element and attribute names (it already parses listings in `parseListing()`).

## Problem Statement

The owner reports that the DEV cases of `docs/live-test-prompt.md` passed on one private system (`TEST-RESULTS.md`), but there is no per-case record, no measurement, and the release candidate has changed since (specs 023 to 033). Spec 022 phase 2 lists six questions only SAP can answer; two of them need facts the extension does not expose without raw output. The public files must not carry system details, and nothing checks that automatically.

## Goals & Non-Goals

**Goals**: a fixed, comparable qualification procedure; the data for all six measurements without raw server output; a gate against leaking system details; a public result format.

**Non-Goals**:

- Running the qualification (owner, laptop, Basis).
- Changing transport, parallel-read or deletion behaviour based on the results (each is a later owner decision; spec 035 for reads, spec 002's patch for transports).
- Amending constitution VI (protected file; owner decision D1).
- Any script that sends requests to SAP outside the extension.

## Proposed Architecture

```text
docs/live-qualification.md   checklist (public, contains no system data)
docs/live-result-template.md public summary format
docs/live-test-prompt.md     laptop prompt -> uses both
src/diagnostics.ts           inspectBsp(): listingFields, storage per file (read-only, scrubbed)
test/evidence.test.cjs       public-file scan in npm test
test/package.test.cjs        checklist completeness and prompt reference
```

## Alternatives Considered

1. **A measurement script that calls SAP directly.** Rejected: the live prompt forbids it, and raw responses would bypass the project's message and scrubbing rules.
2. **Log raw listing XML at debug level.** Rejected: constitution V and the SAP-message ADR forbid showing or logging raw server output.
3. **Keep results in a private branch.** Rejected: the repository is public; branches are public too.
4. **Scan with the owner's private map in CI.** Rejected: the map is private and must never reach GitHub; the gate scans for patterns instead, and the laptop prompt's grep with the private map stays the second line.

## Risks & Mitigations

- **False positives in the evidence check** (a public URL such as `https://code.visualstudio.com` in docs). Mitigation: an allowlist of public documentation hosts already linked in the docs (`github.com`, `marketplace.visualstudio.com`, `code.visualstudio.com`, `open-vsx.org`, `sap.com`, `help.sap.com`, `ui5.sap.com`, `www.npmjs.com`, `nodejs.org`, `dev.azure.com`, `accounts.eclipse.org`, plus `example.*`; at HEAD the public files link `github.com`, `open-vsx.org`, `marketplace.visualstudio.com`, `dev.azure.com` and `accounts.eclipse.org`); a new public link adds its host to the list in the same commit.
- **False negatives** (a system detail with no recognisable pattern). Mitigation: the laptop prompt's `grep -f private-map.txt` stays mandatory; the gate is a second line.
- **`listingFields` reveals something private**: names of XML elements and attributes are SAP's schema, not system data; values are never included.
- **Stale checklist** after later specs change flows. Mitigation: `test/package.test.cjs` pins the scenario groups; each spec that changes a flow named in a case updates the case.

## Open Decisions

- **D1. Constitution VI and the release name.** Spec 022 phase 3 recommends amending VI so the release may be given as a product line or "kept private by owner decision". Options: (a) amend (owner, ADR, `AGENTS.md`), template line "SAP release: <product line> or kept private by owner decision" (recommended); (b) keep VI, and the qualification cannot count as release evidence. The template supports both.
- **D2. Private evidence location.** Recommended: `~/fioriops-live/<version>/` on the owner's laptop (as the prompt already uses `~/fioriops-live/`), never synced to a shared drive without Basis approval.
- **D3. Contingency when a write case fails.** Options per failure: duplicate-create replaced a competing file → disable create-without-check (owner decision, new spec); stale ETag accepted → stop transport and update until a fix; transport case fails → apply `close-transport-gate.patch` and release. Recommended: the checklist lists these as owner decisions; no automatic change.
- **D4. Who may run Basis-only measurements (M3).** Recommended: the owner asks Basis in writing; only the category is recorded.

## Source Traceability

Sources: **Review** = the 0.3.4 code review and development plan to 1.0 (job 040-A, milestone 0.4.0, "Engineering rules for every job", "Verification and handoff"); **Plan** = the zero-rework execution plan (§1 guardrails, §4 module map for 0.4.0); **Scripts** = the additional review test scripts (Script 7 applies to every job). Status: Covered (already in the draft), Fixed (added or completed in this revision), Departs (deliberate, with the reason), N/A.

| Source                            | Item                                                                                                                                                                                                                    | Spec ref                                              | Status  | Note                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------- |
| Review 040-A                      | Start from the earlier DEV pass; recheck changed code paths on the actual release candidate                                                                                                                             | FR-010                                                | Fixed   | New "Changed since the earlier DEV pass" section maps specs 023 to 033 to cases                     |
| Review 040-A                      | Follow spec 022 phases 2 and 3, spec 021 phase E and the private workflow in `docs/live-test-prompt.md`                                                                                                                 | FR-003, Phase 3                                       | Covered |                                                                                                     |
| Review 040-A                      | Explicitly authorised DEV only; agree with Basis on release, client, disposable BSP, local and transportable packages, accounts, allowed operations, window, manual cleanup                                             | US1, FR-001                                           | Covered |                                                                                                     |
| Review 040-A                      | Read-only discovery first; stop on unexpected mutation, authorisation or target                                                                                                                                         | US1 scenario 3, FR-001                                | Covered |                                                                                                     |
| Review 040-A                      | Never put credentials, customer source, personal names or internal URLs in evidence                                                                                                                                     | US3, FR-005, FR-006                                   | Covered | Names have no pattern: the laptop grep with the private map stays the first line (documented limit) |
| Review 040-A table                | Existing BSP and import: manifest ID, package, text and binary reads, safe names, remote extras, SE80 storage mode, text-mode update                                                                                    | FR-008                                                | Fixed   | Draft named the group only                                                                          |
| Review 040-A table                | Create and update: bytes and metadata, real ETag update, stale update, duplicate-create race; "404 then POST alone is no proof"; disable an unsafe path                                                                 | FR-008, D3                                            | Fixed   | Disabling a path stays an owner decision (D3)                                                       |
| Review 040-A table                | Delta and repeat: 200 originals plus preload; two controllers and one view give exactly four bodies, preload last; bundled file added then removed locally keeps its remote copy; unchanged repeat gives zero mutations | FR-008                                                | Fixed   | Mutations counted by operation                                                                      |
| Review 040-A table                | Conflict and interruption: SAP changed after preview and between read and PUT (stop, journal, preserved edit); build failure, cancel, interrupted verification, retry, independent readback                             | FR-008                                                | Fixed   |                                                                                                     |
| Review 040-A table                | Transport: eleven Feature 12 scenarios plus the two 0.3.3 cases; choose, enter, create, wrong package, lock, released request; SE09/SE10 after each success; object granularity and exceptions; never release           | US1 scenario 1, FR-008, Phase 3 (LQ-T01 to LQ-T13)    | Fixed   | Draft lacked SE09/SE10 per run, granularity and the sub-cases                                       |
| Review 040-A table                | Runtime: index enabled, disabled, unavailable, denied; standalone and Launchpad URLs, client, intent, debug sources; request result is not proof of runtime freshness                                                   | Phase 3, FR-008                                       | Covered |                                                                                                     |
| Review 040-A                      | Six private measurements: stale timestamp ETag, cookie session, failed-sign-in margin, idle closure, listing version metadata, text versus binary                                                                       | US2, FR-004, Phase 3 (M1 to M6)                       | Covered |                                                                                                     |
| Review 040-A                      | Do not test lockout by repeated failures; Basis confirms the policy                                                                                                                                                     | Edge case "Lockout", D4                               | Covered |                                                                                                     |
| Review 040-A                      | Record the approved build internally; publish only approved summaries                                                                                                                                                   | FR-002, FR-011                                        | Fixed   | Commit and VSIX SHA-256 private; public names the version only                                      |
| Review milestone 0.4.0            | Qualify capabilities individually                                                                                                                                                                                       | FR-011                                                | Fixed   | Capability column matching the 1.0 matrix                                                           |
| Review milestones                 | Keep a milestone open if live evidence is unavailable                                                                                                                                                                   | FR-012, edge case                                     | Fixed   |                                                                                                     |
| Review 036-D                      | Approved public wording; keep the transport decision; review the gate-closing patch if live validation fails                                                                                                            | Assumptions (spec 033), D3, edge case "A case fails"  | Covered |                                                                                                     |
| Plan §4 (0.4.0)                   | Never raise `READ_LIMIT` above 1 until 040-A records the Basis lock margin and 1-versus-6 parity on a 50+ file live BSP                                                                                                 | FR-007, FR-009 (LQ-P01), M3                           | Fixed   | Draft left parity to an optional prompt section                                                     |
| Plan §4 (0.4.0)                   | Keep read-reduction options B and C gated on live listing ETag/timestamp evidence                                                                                                                                       | M5 (`listingFields`), Non-Goals                       | Covered |                                                                                                     |
| Plan §1.2 rule 8, Review handoff  | Owner-reported, loopback, Simulation and release-qualified evidence kept distinct; a missing system is pending; loopback never replaces live                                                                            | FR-011, FR-012                                        | Fixed   |                                                                                                     |
| Review engineering rules          | Diagnostics and preview cause zero SAP mutations                                                                                                                                                                        | US2 scenario 3, FR-004, Phase 1 test "still GET only" | Covered |                                                                                                     |
| Plan §1, Review engineering rules | Every-job rules (failing first, length headroom, boundaries, digests, messages, collision-proof tests, coupled docs and patch, protected files, trace review, handoff report)                                           | Detailed Implementation Plan › Every-job guardrails   | Fixed   | Draft relied on them implicitly                                                                     |
| Scripts, Script 7                 | `review-zero-rework-gate.cjs --assert` passes, including its R8 check (no "live-verified transport deployment" claim without `TEST-RESULTS.md` evidence)                                                                | Every-job guardrails, SC-004                          | Fixed   | Passes at HEAD (0 failures, 4 hotspot warnings in functions this job does not touch)                |
| Scripts 1 to 6                    | No probe targets 040-A                                                                                                                                                                                                  | —                                                     | N/A     | The live run is outside every probe                                                                 |

## Detailed Implementation Plan

### Target Scope & File Boundary

Created:

- `docs/live-qualification.md`
- `docs/live-result-template.md`
- `test/evidence.test.cjs`

Modified:

- `docs/live-test-prompt.md`
- `src/diagnostics.ts` (`inspectBsp()`)
- `test/filestore.test.cjs` (diagnostics cases)
- `test/package.test.cjs` (checklist and prompt assertions)
- `SAP-UAT-GUIDE.md` (section D: one paragraph pointing to the checklist; re-verify after spec 033, which owns the status wording)
- `PUBLISHING.md` (missing-evidence list points to the checklist), `CHANGELOG.md` (Unreleased)

Not touched: `TEST-RESULTS.md` (the owner adds the summary after the run), `.specify/memory/constitution.md`, `src/cts.ts`, `src/filestore.ts`, `README.md`, `specs/020-reliability-0.3.3/close-transport-gate.patch`.

`.vscodeignore` is an allowlist: the new `docs/` files are not listed and do not ship; the gate's VSIX check already fails on any `docs/` file except demo GIFs.

### Phase 1 · Diagnostics fields

`src/diagnostics.ts`:

- New exported pure function `listingFields(xml: string): string[]`: iterate `tokens(xml)` (from `src/xml.ts`); inside the first `entry` element (`tokens()` yields local names without prefixes, so detect it by `t.name === "entry"` and track depth by `open`/`close` tokens with that name; an `open` token with `empty: true` does not change depth), collect `t.name` (the `entry` element itself included) of every opening element and every key of `t.attrs`; stop at the end of that entry; return the sorted unique list, at most 50 names, each at most 60 characters (longer names dropped).
- `inspectBsp()`: after `list()` succeeds and before reading files, one more read of the root listing: `const root = await s.read(contentUrl(bsp, ""), "application/atom+xml")`; when `root.status === 200`, `fields = listingFields(root.body.toString("utf8"))`, else `fields = []` (declared `let fields: string[] = []`; the report's key is `listingFields: fields`); failures caught into `readErrors[""]` with `message(e)`. Import `contentUrl` from `src/filestore.ts`.
- Per file: `storage: r.headers.etag === undefined ? "unknown" : storedAsBinary(r.headers.etag) === true ? "binary" : storedAsBinary(r.headers.etag) === false ? "text" : "unknown"` (import `storedAsBinary`).
- Report gains `listingFields` in the `bsp` object; the whole report still passes `scrub()`.

Tests, `test/filestore.test.cjs` (failing first):

- "diagnostics: listing field names without values" — mock listing with attribute values `"SECRETVALUE"` and an element text `"HIDDENTEXT"`; assert the names and that `JSON.stringify(report)` contains neither value.
- "diagnostics: listing field names are local names" — `listingFields('<atom:feed xmlns:atom="x"><atom:entry><atom:link href="a" rel="b" type="c"/><atom:title>t</atom:title><atom:updated>u</atom:updated></atom:entry><atom:entry><atom:extra/></atom:entry></atom:feed>')` deep-equals `["entry", "href", "link", "rel", "title", "type", "updated"]` (no `extra`: only the first entry counts).
- "diagnostics: storage kind from the ETag form" — 14-digit, 32-hex, other, missing.
- "diagnostics: still GET only" — the mock records methods; only `GET`.

### Phase 2 · Evidence gate

`test/evidence.test.cjs`:

- Files: `TEST-RESULTS.md`, `README.md`, `USER-GUIDE.md`, `SAP-UAT-GUIDE.md`, `PUBLISHING.md`, `CHANGELOG.md`, `TROUBLESHOOTING.md`, `SECURITY.md`, and every `*.md` under `docs/` (recursive, `fs.readdirSync` with `withFileTypes`).
- Exported `scan(text)` in the test file returns findings `{ line, kind, match }`:
  - `host`: `https?://([^/\s)>"']+)` whose host matches `^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$` (case-insensitive; placeholders such as `https://...` are not hosts) and whose host (port stripped) is not in the allowlist of the Risks section and does not end with `.example.com`, `.example.org`, `example.com`, `example.org`, and is not `localhost`, `127.0.0.1`.
  - `ip`: `\b(\d{1,3}\.){3}\d{1,3}\b` except `127.0.0.1` and version-like matches inside a word containing letters (`\bv?\d+\.\d+\.\d+\.\d+\b` preceded by `v` is skipped).
  - `transport`: `\b[A-Z][A-Z0-9]{2}K9\d{5}\b` except the placeholder range `D01K9001\d\d` (covers `D01K900123` and the fake server's `D01K900100` onward); `SIMK\d+` never matches this pattern.
  - `client`: `sap-client=\d{3}` except `sap-client=100` and `sap-client=000` (documented examples).
- Tests:
  - "evidence scan: placeholders pass" (fixture lines with `sap.example.com`, `D01K900123`, `127.0.0.1`, `sap-client=100`).
  - "evidence scan: real-looking details fail" (fixture lines with `DEVK912345`, `https://sapdev.corp.local:44300`, `10.1.2.3`, `sap-client=321`).
  - "public files hold no system details" (runs `scan` over the real files; on failure prints `file:line kind match`).

Run it at HEAD before Phase 3; fix any finding only by adding a genuine public documentation host to the allowlist (with a comment naming the file that links it) or, for an actual leak, by stopping and reporting to the owner.

### Phase 3 · Checklist, template, prompt

`docs/live-qualification.md` sections (exact headings): "Before the run (with Basis)", "Read-only discovery", "Stop rules", "Cases" with subsections "Existing BSP and import" (LQ-01..), "Create and update", "Delta and repeat", "Conflict and interruption", "Transport" (the eleven Feature 12 scenarios as LQ-T01..T11 plus LQ-T12 "Preview and conflicts-only plans create no request", LQ-T13 "An unused request after cancel is reported"), "Runtime" (index enabled/disabled/unavailable/denied, standalone and Launchpad URLs, client, intent, debug sources; "the request result is not proof of runtime freshness"), "Measurements" (M1 stale timestamp ETag refused: change the file on SAP between the extension's read and its PUT on a disposable fixture, expect a stop; M2 session kept by cookie: the log's request count with and without a repeated operation in one session; M3 failed-sign-in margin: Basis answer only; M4 idle connection closure: a second operation after 5, 15 and 30 minutes idle, outcome only; M5 listing version metadata: `listingFields` from diagnostics; M6 text versus binary: `storage` from diagnostics and SE80 inspection), "Contingency" (Open Decision D3 options), "Privacy" (the prompt's rules restated by reference, not copied). Every case uses placeholders `SYSTEM`, `PKG`, `BSP1`, `BSP2`, `REQ1`, `USER_OTHER`.

Two more sections follow "Runtime": "Parallel inventory (candidate build)" with LQ-P01 (FR-009) and "Changed since the earlier DEV pass" (FR-010). Each group lists the evidence items of FR-008 as checkboxes.

`docs/live-result-template.md`: a Markdown block to copy into `TEST-RESULTS.md`, with the fields of FR-002 and the outcome legend.

`docs/live-test-prompt.md`: Step 1 becomes "Read `docs/live-qualification.md` and copy its cases into ~/fioriops-live/test-cases.md; do not invent cases"; Step 3's `public-summary.md` must follow `docs/live-result-template.md`; privacy and safety rules unchanged; section F (parallel reads) becomes LQ-P01 of the checklist: still run only with the owner's agreement and recorded NOT RUN without it, and pointing to spec 035's bench for the loopback comparison numbers.

`test/package.test.cjs` new test "the live qualification checklist covers the scenario groups and measurements, and the prompt uses it": asserts headings of the six groups, `LQ-T01` to `LQ-T13`, `M1` to `M6` in the checklist, and the checklist and template file names in the prompt.
The same test also asserts:

- the heading "Parallel inventory (candidate build)" and `LQ-P01` (FR-009), and the heading "Changed since the earlier DEV pass" (FR-010);
- the evidence phrases of FR-008: "404 followed by POST", "exactly four", "preload last", "retained remote copy", "zero mutations", "between the file read and its PUT", "SE09", "never release", "runtime freshness";
- in `docs/live-result-template.md`: a capability column, the four evidence classes and the sentence "Approved build: kept privately".

A second new test, "the result template never states a live pass without an evidence class", checks that every outcome row of the template's example table has a non-empty evidence-class cell.

`SAP-UAT-GUIDE.md` section D: add "The qualification of a release candidate follows `docs/live-qualification.md`." `PUBLISHING.md`: the missing-evidence list item for the live run names the checklist. `CHANGELOG.md` Unreleased: diagnostics fields; qualification checklist.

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
  npm run build && node --test test/filestore.test.cjs test/evidence.test.cjs test/package.test.cjs
  bash factory/checks.sh
  node "$PROBES/review-zero-rework-gate.cjs" --assert
  ```

  The zero-rework gate must report 0 failures and no new hotspot warning for a function this job touched.

- **Handoff**: the roadmap's seven-part report (job and commit; outcome; files and decisions; criteria → tests → results; SAP mutations and local data; skipped checks and evidence still needed; risks and next job).

### Test Plan summary

| File                      | Test                                                                                               | Asserts                   |
| ------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------- |
| `test/filestore.test.cjs` | listing field names, storage kind, GET only                                                        | phase 1                   |
| `test/evidence.test.cjs`  | placeholders pass, details fail, public files clean                                                | phase 2                   |
| `test/package.test.cjs`   | checklist completeness (groups, evidence phrases, LQ-P01, changed-since section), prompt reference | phase 3, FR-008 to FR-010 |
| `test/package.test.cjs`   | template capability column, evidence classes, private build line                                   | FR-011                    |
