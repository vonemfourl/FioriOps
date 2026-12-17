# Feature Specification: An unconfirmed transport request creation is remembered, never repeated blindly

**Feature Branch**: `028-ambiguous-transport-creation`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4 (finding R4, job 035-F): when `POST /sap/bc/adt/cts/transports` answers HTTP 201 with an unexpected body, an oversized 200, a server error, or the connection drops after the request was sent, FioriOps says "Transport request was not created" and keeps nothing. SAP may have created the request. The next Deploy offers **Create new transport request…** again without a word, so a second, orphaned workbench request can follow. `createTransport()` in `src/cts.ts` treats every unparsed answer as a refusal; `chooseRequest()` in `src/deployment.ts` records the number only after parsing (`tx.made`), and the journal starts later still.

## Problem Statement

Creating a transport request is the only write to CTS that FioriOps makes. Its answer is read by `parseCreated()`, which accepts exactly `/com.sap.cts/object_record/<request>`. Everything else is reported as "not created", although a reply that arrives after SAP processed the request (a changed answer format, a proxy that rewrites the body, a timeout after the commit) proves nothing either way. The reviewer reproduced this with a loopback server that created the request and answered `201 <created trkorr='…'/>`: the extension showed "Transport request was not created: unexpected answer". Nothing records the attempt, so neither the user nor the next run knows to look in SE09 or SE10 first.

## Goals

- Separate three outcomes of a confirmed creation: definitely not created, created with a known number, and unknown.
- On an unknown outcome, stop before anything is uploaded, say that SAP did not confirm the result, and point to SE09 or SE10.
- Remember the attempt (time, SAP user, description; no secret) in workspace state before the request is sent, so a restart cannot lose it.
- On the next run for the same system, client, package and BSP, show the earlier attempt at the request choice, and ask the user to pick from SAP's current list. Never create a request again by itself, and never pick a request by its description.

## Non-Goals

- Finding the created request automatically (by description, owner or time). The user decides.
- Deleting, releasing or changing requests. Constitution IV stays as it is.
- Simulation's simulated requests: they cannot be ambiguous.
- A live SAP test. Behaviour is tested against the loopback mocks only and labelled so.

## User Scenarios & Testing

### User Story 1 - An unclear answer stops the run before any upload (Priority: P1)

A developer deploys to a transportable package and chooses **Create new transport request…**. SAP answers 201 with a body FioriOps cannot read, or the connection drops after the request was sent.

**Why this priority**: The run must not go on with an unknown request, and must not claim the request was not created.

**Independent Test**: Loopback SAP that creates the request and then answers in one of the unclear ways; count the creation requests, the filestore writes, and read the message.

**Acceptance Scenarios**:

1. **Given** a creation answered with `201` and an unknown body, `200` with a body over 4,096 bytes, `500`, a dropped connection, or no answer before the connection's timeout, **When** the run continues, **Then** it stops before the confirmation of the deployment, no filestore request writes anything, exactly one creation request was sent, and the error reads "SAP did not confirm whether the transport request was created in package ZDEMO. Nothing was uploaded. Check SE09 or SE10 for a new request, then deploy again and choose it from the list."
2. **Given** the same, **Then** no message says the request was not created, and none says a request "was created for this deployment".
3. **Given** the same, **Then** the log has one line with the HTTP status or the session's fixed error text, never the body.

### User Story 2 - The next run warns and lets the user pick the request (Priority: P1)

**Acceptance Scenarios**:

1. **Given** an unconfirmed creation in this workspace, and VS Code restarted, **When** the developer deploys to the same system, client, package and BSP, **Then** the request choice is always shown (also for a run that would otherwise reuse the last request), its placeholder starts with "An earlier transport request \"ZAPP: test\" (YYYY-MM-DD HH:MM UTC) got no clear answer from SAP", and the log holds the same sentence.
2. **Given** that choice, **When** the developer picks a listed request or enters a number, **Then** that request is used and the warning is cleared.
3. **Given** that choice, **When** the developer picks **Create new transport request…**, **Then** the confirmation reads "Create another transport request on DEV 100?" and its detail starts with the warning; a confirmed creation that SAP confirms clears the warning.

### User Story 3 - A definite refusal stays a refusal (Priority: P2)

**Acceptance Scenarios**:

1. **Given** a creation answered `400`, `401`, `403`, `404`, `409` or `429`, **Then** the message stays "Transport request was not created: HTTP <status>" and the remembered attempt is restored to what it was before (none, or the earlier unconfirmed one).
2. **Given** a cancelled confirmation of the creation, **Then** nothing is sent and nothing is remembered.
3. **Given** a closed release gate or an invalid description, **Then** nothing is sent and nothing is remembered.

### Edge Cases

