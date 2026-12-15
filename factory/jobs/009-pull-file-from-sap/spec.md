# Feature Specification: Pull Individual Files from SAP into an Existing Project

**Feature Branch**: `009-pull-file-from-sap`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 2: pull or sync individual files from SAP into an existing local project."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Pull one conflicting file (Priority: P1)

A colleague or a production hotfix changed a view or controller directly on SAP. Preview reports the file under **Conflicts**. The developer pulls the SAP version of that one file into the local project. After that the file is no longer a conflict, and other local edits are untouched.

**Why this priority**: Today a whole application can only be imported into an empty folder. A developer with an existing project has no way to take over one remote change, so conflicts can only be resolved by overwriting SAP or by copying text by hand.

**Independent Test**: Change one file on SAP outside the extension, run Preview, pull the file, and confirm that the local file equals the SAP version and that the conflict is gone.

**Acceptance Scenarios**:

1. **Given** a file is listed under **Conflicts**, **When** the developer chooses "Pull File from SAP", **Then** a confirmation lists the exact local path that will be overwritten.
2. **Given** the developer confirms, **When** the pull finishes, **Then** the local file has the content read from SAP and the file no longer appears as a conflict in **Changes to Deploy**.
3. **Given** the developer has other local edits that are not deployed, **When** one file is pulled, **Then** those other files keep their content and are still shown as changes to deploy.
4. **Given** the developer cancels the confirmation, **When** the dialog closes, **Then** no local file has changed and no stored state has changed.

---

### User Story 2 - Pull a file that exists only on SAP (Priority: P2)

A file is listed under **Kept on SAP** because it is not in the local project. The developer pulls it so that the project contains it.

**Why this priority**: It completes the picture for remote changes (new files added on SAP), but it is less frequent than conflicts on existing files.

**Independent Test**: Add a file to the BSP application outside the extension, run Preview, pull the file from **Kept on SAP** and confirm it exists locally with the same content.

**Acceptance Scenarios**:

1. **Given** a file is listed under **Kept on SAP**, **When** the developer chooses "Pull File from SAP", **Then** the confirmation lists the exact local path that will be created.
2. **Given** the developer confirms, **When** the pull finishes, **Then** the file exists in the project with the content read from SAP, and missing local folders on its path have been created.

---

### User Story 3 - Pull all conflicting files at once (Priority: P3)

Several files conflict. The developer pulls all of them with one action on the **Conflicts** group.

**Why this priority**: A convenience on top of story 1 for larger remote changes.

**Independent Test**: Create three conflicts, run "Pull All Conflicting Files from SAP", and confirm all three are resolved after a single confirmation.

**Acceptance Scenarios**:

1. **Given** three files are listed under **Conflicts**, **When** the developer chooses "Pull All Conflicting Files from SAP", **Then** one confirmation lists all three local paths that will be overwritten.
2. **Given** the developer confirms, **When** the pull finishes, **Then** all three files have the SAP content and the **Conflicts** group no longer lists them.

---

### Edge Cases

- The remote path would leave the project (contains `..`), contains control characters, ends in a dot or space, or uses a Windows reserved device name (`CON`, `NUL`, `AUX`, `COM1` and so on): the file is rejected and nothing is written.
- The target file or any existing folder above it is a symbolic link or a Windows directory junction: the file is rejected and nothing is written.
- The session has expired: the normal sign-in error is shown and no local file is changed (existing behaviour, not restated in the plan).
- The write is interrupted: when the file is replaced as a whole, it keeps its previous content or has the new content. With a direct write a partial file is possible (see FR-006).
- In a pull of several files, one file is rejected or fails: [NEEDS CLARIFICATION: the plan does not say whether the remaining files are still pulled or the whole action stops.]
- No baseline exists yet for the target when a file is pulled: [NEEDS CLARIFICATION: the plan describes updating one entry of an existing baseline only.]

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Users MUST be able to pull a single file from SAP for any file listed under **Conflicts** or **Kept on SAP**.
- **FR-002**: Users MUST be able to pull all files listed under **Conflicts** with one action on that group.
- **FR-003**: Before any local file is written, the system MUST show a confirmation listing the exact local paths that will be overwritten or created. Without confirmation nothing is written.
- **FR-004**: The system MUST reject remote paths that contain path traversal, control characters, trailing dots or spaces, or Windows reserved device names.
- **FR-005**: The system MUST refuse to write when the target file or any existing parent folder is a symbolic link or a Windows directory junction.
- **FR-006**: A local file MUST be written only after the confirmation. The plan prefers replacing the file as a whole, so that a failed write leaves no partial file, and also allows a direct write after confirmation.
- **FR-007**: After a successful pull, the stored baseline MUST be updated for the pulled file only, so that the file no longer shows as a conflict.
- **FR-008**: A pull MUST NOT change the content or the reported state of any other local file.
- **FR-009**: After a pull, **Changes to Deploy** MUST be refreshed to show the new state.
- **FR-010**: Pulling MUST NOT change anything on SAP.
- **FR-011**: The path checks and the write MUST be verifiable by automated tests without VS Code, covering traversal paths, Windows reserved names, links and junctions, and valid overwrites.

### Key Entities

- **Pulled file**: A file identified by its path inside the application, with the content read from SAP at the moment of the pull.
- **Baseline entry**: The stored record, per target and file, of the content last known to match SAP. A pull updates the entry of the pulled file only.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A developer resolves a single-file conflict in favour of the SAP version with one action and one confirmation, without opening SAP GUI.
- **SC-002**: After pulling a file and running Preview again with no further changes, that file is reported as neither changed nor conflicting.
- **SC-003**: In automated tests, 100% of unsafe paths (traversal, reserved names, links, junctions) are rejected with zero bytes written.
- **SC-004**: In automated tests, a pull of one file leaves the reported state of every other file identical to the state before the pull.
- **SC-005**: A pull sends no request to SAP that changes data.

## Assumptions

- The file is read from SAP at the moment of the pull, so the developer receives the current SAP version, which may be newer than the one seen in Preview.
- [NEEDS CLARIFICATION: SAP stores some text files with CRLF line endings. The plan does not say whether a pulled text file keeps the line endings as stored on SAP or is converted to the project's line endings.]
- The existing size limit for reading a single file from SAP also applies to pulls.
- Pulling works on the standard `webapp` source folder only, as does the rest of the product.
- The feature uses the existing connection and stored secret, and adds no runtime dependencies.
- The plan defines no "Additional Requirements" or "Done When" list for this feature. The acceptance scenarios above are derived from its technical design and verification section.

## Implementation Notes

Technical design: see FEATURE-PLAN.md, "Feature 2: Pull / Sync Individual Files from SAP into an Existing Project".
