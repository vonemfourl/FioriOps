# Feature Specification: Side-by-Side Diff Viewer (Local vs. Live SAP)

**Feature Branch**: `003-sap-diff-viewer`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 1: Side-by-Side Diff Viewer (Local vs. Live SAP)."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Compare a changed or conflicting file with SAP in one click (Priority: P1)

After a Preview, a developer clicks a text file listed as modified, as differing from SAP, or under Conflicts in **Changes to Deploy**. A side-by-side comparison opens with the SAP version on one side (read-only) and the local file on the other.

**Why this priority**: Users are asked to overwrite SAP files without seeing what would be lost. Today a click only opens the local file, so the SAP side can be seen only in SAP GUI or Eclipse.

**Independent Test**: Run Preview on an application where one file was edited on SAP and one locally, click each row, and check that the comparison shows exactly the edited lines.

**Acceptance Scenarios**:

1. **Given** a Preview that lists a conflicting text file, **When** the user clicks the row, **Then** a comparison of the SAP version and the local file opens, titled with the application name and file path.
2. **Given** a file that differs from SAP only in LF/CRLF line endings, **When** the user opens the comparison, **Then** no differences are shown.
3. **Given** a remote file with CRLF line endings and one edited line, **When** the user opens the comparison, **Then** only that line is marked as changed.
4. **Given** any file row, **When** the user uses the inline open-file action, **Then** the local file opens directly as before.
5. **Given** a comparison is open and the user runs Preview again, **When** the comparison is reopened, **Then** it shows the SAP content as of the new Preview, not the earlier one.

---

### User Story 2 - Trust what the comparison shows (Priority: P2)

The developer can tell when the comparison cannot be relied on: the SAP file changed again after the Preview, the session expired, or one side does not exist.

**Why this priority**: A comparison that silently shows stale or empty content is worse than none, because the user would decide to overwrite on false information.

**Independent Test**: Change a file on SAP after Preview, expire the session, and open one-sided files; check the message or layout in each case.

**Acceptance Scenarios**:

1. **Given** the SAP file changed after the Preview, **When** the user opens the comparison, **Then** the message "SAP changed again since this preview. Run Preview again." is shown.
2. **Given** the SAP session has expired, **When** the user opens the comparison, **Then** the normal sign-in error is shown, not an empty SAP side that looks like a deleted file.
3. **Given** a new file with no SAP version, **When** the user opens the comparison, **Then** the SAP side is an empty document and nothing fails.
4. **Given** a file listed under Kept on SAP with no local version, **When** the user opens the comparison, **Then** the local side is an empty document and nothing fails.

---

### User Story 3 - Review conflicts at the moment of decision (Priority: P3)

When a Full deployment would overwrite conflicting files, the confirmation offers **Review Conflicts**. Choosing it cancels the deployment and opens **Changes to Deploy**.

**Why this priority**: It puts the comparison where the overwrite decision is made, but the comparison itself (story 1) must exist first.

**Independent Test**: Start a Full deployment with at least one conflict, choose Review Conflicts, and check that nothing was written and the view is open.

**Acceptance Scenarios**:

1. **Given** a Full deployment that would overwrite conflicts, **When** the confirmation appears, **Then** it includes a **Review Conflicts** choice.
2. **Given** that confirmation, **When** the user chooses **Review Conflicts**, **Then** the deployment is cancelled with zero writes and **Changes to Deploy** opens.

---

### User Story 4 - Binary and generated files are handled sensibly (Priority: P4)

Clicking a binary file does not open unreadable content in a text comparison. The generated preload can be compared with the SAP preload on request.

**Why this priority**: These are less common cases; they prevent confusion but are not needed to judge most conflicts.

**Independent Test**: Click an image row, and use the context action on the preload row after a Preview.

**Acceptance Scenarios**:

1. **Given** a binary file row, **When** the user clicks it, **Then** no text comparison opens; the file opens as before or a size and SHA-256 summary is shown.
2. **Given** a Preview that generated a preload, **When** the user requests a comparison from the preload row's context menu, **Then** the generated preload is compared with the preload on SAP.

---

### Edge Cases

- A remote file larger than the 16 MiB read limit cannot be compared; the user is told why.
- The connection used for the Preview is removed while comparisons are open: the downloaded SAP content is discarded.
- The network fails while the SAP side is being fetched: an error is shown, not an empty SAP side.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Clicking a text file row marked modified, differs from SAP, or listed under Conflicts in **Changes to Deploy** MUST open a side-by-side comparison of the SAP version and the local file.
- **FR-002**: Every conflicting text file MUST be comparable with SAP in one click.
- **FR-003**: The comparison title MUST name the application and the file path and identify which side is SAP and which is local.
- **FR-004**: The SAP side MUST be read-only, and opening a comparison MUST NOT change anything on SAP.
- **FR-005**: Line endings of the SAP text MUST be normalized so that a file differing only in LF/CRLF shows no differences.
- **FR-006**: An inline action MUST remain on each row to open the local file directly.
- **FR-007**: A comparison MUST reflect the SAP content of the latest Preview; a new Preview MUST invalidate earlier SAP-side content.
- **FR-008**: When the freshly downloaded SAP content does not match what the Preview recorded, the system MUST show "SAP changed again since this preview. Run Preview again."
- **FR-009**: For a file that exists on only one side (new locally, or Kept on SAP), the system MUST show an empty document on the missing side instead of failing.
- **FR-010**: An expired session or failed read MUST produce the normal sign-in or connection error and MUST NOT appear as an empty SAP side.
- **FR-011**: The confirmation for a Full deployment that would overwrite conflicts MUST include **Review Conflicts**, which cancels the deployment and opens **Changes to Deploy**.
- **FR-012**: Binary files MUST NOT be opened in a text comparison; the system opens the file as before or shows a byte-size and SHA-256 summary.
- **FR-013**: Users MUST be able to compare the generated preload from the Preview with the preload on SAP through a context-menu action.
- **FR-014**: Downloaded SAP content MUST be kept in memory only. It MUST NOT be written to workspace state, history or logs.
- **FR-015**: Downloaded SAP content MUST be cleared when its connection is removed.
- **FR-016**: Remote reads for comparison MUST respect the existing 16 MiB size limit.
- **FR-017**: The feature MUST add no runtime dependency and MUST NOT store or log credentials.

### Key Entities

- **SAP version**: The content of one file as currently stored on SAP for an application, shown read-only.
- **Preview record**: The fingerprint of each remote file taken at Preview time, used to detect that SAP changed again.
- **Change row**: One file in **Changes to Deploy**, in one of the groups Upload, Conflicts, Kept on SAP or Unchanged.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of conflicting text files in a Preview open a comparison with a single click.
- **SC-002**: A file that differs only in line endings shows zero differences.
- **SC-003**: Zero cases in testing where an expired session, a failed read or a stale Preview shows an empty or outdated SAP side without a message.
- **SC-004**: Choosing Review Conflicts results in zero writes to SAP.
- **SC-005**: After a comparison session, zero bytes of SAP source are found in workspace state, history or logs.

## Assumptions

- Unchanged rows keep their current click behaviour; the plan changes only modified, differs-from-SAP and Conflicts rows.
- The plan allows two behaviours for binary files (open as before, or show a size and hash summary); either satisfies FR-012.
- Comparison is read-only. Pulling SAP content into the local project is a separate feature (FEATURE-PLAN.md Feature 2).

## Implementation Notes

Technical design is in FEATURE-PLAN.md, section "Feature 1: Side-by-Side Diff Viewer (Local vs. Live SAP)".