- **CSRF resend.** `SapSession.cts()` sends the creation a second time only when the first answer is `403` with `x-csrf-token: Required`. SAP's CSRF check refuses before the request reaches CTS, so that resend completes one attempt; it is not a repeat of an unconfirmed creation. No other answer is resent.
- **A sign-in page answered with 200.** For a POST the session does not recognise a sign-in page; a `200` HTML body is not a creation answer, so it is unconfirmed. Before, it was "not created" (`test/session.test.cjs`). Safe side: the user checks SE09 once.
- **A redirect or a proxy that asks for authentication.** The session rejects them with its fixed texts. Whether SAP processed the request behind them is unknown: unconfirmed.
- **Connection edited.** An edit gives the connection a new id (`dropKeys()` in `src/connections.ts`), so the attempt is keyed by address and client, not by connection id: an edit that keeps both keeps the warning. A deleted connection leaves its entry; it is read only for that address and client again.
- **Package now local or BSP locked.** The request choice is not shown in those cases (`c.local`, `c.locked`); the entry stays and the log line is written when the package is transportable.
- **Two windows.** Workspace state is per window and folder. Another workspace does not see the warning (Open Decision 1).
- **A timeout during the POST.** The session reports "Network timeout" after the request left: unconfirmed, tested at command level with a server that never answers.
- **A failure before the POST left** (the token fetch times out, the host is unreachable). The session's error does not say whether the POST was sent; such texts count as unconfirmed. Safe side: one look into SE09.
- **Cancellation during the creation.** The progress "Creating transport request" is not cancellable (`newRequest()`, as `chooseRequest()` today), so a sent creation cannot be abandoned half-way; a cancel at the confirmation sends nothing (US3).
- **Second unclear answer.** A second attempt that is also unconfirmed replaces the entry with its own time and description.

## Requirements

### Functional Requirements

- **FR-001**: Before the creation request is sent, and after the gate and the request body are checked, the attempt MUST be stored in workspace state under a key derived from the connection's address, client, package and BSP, as `{ ts, user, text }` (epoch milliseconds, SAP user name, the checked description). No password, token, cookie or SAP answer is stored.
- **FR-002**: An answer MUST be classified as created only for status `200` or `201` with a body of at most 4,096 bytes that matches `/com.sap.cts/object_record/<request>`.
- **FR-003**: An answer MUST be classified as definitely not created for status 400 to 499 except 408, for every failure before the request is sent (gate, body checks, failure to store the attempt), and for a thrown session error whose text is one of `Authentication failed or expired`, `Missing authorization`, `Unsupported service` or `Unexpected HTTP <n>`: `SapSession.cts()` returns every reply to the POST itself, so these texts can only come from the CSRF token fetch before it or from a session already refused, when nothing was sent.
- **FR-004**: Every other outcome MUST be unconfirmed: other `2xx`, `408`, `5xx`, any other status, a reply body that fails FR-002, and every other error thrown while the request is sent or answered (timeout, connection, TLS, size, redirect, proxy, sign-in).
- **FR-005**: On created, the entry MUST be removed and the run goes on as before (`tx.made`, log, notification). On definitely not created, the entry MUST be put back to its value before this attempt. On unconfirmed, the entry MUST stay and the run MUST stop with a `Shown` error of the fixed text in User Story 1, before the writing repository, the journal or any filestore request.
- **FR-006**: While an entry exists for the target, `chooseRequest()` MUST show the request choice even when it would reuse the last request, MUST put the warning first in the placeholder and in the log, and MUST remove the entry once the user picks a listed request or enters a valid number.
- **FR-007**: With an entry present, the creation confirmation MUST say "Create another transport request on …?" and start its detail with the warning.
- **FR-008**: FioriOps MUST NOT send the creation request again on its own after an unconfirmed outcome, and MUST NOT choose a request by its description.
- **FR-009**: The patch `specs/020-reliability-0.3.3/close-transport-gate.patch` MUST still apply (`git apply --check`), so `src/cts.ts` lines from `const MAX_REQUESTS` to the first line of `gated` stay unchanged.
- **FR-010**: The stored description MUST pass `plain()` again when `pendingNote()` builds the warning, because the quick-pick placeholder and the modal detail do not pass the adapter's `guard()` (only notification titles do).
- **FR-011**: The next run MUST read SAP's request list afresh before the warning is shown: `chooseRequest()` takes it from `tx.seen.check`, which is new for every run, so a request SAP created meanwhile is listed. FioriOps never matches it to the attempt.

### Key Entities

- **Pending creation**: workspace state value `{ ts: number; user: string; text: string }` under `"ctsPending" + hash(JSON.stringify([url, client, pkg, bsp]))`. Created before the POST, removed on a confirmed creation or the user's choice of a request, restored after a definite refusal. No expiry.
- **Unconfirmed**: an error class (subclass of `Shown`) with the fixed message, the HTTP status when there was one, and the thrown error as `cause`.

## Success Criteria

- **SC-001**: For each unclear answer of the loopback SAP (201 unknown body, 200 oversized, 500, dropped connection, no answer until the timeout): one creation request, zero filestore writes, the unconfirmed message, the entry stored.
- **SC-002**: A restarted editor that shares only the workspace state shows the warning at the request choice, and picking the request SAP created deploys into it with zero further creation requests.
- **SC-003**: `node --test test/cts.test.cjs` covers every row of the classification table; the existing creation, gate and unused-request tests pass.
- **SC-004**: `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch` passes, and all golden traces in `test/traces/` are unchanged.
- **SC-005**: Run from the repository root, `node $PROBES/review-cts-and-preload.cjs` prints PASS for `035-F.1 honest CTS uncertainty message (201 unrecognised body)`, `035-F.1 honest CTS uncertainty message (200 oversized >4096B body)` and `035-F.2 command-level CTS 201 ambiguity halts writes and never falsely denies creation`. Its `--assert` exit code becomes 0 only after specs 029 (035-G) and 030 (036-A), whose checks share the script. `node $PROBES/review-zero-rework-gate.cjs --assert` exits 0.

