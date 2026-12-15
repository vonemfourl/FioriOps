# Feature Specification: Safe Cancel During Deployment

**Feature Branch**: `004-safe-cancel`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 13: Safe Cancel During Deployment."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Stop a running deployment without leaving a file in doubt (Priority: P1)

A developer notices a mistake while files are being uploaded and presses Cancel on the progress notification. The file being written finishes and is checked, no further file is sent, and the run is recorded as Cancelled.

**Why this priority**: Today the notification has no Cancel button. The only way to stop is to wait or close the window, which may interrupt a write and leave it unknown whether SAP saved the file.

**Independent Test**: Start a deployment of several files, cancel at different moments, and count the writes that reached SAP and the files left in an unknown state.

**Acceptance Scenarios**:

1. **Given** a deployment that has not yet written its first file, **When** the user cancels, **Then** zero files are written.
2. **Given** a deployment that has finished N files, **When** the user cancels, **Then** exactly N files have been written and no file is left in an unknown state.
3. **Given** a file is being written, **When** the user cancels, **Then** that file completes and is read back and verified before the deployment stops.
4. **Given** a cancelled deployment, **When** the user opens the history, **Then** the entry reads Cancelled, and the application row shows the same state.
5. **Given** a cancelled deployment, **When** the result is shown, **Then** it is an information message, not an error.

---

### User Story 2 - Understand the result and finish the deployment later (Priority: P2)

After cancelling, the developer is told how many files were uploaded and that the application may still run the previous preload. They can continue the deployment, which sends only the remaining files.

**Why this priority**: Cancelling leaves the application partly updated. Without a clear message and a way to finish, the user would be left with a mixed state and no next step.

**Independent Test**: Cancel after some files, read the message, choose Continue Deployment, and check that only the remaining files are written and the result is Verified.

**Acceptance Scenarios**:

1. **Given** a deployment cancelled after 4 of 12 files, **When** the message appears, **Then** it states the count, the application name and that the app may still run the previous preload until the deployment is finished, for example: "Cancelled. 4 of 12 files were uploaded to ZMY_APP. The app may still run the previous Component-preload.js until you finish the deployment."
2. **Given** that message, **When** the user looks at its actions, **Then** **Continue Deployment** and **Show Changes** are offered.
3. **Given** a cancelled deployment of an existing application, **When** the user retries, **Then** only the remaining files are uploaded and the result is Verified.
4. **Given** a cancelled first deployment of a newly created application, **When** the user retries, **Then** only the remaining files are uploaded and the result is Verified.
5. **Given** a cancelled deployment, **When** the user runs Preview, **Then** the files already uploaded are not shown as conflicts.

---

### User Story 3 - Cancel slow steps before anything is written (Priority: P3)

During the build and while the extension reads the application from SAP, the developer can cancel and the operation stops straight away with nothing written.

**Why this priority**: These steps can take long on large applications, but stopping them carries no risk because no write has happened.

**Independent Test**: Cancel during the build and during the read of a large application; check that the operation ends promptly and SAP is unchanged.

**Acceptance Scenarios**:

1. **Given** the build is running, **When** the user cancels, **Then** the operation stops and nothing is written to SAP.
2. **Given** files are being read from SAP, **When** the user cancels, **Then** reading stops before the next file and nothing is written.
3. **Given** the final verification is running, **When** the user looks at the notification, **Then** no cancel is offered, because all files are already on SAP.

---

### Edge Cases

- Cancel is pressed while the last file is being written: the file completes and the deployment continues to final verification as normal.
- Cancel is pressed more than once: the effect is the same as once.
- The network fails while the current file is finishing after a cancel: the run follows the existing interruption handling and is not recorded as Cancelled with a clean state.
- The preload has not yet been uploaded when the user cancels: the message warns that the app may still run the previous preload.
- The window is closed after a cancel: the Cancelled result is already saved and can be continued later.
- A deployment bound to a transport request is cancelled: files already uploaded stay recorded in that request; the request is not released or changed otherwise.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The deployment progress notification MUST offer Cancel.
- **FR-002**: During upload, the deployment MUST stop only between files.
- **FR-003**: A write in progress MUST NEVER be aborted; the current file MUST finish uploading and be read back before the deployment stops.
- **FR-004**: A cancelled run MUST be recorded with the result "Cancelled", separate from Interrupted and failed, and that record MUST be saved before the user is informed.
- **FR-005**: A cancelled run MUST be reported with an information message, not a failure message.
- **FR-006**: The message MUST state how many of how many files were uploaded, to which application, and that the app may still run the previous preload until the deployment is finished.
- **FR-007**: The message MUST offer **Continue Deployment** and **Show Changes**.
- **FR-008**: **Retry Interrupted Deployment** MUST be able to resume a cancelled run and upload only the remaining files, for both an existing and a newly created application.
- **FR-009**: Cancelling MUST NOT update the deployment baseline.
- **FR-010**: Files uploaded before the cancel MUST NOT appear as conflicts afterwards.
- **FR-011**: Building and reading from SAP MUST be cancellable and stop without delay; reads from SAP check for cancellation between files.
- **FR-012**: Cancel MUST NOT be offered during the final verification.
- **FR-013**: Cancelling MUST NOT undo, delete or revert files already uploaded, and both the message and the user guide MUST say so.
- **FR-014**: History entries and application rows MUST show the label Cancelled for a cancelled run.
- **FR-015**: Cancelling MUST NOT release, delete or alter a transport request.
- **FR-016**: Cancellation behaviour MUST be verifiable without VS Code and MUST add no runtime dependency.

### Key Entities

- **Deployment run**: One execution of a deployment with its list of files, progress and result (Verified, Interrupted, Cancelled or failed).
- **Run record**: The saved state of a run, written around every file, from which a retry continues.
- **Baseline**: The last verified deployed state of an application, used to decide what changed.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After a cancel, zero files are left in an unknown state in 100% of tested runs.
- **SC-002**: The number of files written equals the number completed at the moment of the cancel (0 before the first file, N after file N).
- **SC-003**: A retry after a cancel writes only the remaining files and ends as Verified in 100% of tested runs, for existing and newly created applications.
- **SC-004**: A cancel during build or reading produces zero writes.
- **SC-005**: A user can stop a deployment without closing the window.
- **SC-006**: Every cancelled run appears in history with the result Cancelled.

## Assumptions

- "Stops straight away" for build and reading means before the next file or step starts; the plan gives no time limit.
- The existing retry accepts any result other than Verified, so no separate retry command is needed for cancelled runs.
- Rollback is out of scope and not planned for v1.0; a cancelled deployment is finished by continuing it or by deploying again.
- Every remote change still follows the explicit confirmation given before the deployment started; continuing a cancelled run goes through the existing retry flow.
- This feature is finished before the live transport test (spec 002) and is included in its interruption scenarios.

## Implementation Notes

Technical design is in FEATURE-PLAN.md, section "Feature 13: Safe Cancel During Deployment".
