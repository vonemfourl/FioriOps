# Feature Specification: Local Change Indicator, Explorer Actions and Optional $TMP Quick Upload

**Feature Branch**: `011-dirty-file-badge`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 9: local dirty-file watcher, Activity Bar badge, Explorer context actions and optional single-file quick sync for $TMP."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See at a glance that local changes are not deployed (Priority: P1)

A developer edits files in an application that was deployed before. Without running Preview, the application's row in the **Applications** view shows how many local files changed since the last deployment, and the Fiori Deploy icon shows a badge. Today the row only says "not previewed yet · click to preview" until the developer starts a Preview, which runs a build and contacts SAP.

**Why this priority**: It gives constant feedback at no cost and prevents forgotten deployments. It needs no SAP access, so it can be delivered and tested alone.

**Independent Test**: Deploy an application, edit one view file on disk, wait half a second, and check the row text and the badge while recording that no request was sent to SAP.

**Acceptance Scenarios**:

1. **Given** an application with a saved baseline for its selected target, **When** the developer saves a change to a source file, **Then** within about half a second the application row shows the number of changed files and the target, for example "3 local files changed · ZMY_APP on DEV 100".
2. **Given** at least one application has local changes, **When** the view updates, **Then** the Fiori Deploy view shows a badge with a count and the tooltip "Local changes not yet deployed".
3. **Given** the developer creates or deletes a source file, or changes `fdm.config.json` or `ui5.yaml`, **When** the change is saved, **Then** the row and the badge are recalculated.
4. **Given** the developer reverts all edits so that the files match the baseline again, **When** the view updates, **Then** the row no longer reports changed files and the badge is reduced accordingly.
5. **Given** any local change, **When** the indicator is recalculated, **Then** no build is started and no request is sent to SAP.

---

### User Story 2 - Start Preview or Deploy from the File Explorer (Priority: P2)

A developer right-clicks a project folder, its `ui5.yaml` or its `manifest.json` in the VS Code File Explorer and starts **Preview Deployment** or **Deploy…** for that project.

**Why this priority**: It shortens the way to the two main commands, especially in workspaces with several applications, but adds no new capability.

**Independent Test**: In a workspace with two applications, right-click the folder of the second one, choose Preview Deployment and check that the preview runs for that application.

**Acceptance Scenarios**:

1. **Given** a folder, a `ui5.yaml` or a `manifest.json` in the File Explorer, **When** the developer opens the context menu, **Then** **Preview Deployment** and **Deploy…** are offered.
2. **Given** the developer chooses one of them, **When** the command starts, **Then** it runs for the project that the clicked item belongs to, with the same steps and confirmations as when started from the Fiori Deploy view.

---

### User Story 3 - Quick upload of the current file to $TMP (Priority: P3, optional)

During development against a `$TMP` application, a developer uploads only the file open in the editor, without rebuilding the preload, to try a change quickly.

**Why this priority**: It is marked optional in the plan. It changes SAP outside the normal deployment flow and leaves the preload out of date, so it is the last and most restricted part.

**Independent Test**: With a `$TMP` target and a baseline, change one controller, run the quick upload, and confirm on SAP that only that file changed and that the reminder was shown.

**Acceptance Scenarios**:

1. **Given** the application's active target is a live `$TMP` package and a baseline exists, **When** the developer runs "Quick Upload Current File to $TMP (Skip Preload)" on a source file of that application and confirms, **Then** only that file is uploaded, it is checked for a conflict before the upload and read back afterwards.
2. **Given** the upload succeeded, **When** the result is shown, **Then** the developer is reminded to run the application with the component preload switched off, or to run a full Incremental deployment when finished.
3. **Given** the target is a transportable package, a simulation, or has no baseline, **When** the developer looks for the command, **Then** it is not available.
4. **Given** the file was changed on SAP since the last deployment, **When** the developer runs the quick upload, **Then** the file is not overwritten and the conflict is reported.

---

### Edge Cases

