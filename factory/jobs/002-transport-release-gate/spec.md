# Feature Specification: Live Transport Validation and Release Gate

**Feature Branch**: `002-transport-release-gate`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 12: Live Transport Validation & Release Gate."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Public builds refuse unproven transport deployments (Priority: P1)

A developer using a public build tries to deploy to a transportable package. The extension refuses before anything is written and says why. Deployment to `$TMP`, Preview and baseline adoption keep working.

**Why this priority**: Live deployment has only been proven for `$TMP`. Transport creation, selection and recording were never exercised against a real system, and a fault could record changes in the wrong request or leave an application half updated. The gate is small and makes every later build safe to share.

**Independent Test**: With the gate on, attempt a deployment to a transportable package and to `$TMP`, and run Preview on a transportable target. Count the writes sent to SAP.

**Acceptance Scenarios**:

1. **Given** a public build and a target in a transportable package, **When** the user starts any deployment command, **Then** it is rejected with a clear message and zero writes reach SAP.
2. **Given** a public build, **When** the user deploys to `$TMP`, **Then** the deployment runs as before.
3. **Given** a public build and a target in a transportable package, **When** the user runs Preview or adopts the SAP version as baseline, **Then** the read-only action completes.
4. **Given** a public build, **When** the user looks through all settings, **Then** there is no setting that turns the gate off.

---

### User Story 2 - The tester proves transport deployment through the real UI (Priority: P2)

With written approval and a test build that bypasses the gate, a tester runs eleven scenarios through the VS Code UI against a real SAP system and records what happened.

**Why this priority**: Deploying to a transportable package is the main use for SAP teams. The gate can only be lifted on evidence.

**Independent Test**: Each scenario below is run on its own and has a recorded expected result, actual result, request contents, sanitized log and SAP component versions.

**Acceptance Scenarios**:

1. **Given** a new application, **When** the tester creates a new request in the wizard and deploys, **Then** the request and its task exist in SAP and the application is recorded in that request.
2. **Given** an existing application, **When** the tester chooses an existing request and deploys, **Then** only the changed files plus the preload are written, all under that request.
3. **Given** an application already locked in the user's own request, **When** the tester deploys, **Then** the extension uses that request without asking.
4. **Given** an application locked in another user's request, **When** the tester deploys, **Then** a clear message is shown and no unexpected change is made; SAP's actual behaviour is recorded.
5. **Given** the request prompt, **When** the tester types a released, unknown or unsuitable request, **Then** it is rejected before the first write.
6. **Given** a request that was released after Preview, **When** the tester deploys, **Then** it is rejected before the first write.
7. **Given** a running deployment, **When** the request is released during it, **Then** the deployment stops, is marked Interrupted, and can be retried with a new request.
8. **Given** a user without the required authorization, **When** the tester deploys, **Then** a clear message names the problem and nothing is written.
9. **Given** the network is lost after several files, **When** the tester chooses Retry, **Then** only the remaining files are written and the result is Verified.
10. **Given** a new request was just created, **When** the tester cancels the deployment confirmation, **Then** no files are written, the empty request remains, and the user is told its number.
11. **Given** a completed deployment, **When** the tester deploys again with no changes, **Then** zero writes are sent.

---

### User Story 3 - The gate is lifted only with evidence (Priority: P3)

The release owner removes the gate in the release whose published test results contain the scenario evidence, and that release names the SAP releases that were tested.

**Why this priority**: It delivers the feature to users, but it depends on stories 1 and 2 and on outside approval.

**Independent Test**: Compare a release's test results with its behaviour: the gate is off only if all eleven results are present, and the tested SAP releases are named.

**Acceptance Scenarios**:

1. **Given** all eleven scenarios have recorded results and every unexpected result has a fix or a documented limit, **When** the next release is built, **Then** the gate is removed and the release names the tested SAP releases.
2. **Given** the test was not approved or did not pass, **When** a release is published, **Then** the gate stays on and the listing says live deployment is limited to `$TMP`.

---

### Edge Cases