## Assumptions

- The reply format of a successful creation is as `@sap-ux/axios-extension` reads it (already the basis of `parseCreated()`); no live answer has been recorded (constitution VI).
- SAP's CSRF refusal happens before CTS processes a request.
- Spec 024 (job 035-B) lands first and may change how a retry pins its request; steps in `chooseRequest()` are marked "re-verify after spec 024".

## Proposed Architecture

- `src/cts.ts` owns the classification and the entry's key and text: `createTransport()` keeps its signature and gains an optional `before` hook that runs after the checks and before the POST. It returns the number, throws `Shown` for a definite refusal, and throws `Unconfirmed` otherwise. Helpers `pendingKey()`, `pendingNote()` and the `Pending` type live there too. `cts.ts` stays headless: it receives the hook, it does not hold the state.
- `src/deployment.ts`: the creation branch of `chooseRequest()` moves into `newRequest()` (Phase 1); `newRequest()` passes the hook that stores the entry, and removes or restores it after the answer. `chooseRequest()` reads the entry for the warning and the forced choice.
- The run already stops on a thrown error in `chooseRequest()` (called from `chooseWriter()`, before `newJournal()`), so nothing new is needed to stop before upload.

## Alternatives Considered

- **Find the created request by its description in the next transport check.** Rejected: descriptions are free text and often repeated ("ZAPP: fix"); a wrong match records changes in a colleague's request. The review forbids it.
- **Repeat the creation automatically after an unclear answer.** Rejected: it is exactly how duplicates arise.
- **Keep the attempt in memory only.** Rejected: a restart, a crash or another command loses it, and the reviewed risk is a later run.
- **Store the entry in global state.** Rejected as default: other workspaces would show a warning for applications they never deployed; listed as Open Decision 1.
- **Key the entry by connection id**, as the review suggests. Rejected: editing a connection gives it a new id (`dropKeys()`), so the warning would disappear on an edit that keeps the same system.
- **Treat a 200 HTML answer as a sign-in page and therefore definitely not created.** Rejected: the session cannot tell a sign-in page from another HTML body for a POST; the cost of "unconfirmed" is one look into SE09.
- **Change `SapSession.send()` to report whether bytes left the socket.** Rejected: it would split network errors into "sent" and "not sent" for one call site, in a 116-line function; an earlier failure in the same run (transport check, discovery) already catches an unreachable host.

## Risks & Mitigations

| Risk                                                                            | Mitigation                                                                                                                                                                                 |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A request that was not created leaves a warning until the user picks a request. | One extra look into SE09; the warning names the time and description.                                                                                                                      |
| The stored description is user text.                                            | It passed `requestText()` (1–60 characters, one line); `pendingNote()` passes it through `plain()` (FR-010), since the placeholder and the modal detail bypass the adapter's `guard()`.    |
| Changing `src/cts.ts` breaks the closed-gate patch.                             | FR-009; checked by `test/package.test.cjs` and once more by hand in Phase 2. Verified in a scratch copy on 2026-12-17 that lines added above and below the gate keep the patch applicable. |
| A unit test pinned the old "not created" text for a 200 sign-in page.           | That test changes to expect `Unconfirmed`; the behaviour change is listed in CHANGELOG.                                                                                                    |
| Duplicate request when the user ignores the warning and creates another.        | The confirmation says "Create another" and names the earlier attempt; the user decides.                                                                                                    |

## Open Decisions

1. **Where the entry lives.** (a) Workspace state (default; per workspace, as the review proposes). (b) Global state, so every window warns for that system and package. Recommended: (a).
2. **Key granularity.** (a) Address, client, package and BSP (default). (b) Address, client and package: also warns when the next run names another BSP in that package. Recommended: (a), as the request REF names the BSP.
3. **Expiry.** (a) None (default): cleared only by a choice or a confirmed creation. (b) Dropped after 30 days. Recommended: (a).

## Source Traceability

Sources: **Review** = the owner's 0.3.4 review ("FioriOps", section 035-F, the release table, "Engineering rules for every job", "Verification and handoff"); **Plan** = "Zero-Rework Execution Plan for Claude" (§1.1 budget table, §1.2 the 8 rules, job 035-F, §5 master prompt); **Scripts** = "Additional Verification & Gate Test Scripts" (gap matrix, Script 5 `review-cts-and-preload.cjs`, Script 7 `review-zero-rework-gate.cjs`, per-job command sequence). Probe results at HEAD `e1d65b9`: both 035-F.1 checks FAIL ("Transport request was not created: unexpected answer"), 035-F.2 FAIL (SAP created `D01K900777`, zero filestore writes, but "was not created" shown).