- Many files change at once (branch switch, formatter run): the indicator is recalculated once after the changes settle, not once per file.
- The application has no baseline for its selected target: there is nothing to compare with; the row keeps its existing "not previewed yet" text and the application adds nothing to the badge.
- A file that `fdm.config.json` excludes from deployment is edited: it does not count as a local change.
- The right-clicked folder does not belong to a recognisable UI5 project: the command reports that no application was found and does nothing else.
- The source folder contains a symbolic link or an unreadable file: the indicator does not fail the view; the application row reports that the local state could not be determined.
- The active editor shows a file outside the application's source folder: the quick upload is not available.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST observe changes (create, change, delete) to application source files and to the project files `fdm.config.json` and `ui5.yaml`.
- **FR-002**: After a change, the system MUST recalculate the local change state after a short quiet period (400 ms in the plan), so that a burst of changes causes one recalculation.
- **FR-003**: The recalculation MUST use local files only. It MUST NOT start a build and MUST NOT send any request to SAP.
- **FR-004**: Local changes MUST be determined by comparing the current source files with the saved baseline of the application's selected target.
- **FR-005**: The application row MUST show the number of locally changed files together with the BSP application and the target system and client.
- **FR-006**: The Fiori Deploy view MUST show a badge when local changes exist, with the tooltip "Local changes not yet deployed". The badge value is [NEEDS CLARIFICATION: the plan allows either the number of applications with changes or the total number of changed files].
- **FR-007**: The File Explorer context menu MUST offer **Preview Deployment** and **Deploy…** on folders and on `ui5.yaml` and `manifest.json` files, and run them for the project of the clicked item.
- **FR-008**: Commands started from the File Explorer MUST require the same confirmations as the same commands started elsewhere.
- **FR-009**: The quick upload MUST be enabled only when the application's active target is a live `$TMP` package and a baseline exists.
- **FR-010**: The quick upload MUST upload only the file in the active editor, MUST refuse to overwrite a file that changed on SAP, and MUST read the file back to verify it.
- **FR-011**: The quick upload MUST require explicit confirmation before it changes SAP, in line with the product rule that every remote change is confirmed.
- **FR-012**: After a quick upload the system MUST remind the user to run with the component preload switched off or to finish with a full Incremental deployment.
- **FR-013**: The quick upload MUST NOT delete anything on SAP and MUST NOT involve transport requests.
- **FR-014**: The comparison of local files with the baseline MUST be verifiable by automated tests without VS Code. The feature MUST add no runtime dependencies.

### Key Entities

- **Local change state**: Per application and selected target: the number of source files whose content differs from the saved baseline, including new and removed files.
- **Baseline**: The stored record of file contents last known to match SAP for a target. It is read, not changed, by the indicator.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After a source file is edited on disk, the application row and the badge reflect the change within 500 ms, with zero requests sent to SAP and no build started.
- **SC-002**: Recalculating the local change state of an application with 200 source files takes less than 30 ms on a typical developer machine.
- **SC-003**: A developer can start Preview or Deploy for a project with two clicks from the File Explorer.
- **SC-004**: A quick upload of one file completes, including conflict check and read-back, in under 1 second after confirmation on a normal connection.
- **SC-005**: In tests, the quick upload is unavailable for 100% of targets that are not a live `$TMP` package with a baseline.

## Assumptions

- The plan does not mention a confirmation for the quick upload. One is required here because the product confirms every remote change; the 1-second target is measured after the user confirms.
- [NEEDS CLARIFICATION: the plan does not say whether a quick upload updates the baseline for that file or adds a history entry.]
- The plan states none of the edge cases above except the single recalculation after a burst of changes. The others (no baseline, excluded files, a folder that is not a UI5 project, links or unreadable files, an editor file outside the source folder) describe the least surprising behaviour and need review.
- The indicator covers the standard `webapp` source folder only.
- The plan also lists an editor context menu entry; it is assumed to be the entry point for the quick upload.
- The plan defines no "Additional Requirements" or "Done When" list for this feature. The acceptance scenarios are derived from its technical design and verification section.

## Implementation Notes

Technical design: see FEATURE-PLAN.md, "Feature 9: Instant Local Dirty-File Watcher, Activity Bar Badge & Explorer Context Actions".