- The gate must apply to every deployment command, including Full, Incremental, the wizard and Retry Interrupted Deployment.
- A test build with the gate bypassed must not be distributed as a public build.
- An existing application whose real package is transportable must be gated even if the user selected `$TMP`.
- Messages for scenarios 4, 8 and 10 may prove unclear during testing; they are then reworded and the scenario is repeated.
- A scenario gives a result that differs between SAP releases: each result is recorded per release.
- Cleanup after the test (disposable application, requests) is done by the agreed person in SAP; the extension does not delete or release anything.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Until the scenarios pass, public builds MUST refuse live deployment to any transportable package before the first write.
- **FR-002**: The gate MUST apply to every deployment command, once SAP has reported that the target package is not local.
- **FR-003**: Deployment to `$TMP`, Preview and baseline adoption MUST remain available while the gate is on.
- **FR-004**: The gate MUST NOT be controllable by a user setting. Only a build made for the test may bypass it.
- **FR-005**: The gate MUST be removed only in the release whose published test results contain the evidence, and that release MUST name the SAP releases tested.
- **FR-006**: The live test MUST NOT start without written approval that covers creating a transport request and changing objects in a transportable package. [NEEDS CLARIFICATION: who approves the transport test, and which application, package and user may be used]
- **FR-007**: Before the live test, the following MUST be agreed with Basis: a disposable application name, an isolated package, a test user, a time window, and who cleans up afterwards.
- **FR-008**: The live-validation runbook MUST be corrected before the test: it must no longer say that no live change has been made or that this build cannot run the write phase, and it MUST contain the eleven scenarios.
- **FR-009**: All eleven scenarios MUST be run through the VS Code UI, not through scripts or direct calls.
- **FR-010**: For each scenario the tester MUST record the expected and actual result, the request contents as shown in SAP, a sanitized log, and the SAP_BASIS and SAP_UI versions.
- **FR-011**: Every unexpected result MUST end in a fix or a documented limit before the gate is removed.
- **FR-012**: The extension MUST NEVER release a transport request or task, in any scenario.
- **FR-013**: Every remote change made during the test MUST follow an explicit user confirmation, and no remote file may be deleted.
- **FR-014**: If a release ships with the gate on, its README and listing MUST state that live deployment is limited to `$TMP`.
- **FR-015**: Recorded evidence MUST NOT contain passwords, cookies, tokens or unsanitized host details.

### Key Entities

- **Release gate**: The rule that blocks live deployment to transportable packages in public builds.
- **Test scenario**: One of the eleven cases, with expected result, actual result and evidence.
- **Evidence record**: Per scenario: results, request contents, sanitized log, SAP component versions.
- **Transport request**: The SAP change container that records the deployed objects; created or selected by the user, never released by the extension.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With the gate on, a deployment attempt to a transportable package produces zero writes in 100% of attempts, verified by automated test.
- **SC-002**: With the gate on, `$TMP` deployment and Preview of a transportable target still pass their existing automated tests.
- **SC-003**: 11 of 11 scenarios have a complete evidence record.
- **SC-004**: Zero transport requests are released by the extension during the whole test.
- **SC-005**: Zero unexpected results remain without a fix or a documented limit when the gate is removed.
- **SC-006**: The release that removes the gate names at least one tested SAP_BASIS and SAP_UI version.

## Assumptions

- The approved SAP scope so far is one disposable application in `$TMP`; the transport test needs separate approval and may take the longest of all work items.
- How SAP behaves when an application is locked in another user's request (scenario 4) is not known in advance; the test records it and the message is adjusted to match.
- Whether the first public release waits for the test or ships limited to `$TMP` is undecided. [NEEDS CLARIFICATION: wait for the transport test, or ship with the gate on]
- Which SAP releases will be listed as supported is undecided; this spec covers the releases of the available test system, and repeating the test on further releases is planned for v1.0. [NEEDS CLARIFICATION: SAP releases to list as supported]
- Safe cancel (spec 004) is finished before the live test and is included in the interruption scenarios.
- The gate logic stays testable without VS Code and adds no runtime dependency.

## Implementation Notes

Technical design is in FEATURE-PLAN.md, section "Feature 12: Live Transport Validation & Release Gate".