| Source  | Item                                                                                                               | Spec ref                                                                   | Status               | Note                                                                                                                                                                                                                                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Review  | Observed: 201 with an unexpected body gives "Transport request was not created"                                    | US1, FR-002, FR-004                                                        | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | "Persist a minimal pending operation before the confirmed POST"                                                    | FR-001, Key Entities                                                       | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | "Separate definite rejection, confirmed ID and unknown outcome"                                                    | FR-002, FR-003, FR-004                                                     | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | "For unknowns, stop before uploading"                                                                              | FR-005, SC-001                                                             | Covered              | Stops in `chooseRequest()`, before `chooseWriter()` returns and before `newJournal()` (`run` order in `src/deployment.ts`).                                                                                                                                                                         |
| Review  | "direct the user to refresh requests and check SE09/SE10"                                                          | US1 text, FR-006, FR-011                                                   | Covered (added)      | FR-011 states that the next run reads SAP's request list afresh.                                                                                                                                                                                                                                    |
| Review  | "Never infer identity from the description alone"                                                                  | FR-008, Non-Goals                                                          | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | Test malformed success response                                                                                    | cts test `only a readable number …`, live 201                              | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | Test oversized success response                                                                                    | cts test (5,000 bytes; valid number + padding), live 200                   | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | Test lost replies                                                                                                  | live `"hangup"`, live `"stall"`                                            | Covered (added)      | The timeout case was unit-only; a live case with a server that never answers was added.                                                                                                                                                                                                             |
| Review  | Test restart                                                                                                       | live `after a restart the attempt is named …`                              | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | Test cancellation                                                                                                  | live `a cancelled creation …`, edge case                                   | Covered (added)      | Edge case now cites that the creation progress has no `cancellable` (`chooseRequest()` in `src/deployment.ts`).                                                                                                                                                                                     |
| Review  | Test known unused requests                                                                                         | existing `live transport: a request created and then not used is reported` | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | "Assert no automatic repeat of an ambiguous creation"                                                              | FR-008, `created.length === 1` in live tests                               | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | Engineering rules: "never … retry an ambiguous write blindly"; count mutations by operation                        | FR-008, live assertions on `seen`                                          | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | Engineering rules: secrets only in SecretStorage; no raw server responses                                          | FR-001, US1 scenario 3                                                     | Covered              | No answer body is stored or logged; the log gives the status or `message()`.                                                                                                                                                                                                                        |
| Review  | Engineering rules: `Shown`/`ensure()`, `message()`, `plain()`                                                      | Key Entities (`Unconfirmed`), FR-010                                       | Covered (added)      | FR-010: the stored description passes `plain()` again in `pendingNote()`.                                                                                                                                                                                                                           |
| Review  | Never release a request (constitution IV)                                                                          | Non-Goals                                                                  | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | Evidence: mocks only, labelled                                                                                     | Non-Goals, CHANGELOG text                                                  | Covered              |                                                                                                                                                                                                                                                                                                     |
| Review  | Verification and handoff report                                                                                    | Gate                                                                       | Covered (added)      |                                                                                                                                                                                                                                                                                                     |
| Plan    | §1.1: `chooseRequest()` 125/150, extract first                                                                     | Phase 1 (`newRequest()`)                                                   | Covered              |                                                                                                                                                                                                                                                                                                     |
| Plan    | §1.1: "Extract pending-creation reconciliation into `src/cts.ts`"                                                  | Proposed Architecture                                                      | Deliberately departs | Classification, key and warning text live in `src/cts.ts`; reading and writing workspace state stays in `newRequest()`/`chooseRequest()` of `src/deployment.ts`, because `createTransport()` in `src/cts.ts` receives only a `TransportCreator` and no `Ctx`; the `before` hook keeps it stateless. |
| Plan    | Trap: nothing persisted; the next Deploy offers Create again without warning                                       | US2, FR-006, FR-007                                                        | Covered              |                                                                                                                                                                                                                                                                                                     |
| Plan    | Fix 1: marker key `pendingTransport:<profileId>:<pkg>:<bsp>`                                                       | Key Entities                                                               | Deliberately departs | Keyed by address, client, package and BSP: `manage()` in `src/connections.ts` gives an edited connection a new `randomUUID()` id and calls `dropKeys()` for the old one, so an id key would lose the warning on an edit.                                                                            |
| Plan    | Fix 1: timestamp, user, sanitized description, never credentials; in `workspaceState`; immediately before the POST | FR-001, FR-010                                                             | Covered              |                                                                                                                                                                                                                                                                                                     |
| Plan    | Fix 2: definite non-creation (guard, 400/401/403/404) clears the marker                                            | FR-003, FR-005                                                             | Deliberately departs | Restored to its value before this attempt instead of cleared: clearing would erase an earlier unconfirmed attempt that is still open. Without an earlier entry the result is the same (no key).                                                                                                     |
| Plan    | Fix 2: confirmed creation clears the marker, records `tx.made`                                                     | FR-005                                                                     | Covered              |                                                                                                                                                                                                                                                                                                     |
| Plan    | Fix 2: ambiguous = 2xx unparseable/oversized, 5xx, drop or timeout after bytes left                                | FR-004                                                                     | Covered              |                                                                                                                                                                                                                                                                                                     |
| Plan    | Fix 2: network errors before the bytes left                                                                        | FR-004, edge case                                                          | Deliberately departs | Counted as unconfirmed: `send()` in `src/session.ts` maps every socket error to one fixed text and does not report whether the body was written (see Alternatives). Safe side.                                                                                                                      |
| Plan    | Fix 2: stop before upload, `Shown` message, SE09/SE10, choose the newly listed request next run                    | FR-005, FR-006                                                             | Covered              |                                                                                                                                                                                                                                                                                                     |
| Plan    | Fix 2: next run refreshes `transportCheck`; banner in `chooseRequest`                                              | FR-011, FR-006                                                             | Covered (added)      | The "banner" is the first sentence of the quick-pick placeholder and a log line.                                                                                                                                                                                                                    |
| Plan    | Fix 2: never auto-match by description, never auto-repost                                                          | FR-008                                                                     | Covered              |                                                                                                                                                                                                                                                                                                     |
| Plan    | Tests: 201 malformed, 200 > 4096 bytes, hangup/timeout, restart with marker, unused-request reporting              | Test Plan                                                                  | Covered (added)      | Timeout at command level added.                                                                                                                                                                                                                                                                     |
| Plan    | Factory surfaces `code`, `security`                                                                                | Gate                                                                       | Covered (added)      |                                                                                                                                                                                                                                                                                                     |
| Plan    | Rule 1: headless, no `vscode` in `cts.ts`                                                                          | Proposed Architecture                                                      | Covered              |                                                                                                                                                                                                                                                                                                     |
| Plan    | Rule 2: raw vs normalised digests                                                                                  | —                                                                          | Not applicable       | No digest comparison in this job.                                                                                                                                                                                                                                                                   |
| Plan    | Rule 3: patch invariant when `src/cts.ts` changes                                                                  | FR-009, SC-004, Phase 2 step 4                                             | Covered (fixed)      | The new comment line was planned in the file header, above the hunk at line 31; moved below `gated`. Import lines keep their count.                                                                                                                                                                 |
| Plan    | Rule 3: coupled docs                                                                                               | Phase 5, Not touched                                                       | Covered (added)      | `SECURITY.md` SA-14 added (new data in workspace state); README and PUBLISHING say why they stay.                                                                                                                                                                                                   |
| Plan    | Rule 4: protected files, no push or merge                                                                          | Not touched, Gate                                                          | Covered              |                                                                                                                                                                                                                                                                                                     |
| Plan    | Rule 5: typed errors                                                                                               | `Unconfirmed extends Shown`, fixed text                                    | Covered              | The message never contains `e.message`; Script 7's raw-message check stays green.                                                                                                                                                                                                                   |
| Plan    | Rule 6: `crypto.randomUUID()` passwords, `realpathSync.native`                                                     | Phase 4, Test hygiene                                                      | Covered (added)      |                                                                                                                                                                                                                                                                                                     |
| Plan    | Rule 7: failing-first recorded red; traces line by line                                                            | Test Plan, Gate                                                            | Covered (added)      |                                                                                                                                                                                                                                                                                                     |
| Plan    | Rule 8: evidence labels                                                                                            | Non-Goals, CHANGELOG                                                       | Covered              |                                                                                                                                                                                                                                                                                                     |
| Plan    | §5 master prompt: lengths check, fresh-eyes review, return list, no live SAP / bump / push                         | Gate                                                                       | Covered              |                                                                                                                                                                                                                                                                                                     |
| Scripts | Script 5 `035-F.1 honest CTS uncertainty message (201 unrecognised body)`                                          | FR-002, FR-004                                                             | Covered              | FAIL at HEAD. The `Unconfirmed` text does not match `/was not created/`.                                                                                                                                                                                                                            |
| Scripts | Script 5 `035-F.1 honest CTS uncertainty message (200 oversized >4096B body)`                                      | FR-002, FR-004                                                             | Covered              | FAIL at HEAD.                                                                                                                                                                                                                                                                                       |
| Scripts | Script 5 `035-F.2 command-level CTS 201 ambiguity halts writes and never falsely denies creation`                  | FR-005, SC-001                                                             | Covered              | FAIL at HEAD. Its server answers 201 to the creation; the confirmation title stays "Create a transport request on DEV 100?" (no earlier entry).                                                                                                                                                     |
| Scripts | Gap matrix: command-level HTTPS fault injection on `POST /sap/bc/adt/cts/transports`                               | live tests                                                                 | Covered              |                                                                                                                                                                                                                                                                                                     |
| Scripts | Script 7 meta-gate (zero deps, `vscode` boundary, ≤ 150 lines, `plain()`, raw `e.message`, patch, `"pw"`, R8 docs) | Gate                                                                       | Covered (added)      | 0 FAIL at HEAD.                                                                                                                                                                                                                                                                                     |
| Scripts | Acceptance: `review-cts-and-preload.cjs --assert`                                                                  | SC-005                                                                     | Covered (added)      | The three 035-F checks must PASS. The script's `--assert` cannot exit 0 after this job alone: 035-G.1/.2 (spec 029) and 036-A.1/.2 (spec 030) fail at HEAD in the same script. No 035-F check is unpassable under this design.                                                                      |

