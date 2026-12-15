# Feature Specification: Opt-In Deletion of Orphaned Files on SAP

**Feature Branch**: `008-orphan-delete`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 3: explicit, opt-in deletion of old files that remain on SAP after they were renamed or removed locally."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Delete selected orphaned files (Priority: P1)

A developer renamed or removed files in the local project. The old files are still stored in the BSP application on SAP and are listed under **Kept on SAP**. The developer selects some of them, reads a confirmation that names every file and the target, and deletes them. The extension checks afterwards that each file is gone.

**Why this priority**: Without this, old files stay on SAP forever. They confuse colleagues who look at the application in SAP and may expose code that was meant to be retired. This is the purpose of the feature.

**Independent Test**: Deploy an application, remove one file locally, deploy again, then delete the orphan through the new action and confirm in SAP that only that file is gone.

**Acceptance Scenarios**:

1. **Given** the latest deployment for the target is Verified and nothing is waiting to be uploaded, **When** the developer starts "Delete Orphaned File on SAP…" from the **Kept on SAP** group, **Then** a list of orphaned files is shown with none ticked.
2. **Given** the developer ticked two files, **When** the confirmation opens, **Then** it shows the system, client, BSP application, package, transport request (if any) and the exact remote path of each of the two files, states that there is no undo, and offers to save a local copy of each file first.
3. **Given** the developer confirms, **When** deletion finishes, **Then** each file has been checked to be absent on SAP, the files no longer appear under **Kept on SAP**, and the history contains a Delete entry.
4. **Given** the developer cancels the confirmation, **When** the dialog closes, **Then** nothing on SAP has changed.
5. **Given** the BSP application is in a transportable package, **When** the developer deletes a file, **Then** the deletion is recorded in a modifiable request that the developer chose or that already locks the application, and the request is not released.

---

### User Story 2 - Deletion is not offered or is refused when it is unsafe (Priority: P2)

The developer is protected from deleting the wrong thing: files that were only excluded from deployment, files that changed on SAP since the preview, files the running application may still need, and the application itself.

**Why this priority**: Deletion cannot be undone. The safeguards are what make it acceptable to add deletion to a product that so far never deleted anything.

**Independent Test**: For each safeguard, set up the condition and confirm that the delete action is missing or refused and that SAP received no delete request.

**Acceptance Scenarios**:

1. **Given** a file is on SAP and is left out of deployment by `exclude` in `fdm.config.json`, **When** the developer views **Kept on SAP**, **Then** the file is labelled "excluded by fdm.config.json" and cannot be selected for deletion.
2. **Given** the latest deployment for the target is not Verified, or files are still waiting to be uploaded, **When** the developer looks for the delete action, **Then** it is not offered and the reason is stated.
3. **Given** a file was changed on SAP after the preview, **When** the developer confirms its deletion, **Then** the file is not deleted and the developer is told to run Preview again.
4. **Given** any Incremental or Full deployment, **When** it runs, **Then** it sends no delete request, whatever the project or configuration contains.
5. **Given** any input, **When** a deletion would remove the whole BSP application, **Then** it is refused.

---

### User Story 3 - Know what happened when deletion stops partway (Priority: P3)

The developer deletes several files and the network fails or SAP rejects one of them. The history shows, per file, whether it was deleted, failed or is uncertain.

**Why this priority**: Partial results are rare, but without a record the developer would have to inspect SAP by hand to find out what is left.

**Independent Test**: Delete three files against a test server that fails on the second, then read the history entry.

**Acceptance Scenarios**:

1. **Given** three files were confirmed for deletion and the second fails, **When** the run ends, **Then** the history entry lists which files were deleted, which failed and which are uncertain.
2. **Given** a deleted file was verified as absent, **When** the next Preview runs, **Then** the file is no longer reported as kept, changed or conflicting.

---

### Edge Cases

