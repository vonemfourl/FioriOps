# Feature Specification: General Availability Polish

**Feature Branch**: `018-ga-polish`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md section 5 'Other Codex Suggestions' (items marked Before v1.0, Partly exists or Mostly exists), Phase 4 of the roadmap, and the open decision on supported SAP releases."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Pick up an interrupted deployment after restart (Priority: P1)

A developer's deployment was interrupted: VS Code was closed, the machine restarted or the network dropped. The record of what was uploaded already survives this, and Retry can continue from it, but the developer has to know to look for it. When the developer opens the workspace again, the extension tells them that a deployment to a named target was interrupted and offers Retry. This also has to work when the interruption happened during the very first creation of a BSP application.

**Why this priority**: An unfinished deployment can leave an app running an old preload with new files. The user must not miss it.

**Independent Test**: Interrupt a simulated deployment partway, restart the extension, and check that Retry is offered and finishes with only the remaining files written. Repeat with an interruption during first creation of a BSP application.

**Acceptance Scenarios**:

1. **Given** the last deployment to a target was interrupted, **When** the workspace is opened again, **Then** the extension shows which target was interrupted and offers Retry.
2. **Given** the offer is shown, **When** the developer chooses Retry, **Then** the normal retry runs, including its review and confirmation, and only the remaining files are written.
3. **Given** the offer is shown, **When** the developer dismisses it, **Then** nothing is sent to SAP and Retry stays available from the usual command.
4. **Given** the first creation of a BSP application was interrupted, **When** the developer retries after restart, **Then** the deployment completes as Verified without creating a second application and without overwriting files it did not upload.
5. **Given** no interrupted deployment exists, **When** the workspace is opened, **Then** nothing is shown.

---

### User Story 2 - Use every view and dialog with keyboard and screen reader (Priority: P2)

A developer who does not use a mouse, or who uses a screen reader, adds a connection, previews, deploys, reviews changes and reads history. Every step can be reached and completed with the keyboard, and every item is announced with a meaningful name and state.

**Why this priority**: It is a stated condition for version 1.0 and affects whether some users can use the extension at all.

**Independent Test**: Follow a written checklist that covers every view, command and dialog, once with keyboard only and once with a screen reader, and record pass or fail for each entry.

**Acceptance Scenarios**:

1. **Given** each sidebar view, **When** it is used with the keyboard only, **Then** every item and every action on an item can be reached and triggered.
2. **Given** each dialog, prompt and confirmation, **When** it is used with the keyboard only, **Then** it can be completed and cancelled.
3. **Given** a screen reader, **When** the user moves through views and dialogs, **Then** each item's name, state and available actions are announced, including information otherwise shown only by icon or colour.
4. **Given** the check found a failure, **When** version 1.0 is released, **Then** the failure is fixed or listed as a known limitation.

---

### User Story 3 - Know which SAP releases are supported (Priority: P3)

A team evaluating the extension wants to know whether their SAP release is supported for transport deployment. The transport test scenarios that were run on the first system are repeated on further SAP releases. The public documentation then lists the releases on which the scenarios passed, and says that others are untested.

**Why this priority**: Version 1.0 needs a compatibility statement backed by evidence. It depends on access to further systems, which may take time.

**Independent Test**: For each listed release, check that the test record contains a result for every transport scenario and the release versions tested.

**Acceptance Scenarios**:

1. **Given** a further SAP release approved for testing, **When** the transport scenarios are run through the VS Code user interface, **Then** expected and actual result, request contents, a sanitized log and the SAP release versions are recorded for each scenario.
2. **Given** the recorded results, **When** the documentation is published, **Then** it lists only releases on which all scenarios passed or have a documented limit.
3. **Given** any test run, **When** it ends, **Then** no transport request was released by the extension.

---

### User Story 4 - Extra safeguards around deployment (Priority: P4)

A developer wants two additional checks. First, an optional check after a verified deployment that the app's address answers, so a broken result is noticed at once. Second, a warning when another VS Code window is already deploying to the same target, so two deployments do not run into each other.

**Why this priority**: File-level conflicts are already refused and every file is read back, so these are added comfort and not a safety gap.

**Independent Test**: Enable the address check and deploy to a test server that answers, then to one that does not. Start a deployment to one target from two windows and check that the second one shows the warning.

**Acceptance Scenarios**:

1. **Given** the address check is not enabled, **When** a deployment finishes, **Then** no extra request is made.
2. **Given** the address check is enabled, **When** a deployment is verified and the app address answers, **Then** the result says so.
3. **Given** the address check is enabled, **When** the app address does not answer, **Then** the developer sees a warning that names the address check, and the uploaded files stay as they are.
4. **Given** one window is deploying to a target, **When** a second window starts a deployment to the same target, **Then** the second window shows a warning before any write.

---

### Edge Cases

- Several targets have interrupted deployments: each is named; none is retried without the user's choice.
- The connection of an interrupted deployment was removed: the offer explains that the connection is missing and does not fail silently.
- The interrupted record is from a deployment the user cancelled on purpose. [NEEDS CLARIFICATION: the plan does not say whether the startup offer also covers cancelled deployments or only interrupted ones.]
- The first window crashed and left its "deploying" marker behind: the warning in the second window must not block deployment for good.
- The app has no start page of its own, as is usual for launchpad apps. [NEEDS CLARIFICATION: the plan does not define which address the optional check requests or which answers count as "responds".]

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: At startup the system MUST detect interrupted deployments for the open workspace and offer Retry, naming the target.
- **FR-002**: The startup offer MUST NOT send anything to SAP until the user chooses Retry, and Retry MUST keep its existing review and explicit confirmation.
- **FR-003**: Retry after an interrupted first creation of a BSP application MUST be tested and MUST end as Verified without a duplicate application and without silent deletion.
- **FR-004**: Every view, command, prompt and confirmation MUST be checked with keyboard only and with a screen reader before version 1.0, using a written checklist whose results are recorded.
- **FR-005**: Every failure found by the check MUST be fixed or documented as a known limitation before version 1.0.
- **FR-006**: The transport test scenarios (FEATURE-PLAN.md Feature 12) MUST be repeated through the VS Code user interface on further SAP releases, with the same evidence recorded per scenario.
- **FR-007**: The public documentation MUST list the SAP releases supported for transport deployment, based only on recorded test results. [NEEDS CLARIFICATION: open decision in the plan, "Which SAP releases will be listed as supported?"]
- **FR-008**: The system MUST offer an optional check, off unless the user enables it, that requests the deployed app's address after a verified deployment and reports whether it responds.
- **FR-009**: The address check MUST be read-only and MUST NOT change or remove anything on SAP, whatever its result.
- **FR-010**: The system MUST warn the user when a second VS Code window starts a deployment to a target that another window is deploying to. The warning MUST appear before any write.
- **FR-011**: None of these items may add a runtime npm dependency, store a secret outside SecretStorage, release a transport, or remove the explicit confirmation before a remote change. Logic that does not need the user interface MUST be testable without VS Code.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After an interrupted deployment and a restart, the user is offered Retry in 100% of test runs, without opening any view first.
- **SC-002**: Retry after an interrupted first BSP creation ends as Verified in automated tests and in at least one live test, with 0 duplicate applications.
- **SC-003**: 100% of views and dialogs have a recorded keyboard result and a recorded screen reader result, and 0 failures are left undocumented at release.
- **SC-004**: Every SAP release named as supported has recorded results for all transport scenarios; 0 releases are listed without them.
- **SC-005**: With the address check disabled, a deployment makes 0 additional requests compared with today.
- **SC-006**: A second window deploying to the same target shows the warning before its first write in 100% of test runs.

## Assumptions

- Each further SAP release needs its own written approval, disposable BSP, isolated package, test user and clean-up agreement, as the first transport test did.
- The second-window warning covers VS Code windows of the same user on the same machine. It warns and does not block. Coordination between different users or machines needs SAP-backed locks and is out of scope.
- A failed address check is reported as a warning and does not change the Verified result of the deployment, because all files were read back. The plan states only that the check is optional.
- The security review and the replacement of the session cookie handling, also marked "Before v1.0" in the plan, are covered by the enterprise sign-in specification (016) and are not repeated here.
- "Monorepos and custom source folders" is marked "Partly exists" in the plan with no remaining work named. Several apps per workspace are found; only the standard source folder is supported. No requirement is derived from it.
- Signing and updates are handled by the Marketplace. Items the plan marks as existing or covered elsewhere (progress and retry, large projects) need no work here.
- Out of scope, marked "Later" in the plan: SAP-backed multi-user and multi-window locking, preview export as JSON or HTML, a searchable history view, branch and environment profiles, build reproducibility. Out of scope, marked "Not planned for v1.0": rollback, CI or headless mode.

## Implementation Notes

Technical design: see FEATURE-PLAN.md, section 5 "Other Codex Suggestions", section 2 (Phase 4) and section 6 "Open Decisions"; transport scenarios in section 3, "Feature 12".