## Detailed Implementation Plan

### Target Scope & File Boundary

Modified:

- `src/cts.ts` (new code below `gated` only; the two import lines change in place without a new line; lines 28–38 unchanged)
- `src/deployment.ts` (`chooseRequest()`, new `newRequest()`, imports)
- `test/cts.test.cjs`
- `test/session.test.cjs` (the sign-in-page expectation for `createTransport`)
- `test/live.test.cjs`
- `test/fake-sap.cjs` (`serve()` option `create`)
- `CHANGELOG.md` (under `## Unreleased`)
- `USER-GUIDE.md` (section "Choose the target", step 4)
- `TROUBLESHOOTING.md` (table "Packages and transport requests")
- `ARCHITECTURE.md` (table "State", row "Workspace state")
- `SECURITY.md` (row SA-14: what workspace state holds)

Not touched: `README.md` (its transport lines, "choose or create a transport request", stay true), `PUBLISHING.md`, `package.json`, `test/sap.test.cjs`, `specs/020-reliability-0.3.3/close-transport-gate.patch`, `src/session.ts`, `src/connections.ts`, `test/traces/*`, `factory/*`.

### Phase 1 - Behaviour-preserving extraction (re-verify after spec 024)

`chooseRequest()` is 125 lines. Move the `if (choice === CREATE) { … }` body unchanged into

