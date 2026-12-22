# Feature Specification: Transport Inspector View

**Feature Branch**: `017-transport-inspector`

**Created**: 2026-12-15

**Status**: Built in part by spec 046 (read-only; creation from the view excluded)

**Input**: User description: "FEATURE-PLAN.md Feature 11: a read-only view of the user's transport requests in the sidebar, with safe helper actions and no release action."

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See my modifiable transport requests (Priority: P1)

A developer working on several Fiori apps wants to know which Workbench transport requests they own and what is in them, without opening SAP GUI. The developer opens the Transports view in the extension's sidebar. It lists the modifiable Workbench requests of the user of the active SAP connection. Each request shows its number, description, target system and status, and can be expanded to its tasks and to the UI5 applications recorded in them.

**Why this priority**: The list is the purpose of the view. The other actions build on it.

**Independent Test**: Serve sample transport data from a local test server, open the view, and check that requests, tasks and recorded applications appear in the right hierarchy and that the server received no changing request.

**Acceptance Scenarios**:

1. **Given** an active SAP connection, **When** the developer opens the Transports view, **Then** the modifiable Workbench requests of that connection's user are listed with number, description, target system and status.
2. **Given** a listed request, **When** the developer expands it, **Then** its tasks and the UI5 applications recorded under them are shown.
3. **Given** the extension has just started and the Transports view has not been opened, **When** the developer works in other views, **Then** no transport data is requested from SAP.
4. **Given** the view is open, **When** the developer chooses Refresh, **Then** the list is loaded again and nothing on SAP is changed.
5. **Given** any item in the view, **When** the developer looks at the available actions, **Then** there is no action to release a request or a task.

---

### User Story 2 - Copy a request number and check a lock (Priority: P2)

Before deploying, a developer wants to take a request number into another tool, or find out which package a BSP application belongs to and which request currently locks it. From the view the developer copies a request number to the clipboard, or runs a lock check for a BSP name and reads the package and the lock holder.

**Why this priority**: These answer the most common questions before a deployment and change nothing on SAP.

**Independent Test**: With sample data, copy a request number and compare the clipboard. Run the lock check for a locked and an unlocked BSP on a local test server and compare the reported package and lock holder.

**Acceptance Scenarios**:

1. **Given** a listed request, **When** the developer chooses Copy Request Number, **Then** the clipboard contains exactly that request number.
2. **Given** a BSP name that is locked in a request, **When** the developer runs Check BSP Transport Lock, **Then** the package and the lock holder are reported.
3. **Given** a BSP name that is not locked, **When** the developer runs the check, **Then** the package is reported and it is stated that there is no lock.
4. **Given** a lock check, **When** it completes, **Then** nothing on SAP has changed.

---

### User Story 3 - Create a transport request from the view (Priority: P3)

A developer needs a new request for upcoming work. From the view the developer chooses Create Transport Request, picks the package, enters a description and confirms. The request is created through the same confirmed flow the deployment wizard already uses, and appears in the list.

**Why this priority**: It is a convenience. The same creation is already available during deployment.

**Independent Test**: On a local test server, run the action, cancel once and confirm once. Check that cancelling sends no creating request and that confirming sends exactly one.

**Acceptance Scenarios**:

1. **Given** the Transports view, **When** the developer starts Create Transport Request and confirms, **Then** one request is created for the chosen package and the developer is told its number.
2. **Given** the confirmation is shown, **When** the developer cancels, **Then** nothing is created.
3. **Given** a request was created, **When** the list is refreshed, **Then** the new request appears.

---

### Edge Cases

- No SAP connection exists or none is active: the view says so and offers the way to add or select a connection; it does not request anything.
- The user has no modifiable requests: the view shows an empty state, not an error.
- The session has expired or the user lacks authorization to read transports: a clear message is shown and nothing is listed as if it were empty.
- SAP returns very large, malformed or hostile data: the view shows an error or a bounded result; the extension does not hang or crash.
- The active connection changes while the view is open: the list is not shown under the wrong connection. [NEEDS CLARIFICATION: the plan does not say whether the view reloads on connection change or waits for a manual Refresh.]
- A request is released in SAP while it is shown: it is gone from the list after the next Refresh.
- The system's transport service is unavailable on this SAP release: the view reports that transports cannot be listed on this system.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The sidebar MUST contain a Transports view.
- **FR-002**: The view MUST list the modifiable Workbench transport requests of the active connection's user.
- **FR-003**: Each request MUST show its number, description, target system and status.
- **FR-004**: Each request MUST be expandable to its tasks and to the UI5 application (BSP) objects recorded under them.
- **FR-005**: Transport data MUST be loaded only when the view becomes visible, and never at extension startup.
- **FR-006**: The view MUST have a manual Refresh action.
- **FR-007**: Loading and refreshing the view MUST NOT change anything on SAP.
- **FR-008**: The view MUST offer Copy Request Number, which puts the request number on the clipboard.
- **FR-009**: The view MUST offer Check BSP Transport Lock, which takes a BSP name and reports its package and, if locked, the lock holder, without changing anything on SAP.
- **FR-010**: The view MUST offer Create Transport Request for a chosen package. Creation MUST use the existing confirmed flow and MUST NOT happen without explicit confirmation.
- **FR-011**: The extension MUST NOT offer or perform the release of a transport request or task, in this view or anywhere else.
- **FR-012**: The view MUST NOT offer actions that change, delete or reassign requests, tasks or recorded objects.
- **FR-013**: Oversized, malformed or hostile transport data MUST be handled safely with a message to the user.
- **FR-014**: No secret may be shown in the view or written to logs by it. Transport data MUST be read with the existing connection and its SecretStorage credentials.
- **FR-015**: Reading and interpreting transport data MUST be testable without VS Code, and the feature MUST NOT add a runtime npm dependency.

### Key Entities

- **Transport request**: A modifiable Workbench request owned by the user: number, description, target system, status.
- **Task**: A child of a request.
- **Recorded object**: A UI5 application (BSP) recorded under a request or task.
- **Lock check result**: For a BSP name, its package and the request that locks it, if any.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A developer can find the number of the request that holds a given BSP application without leaving VS Code.
- **SC-002**: Opening and refreshing the view produces 0 changing requests to SAP in automated tests.
- **SC-003**: Starting the extension without opening the view produces 0 transport requests to SAP.
- **SC-004**: Sample data with nested requests, tasks and recorded applications is shown with 100% of items in the correct place.
- **SC-005**: The command list and all menus of the extension contain 0 release actions.
- **SC-006**: Oversized and malformed sample data is rejected in every automated test case without a crash.

## Assumptions

- The list is limited to modifiable Workbench requests of the connection's own user. Customizing requests, released requests and other users' requests are out of scope.
- The SAP service used to list requests is recorded in the project's SAP evidence as a candidate that still awaits diagnostic confirmation on the target system. Listing is unverified live until that is done.
- The lock check and request creation use SAP calls that the project's SAP evidence marks as needing approval before first use. That approval, and the live transport test (FEATURE-PLAN.md Feature 12), are assumed to be in place before this view ships.
- Request creation follows the same rule as in the deployment wizard: a created request stays on SAP even if the user does nothing further with it, and the user is told its number.
- Transport release stays in SAP's own tools under the customer's change management.
- Out of scope: showing transport logs or import status, adding objects to a request by hand, and deleting empty requests.

## Implementation Notes

Technical design: see FEATURE-PLAN.md, section 3, "Feature 11: Transport (CTS) Inspector View".