- The session expires between confirmation and deletion: nothing is deleted and the normal sign-in error is shown.
- The transport request is released, unknown or unsuitable at the time of deletion: the deletion is rejected before any file is removed.
- A folder on SAP is empty after its last file was deleted: the folder is left in place in this version.
- The check after deletion cannot be completed (for example, the connection drops): the file is recorded as uncertain, not as deleted.
- The same file is deleted by someone else between selection and confirmation: the file is reported as already absent or changed; no other file is affected.
- The developer asks for a local copy and the copy cannot be written: [NEEDS CLARIFICATION: the plan does not say where local copies are saved or whether a failed copy blocks deletion.]

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Incremental and Full deployments MUST NOT delete anything on SAP. An automated test MUST assert this.
- **FR-002**: Remote deletion MUST be reachable only through an explicit action on files in the **Kept on SAP** group.
- **FR-003**: The delete action MUST be offered only when the latest deployment for the target is Verified and no files are waiting to be uploaded.
- **FR-004**: Users MUST select the files to delete individually. No file is selected by default. There MUST be no "delete all" action in this version.
- **FR-005**: Files that are on SAP only because `fdm.config.json` excludes them from deployment MUST be labelled "excluded by fdm.config.json" and MUST NOT be offered for deletion.
- **FR-006**: Before deleting, the system MUST show a confirmation that names the system, client, BSP application, package, transport request and every remote path, and that states there is no undo.
- **FR-007**: The confirmation MUST offer to save a local copy of each selected file before it is deleted.
- **FR-008**: Immediately before deleting a file, the system MUST read it again from SAP and MUST NOT delete it if its content differs from the previewed state.
- **FR-009**: Each deletion MUST be conditional on the exact version of the file that was just read. An unconditional or wildcard deletion MUST be refused.
- **FR-010**: Deleting the BSP application itself MUST be impossible through the extension.
- **FR-011**: For a BSP application in a transportable package, deletion MUST require an eligible modifiable request and MUST be recorded in it. Without one, nothing is deleted. The extension MUST NOT release the request.
- **FR-012**: After each deletion the system MUST verify that the file is absent on SAP.
- **FR-013**: The deployment history MUST record each delete run and, per file, whether it was deleted, failed or is uncertain.
- **FR-014**: A file verified as deleted MUST be removed from the stored baseline for that target.
- **FR-015**: Empty folders MUST be left on SAP. Folder deletion is out of scope until it has been tested separately.
- **FR-016**: The feature MUST NOT ship until the change of the "never delete" decision has been approved and recorded in the decision log, and the security assessment and threat model have been updated.
- **FR-017**: The feature MUST NOT ship until the delete request has been confirmed on a disposable BSP application: its address, the transport request parameter, the success status, and whether a stale version is rejected.
- **FR-018**: Before release, one deletion in `$TMP` and one in a transportable package MUST have been checked in SE80, and the second also in SE09.

### Key Entities

- **Orphaned file**: A file stored in the BSP application on SAP that is not part of the files staged for deployment and is not excluded by project configuration.
- **Excluded file**: A file on SAP that the project configuration leaves out of deployment. Shown, never deletable.
- **Delete history entry**: A record of one delete run with target, time and the per-file outcome (deleted, failed, uncertain).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In automated tests, Incremental and Full deployments send zero delete requests.
- **SC-002**: In automated tests, 100% of these attempts are refused with nothing deleted: whole-application deletion, unconditional deletion, missing transport request on a transportable package, and a file changed since the preview.
- **SC-003**: A developer can remove one orphaned file from SAP without leaving VS Code, and the file is absent when checked in SE80.
- **SC-004**: After a delete run that stops partway, the history accounts for every selected file with exactly one of: deleted, failed, uncertain.
- **SC-005**: The two live checks (one in `$TMP`, one in a transportable package) are recorded in the test results before release.

## Assumptions

- Remote deletion is currently an excluded operation in this project ("never used"). Whether it is allowed at all is an open decision. If approval is delayed, the product ships without this feature and documents that old files are kept.
- The delete request described in the plan is an assumption. It has not been tried on the target system.
- [NEEDS CLARIFICATION: if SAP does not reject a deletion made against a stale version, a short gap remains between the re-read and the deletion. The project owner must decide whether that gap is acceptable before shipping.]
- The plan's technical design mentions optional clean-up of empty folders. The review requirement to leave folders in place takes precedence for this version.
- The edge cases for an expired session and for a file removed by someone else before confirmation are not stated in the plan. They follow from the re-read before deletion and from existing sign-in behaviour, and need review.
- Deletion can be exercised in automated tests without VS Code and without a real SAP system, and adds no runtime dependencies.
- Deletion uses the existing connection and its stored secret; no new credentials are introduced.

## Implementation Notes

Technical design: see FEATURE-PLAN.md, "Feature 3: Explicit, Opt-In Remote File Deletion (Orphan Cleanup)".