```ts
/** A new transport request, after its own confirmation. */
async function newRequest(ctx: Ctx, tx: Tx, s: SapSession, p: Profile, pkg: string, bsp: string) { … return created; }
```

placed directly below `chooseRequest()`; the branch becomes `if (choice === CREATE) return newRequest(ctx, tx, s, p, pkg, bsp);`. `npm test` passes, `git diff test/traces/` is empty, `node factory/lengths.cjs 120` no longer lists `chooseRequest`.

### Phase 2 - Classification in `src/cts.ts`

1. Imports: `import { ensure, hash } from "./build";` and `import { plain, Shown } from "./names";`. `Shown` must come from `./names`: `class Unconfirmed extends Shown` runs while `cts.js` loads, and when `build.js` is the first module loaded it reaches `cts.js` through `config.js` before its own re-export of `Shown` exists ("Class extends value undefined"; checked on 2026-12-17 in a copy of `out/`).
2. Below `createBody()` (after line 203, so the patch context is untouched):

   ```ts
   /** SAP may have created the request: its answer does not say. */
   export class Unconfirmed extends Shown {
     constructor(
       pkg: string,
       readonly status?: number,
       options?: ErrorOptions,
     ) {
       super(
         "SAP did not confirm whether the transport request was created in package " +
           pkg +
           ". Nothing was uploaded. Check SE09 or SE10 for a new request, then deploy again and choose it from the list.",
         options,
       );
     }
   }
   /** A creation sent without a clear answer, kept in workspace state. */
   export type Pending = { ts: number; user: string; text: string };
   export const pendingKey = (
     url: string,
     client: string,
     pkg: string,
     bsp: string,
   ) => "ctsPending" + hash(JSON.stringify([url, client, pkg, bsp]));
   export const pendingNote = (x: Pending) =>
     'An earlier transport request "' +
     plain(x.text, 60) +
     '" (' +
     new Date(x.ts).toISOString().slice(0, 16).replace("T", " ") +
     " UTC) got no clear answer from SAP";
   /** Session errors thrown before the creation request is sent. */
   const SENT_NOTHING =
     /^(Authentication failed or expired|Missing authorization|Unsupported service|Unexpected HTTP \d+)$/;
   ```

3. `parseCreated(body)` returns `string | undefined` (the number, or `undefined` when the body does not match) instead of throwing.
4. `createTransport(s, pkg, bsp, text, allow = TRANSPORT_DEPLOY, before?: () => PromiseLike<unknown>)`:

   ```ts
   ensure(allow, gated(pkg));
   const body = createBody(pkg, bsp, text);
   await before?.();
   let r: Reply;
   try {
     r = await s.createTransport(body);
   } catch (e) {
     // Only the token fetch before the POST, or a session refused earlier, throws these.
     if (e instanceof Error && SENT_NOTHING.test(e.message)) throw e;
     throw new Unconfirmed(pkg, undefined, { cause: e });
   }
   // Refused before anything was created. 408: the server may have worked on it.
   ensure(
     r.status < 400 || r.status > 499 || r.status === 408,
     "Transport request was not created: HTTP " + r.status,
   );
   const id =
     (r.status === 200 || r.status === 201) && r.body.length <= 4096
       ? parseCreated(r.body.toString("utf8"))
       : undefined;
   if (!id) throw new Unconfirmed(pkg, r.status);
   return id;
   ```

   Put a doc comment directly above `createTransport()` (below `gated`, so no line above the patch hunk at line 31 moves): "A creation answer is created, refused (4xx but 408) or unconfirmed." The two changed import lines keep their line count.

5. Run `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch`.

### Phase 3 - The entry and the warning in `src/deployment.ts` (re-verify after spec 024)

1. Import `Unconfirmed, Pending, pendingKey, pendingNote` from `./cts` and `message` from `./session` (add to the existing imports).
2. In `chooseRequest()`, after `ensure(TRANSPORT_DEPLOY, gated(pkg));`:

   ```ts
   const mark = pendingKey(p.url, p.client, pkg, bsp);
   const pending = ctx.state.get<Pending>(mark);
   if (pending) ui.log(pendingNote(pending) + ".");
   ```

3. The reuse shortcut becomes `if (silent && previous && !pending && c.requests.some((r) => r.number === previous)) return previous;`.
4. The `placeHolder` gets the prefix `(pending ? pendingNote(pending) + ": if it was created, it is in this list. " : "") +` before the existing text.
5. The CREATE branch: `return newRequest(ctx, tx, s, p, pkg, bsp, mark, pending);`.
6. After `ensure(REQUEST_RE.test(n), …)`: `if (pending) await ctx.state.update(mark, undefined);` then `return n;`.
7. `newRequest(…, mark: string, pending: Pending | undefined)`:
   - confirmation title: `(pending ? "Create another transport request on " : "Create a transport request on ") + p.name + " " + p.client + "?"`; detail: `(pending ? pendingNote(pending) + ". If it was created, choose it from the list instead.\n\n" : "") +` the existing detail.
   - the progress call becomes `createSapTransport(s, pkg, bsp, text, TRANSPORT_DEPLOY, () => ctx.state.update(mark, { ts: Date.now(), user: p.user, text }))`, wrapped:

     ```ts
     let created: string;
     try {
       created = await ui.progress({ title: "Creating transport request" }, () => …);
     } catch (e) {
       if (e instanceof Unconfirmed)
         ui.log(
           "Transport request creation in " + pkg + " got no clear answer from SAP (" +
             (e.status ? "HTTP " + e.status : message(e.cause)) +
             "). Nothing was uploaded.",
         );
       else await ctx.state.update(mark, pending);
       throw e;
     }
     await ctx.state.update(mark, undefined);
     ```

   - the rest (log "Created transport request …", `tx.made`, notification) is unchanged.
8. `node factory/lengths.cjs 120` does not list `chooseRequest` or `newRequest`.

### Phase 4 - Test fixtures

- `test/fake-sap.cjs`, `serve(t, sap, { delay, password, create })`: in the `/sap/bc/adt/cts/transports` branch, after `created.push(n); sap.requests.push(n);`, `const x = create?.(n); if (x === "hangup") return q.socket.destroy(); if (x === "stall") return; return send(x ?? { status: 200, body: "/com.sap.cts/object_record/" + n });`. The default answer is unchanged.
- `test/live.test.cjs`, `setup(t, pkg = "$TMP", opts = {})`: `const pass = crypto.randomUUID();` (add `crypto = require("node:crypto")`), `serve(t, undefined, { password: pass, ...opts })`, `srv.profile.timeout = opts.timeout ?? 5000` before the profile is stored, `secrets.store(srv.profile.id, pass)`, and return `pass` with the rest. Import `Memento` from `./vscode-fake.cjs` next to `editor` and `load`.

### Phase 5 - Docs

- `CHANGELOG.md`: "**An unclear answer to creating a transport request is no longer reported as \"not created\".** If SAP answers with something FioriOps cannot read, a server error, or the connection drops, the run stops before uploading, asks you to check SE09 or SE10, and remembers the attempt. The next deployment to that package shows the attempt at the request choice; FioriOps never creates a second request by itself. A 200 sign-in page is now reported the same way. Tested with SAP service mocks."
- `USER-GUIDE.md`, after the paragraph on transport deployment being experimental: "If SAP does not confirm a new request (an unreadable answer, a server error, a lost connection), nothing is uploaded. Look in SE09 or SE10 for the request, then deploy again: the request choice names the earlier attempt, and you pick the request if it was created."
- `TROUBLESHOOTING.md`, table "Packages and transport requests": "SAP did not confirm whether the transport request was created …" → "Look in SE09 or SE10 for a new workbench request in that package with your description. Deploy again: if it exists, choose it from the list; otherwise create one. FioriOps does not create a second one by itself."
- `SECURITY.md`, row SA-14, append: "Workspace state also keeps an unconfirmed transport request creation (time, SAP user, description) until you choose a request; no secret."
- `ARCHITECTURE.md`, table "State", row "Workspace state": add "an unconfirmed transport request creation per system, client, package and BSP (time, SAP user, description)".

### Test Plan (failing first)

`test/cts.test.cjs`:

| Name                                                                          | What it asserts                                                                                                                                                                                                                                                                                                                                                                                                                                              | Fails before because                      |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| `create request: only a readable number proves creation`                      | With a fake `createTransport` answering in turn: `201` `<ok id='D01K900123'/>`; `200` with 5,000 bytes; `200` `/com.sap.cts/object_record/D01K900124` followed by 4,100 spaces; `204` empty; `202`; `408`; `500`; `503` → each rejects with an `Unconfirmed` (also `instanceof Shown`), `e.status` equals the status, the message matches `/^SAP did not confirm whether the transport request was created in package ZDEMO\./` and not `/was not created/`. | Thrown as "not created".                  |
| `create request: a thrown error after sending is unconfirmed`                 | Fakes rejecting with `Error("Missing authorization")` and `Error("Unexpected HTTP 500")` → the same error object is rethrown (not `Unconfirmed`); fakes rejecting with `Error("Network timeout")` and `Error("Check SAP host and connectivity")` → `Unconfirmed`, `e.status === undefined`, `e.cause` is the thrown error.                                                                                                                                   | The raw error passes through.             |
| `create request: a 4xx refusal stays "not created"`                           | `400`, `401`, `403`, `404`, `409`, `429` → rejects with a `Shown` that is not `Unconfirmed`, message `Transport request was not created: HTTP <n>`.                                                                                                                                                                                                                                                                                                          | Passes already for 403 (kept as a guard). |
| `create request: the hook runs once, after the checks and before the request` | Records order of `before` and `createTransport`; `before` once, first; with the gate closed, a 61-character description, or a `before` that rejects, `createTransport` is never called and `before` is not called for the first two.                                                                                                                                                                                                                         | No hook.                                  |
| `parseCreated: no number gives undefined`                                     | Replaces the existing `a.throws(() => parseCreated("<html>error</html>"), /not created/)` with `a.equal(…, undefined)`; the valid case is unchanged.                                                                                                                                                                                                                                                                                                         | Throws.                                   |
| `pending: key and note`                                                       | `pendingKey` differs when address, client, package or BSP differ; `pendingNote({ ts: Date.UTC(2026, 11, 17, 9, 5), user: "DEVELOPER", text: "ZAPP: test" })` equals `An earlier transport request "ZAPP: test" (2026-12-17 09:05 UTC) got no clear answer from SAP`.                                                                                                                                                                                         | Not there.                                |

`test/session.test.cjs`: the sign-in-page case `cts.createTransport(client, "ZPKG", "ZAPP", "text", true)` now rejects with an `Unconfirmed` (assert `e instanceof cts.Unconfirmed` and `e.status === 200`); the rest of the test is unchanged.

`test/live.test.cjs` (answers for a first transport run: `"DEV 100", 0, "ZAPP", "$(edit) Enter package name…", "ZDEMO", "Test app", "$(add) Create new transport request…", "ZAPP: test", "Continue"`):

| Name                                                                                         | What it asserts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `live transport: an unclear creation answer stops before any upload and is remembered`       | For `create` returning `{ status: 201, body: "<created trkorr='X'/>" }`, `{ status: 200, body: "x".repeat(5000) }`, `{ status: 500, body: "" }` and `"hangup"` (a new `setup` each): `created.length === 1`; `seen` holds exactly one `POST /sap/bc/adt/cts/transports` and no `POST`/`PUT` below `/sap/bc/adt/filestore/ui5-bsp/objects/`; a message equals the `Unconfirmed` text; no message contains "was not created" or "was created for this deployment"; `history(ed)`is empty; exactly one workspace state key starts with`ctsPending`, its value has `user === "DEVELOPER"`, `text === "ZAPP: test"`, a numeric `ts`; `JSON.stringify`of all workspace and global state values does not contain`pass`.                                           |
| `live transport: after a restart the attempt is named and the created request can be chosen` | After the 201 case, a second `fdm.full` with `{ label: "", root }` in a restarted editor: `again = editor(path.dirname(root), ed.ctx.globalState)`, `again.ctx.workspaceState = new Memento(ed.ctx.workspaceState.data)`, `await again.ctx.workspaceState.update("sel" + root, undefined)`, `again.ctx.secrets.store(profile.id, pass)`, `load(again)`; answers `"DEV 100", 0, "ZAPP", "$(edit) Enter package name…", "ZDEMO", "Test app", "D01K900100", "Continue"`; the transport pick's `placeHolder` starts with `An earlier transport request "ZAPP: test" (`; the log has that sentence; `history(again)[0].result === "Verified"`, `history(again)[0].target.request === "D01K900100"`; `created` still has one entry; no `ctsPending` key remains. |
| `live transport: creating another request after the warning says so`                         | After the 201 case, a second `fdm.full` with `{ label: "", root }` (same restart steps) answering `"DEV 100", 0, "ZAPP", "$(edit) Enter package name…", "ZDEMO", "Test app", "$(add) Create new transport request…", "ZAPP: again", "Continue", "Continue"`, with `create` switched back to the default (the test's `create` function returns `undefined` from then on): the creation modal's title is `Create another transport request on DEV 100?` and its detail starts with the warning; `created.length === 2`; the run is Verified into the second request; no `ctsPending` key remains.                                                                                                                                                            |
| `live transport: a creation that times out is unconfirmed`                                   | `setup(t, "ZDEMO", { create: () => "stall", timeout: 1500 })` (the timeout applies to every request of the run, TLS handshake included; 1.5 s leaves loopback requests ample margin on slow CI while the stalled POST costs one second and a half): the server records the creation and never answers; the run ends with the `Unconfirmed` text; the log line names "Network timeout"; `created.length === 1`; zero filestore writes; one `ctsPending` key; no second `POST /sap/bc/adt/cts/transports` (no automatic repeat).                                                                                                                                                                                                                             |
| `live transport: a refused creation is "not created" and leaves nothing behind`              | `create` → `{ status: 403, body: "" }`: message `Transport request was not created: HTTP 403`; no `ctsPending` key; zero filestore writes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `live transport: a cancelled creation sends nothing and remembers nothing`                   | Answers end with `undefined` at the creation confirmation: no `POST /sap/bc/adt/cts/transports`, no `ctsPending` key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

Existing tests that must pass unchanged: `live transport: Preview creates nothing; Full creates a request …`, `live transport: a request created and then not used is reported`, `live transport: a lock taken after the request was chosen …`, `release gate: closed, no transport request is created`, `test/package.test.cjs` (the patch check), every golden trace.

Test hygiene (zero-rework rule 6): passwords from `crypto.randomUUID()` (Phase 4), no `.includes("pw")`, `fs.realpathSync.native` wherever a test compares real paths. Each row is run red before Phase 2/3 and the red output is kept in the job record (rule 7).

Gate: `npm run build && node --test test/cts.test.cjs test/session.test.cjs test/live.test.cjs test/package.test.cjs`, then `bash factory/checks.sh`; `git diff test/traces/` empty (inspected line by line, never `UPDATE_TRACES=1`); `git apply --check specs/020-reliability-0.3.3/close-transport-gate.patch`; then, with the review probes kept outside the repository (`$PROBES`), `node $PROBES/review-zero-rework-gate.cjs --assert` and `node $PROBES/review-cts-and-preload.cjs` with the 035-F checks of SC-005 passing. Factory surfaces: `code` and `security`. The job ends with the handoff report of the execution plan (job and commit, user-visible outcome, changed files and function lengths, criteria → tests → results, SAP mutations: one creation request per confirmed attempt and none repeated, skipped checks and the missing live evidence, risks and next job `035-G`). No live SAP, push, merge or version bump.
