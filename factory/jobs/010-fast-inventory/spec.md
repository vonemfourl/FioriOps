# Feature Specification: Fast Inventory with Version-Tag Checks and Bounded Parallel Reads

**Feature Branch**: `010-fast-inventory`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "FEATURE-PLAN.md Feature 8: ETag-first inventory and bounded parallel reads from SAP."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Preview and deployment read SAP faster (Priority: P1)

A developer on a slow corporate VPN previews and deploys an application with about 200 files. Today every file on SAP is downloaded one after another, and a Preview followed by a Deploy reads the whole application three times. At 100 ms per request that is about 20 seconds per pass and about 60 seconds in total, mostly for files that did not change. With this feature the files are read several at a time, so each pass takes less time.

**Why this priority**: Waiting time is the main daily cost of the tool. Parallel reads help on every system, including those that do not support version-tag checks.

**Independent Test**: Run Preview against a test server with 200 files and a fixed delay per request, and compare the elapsed time and the highest number of simultaneous requests with the current release.

**Acceptance Scenarios**:

1. **Given** an application with many files on SAP, **When** Preview reads the inventory, **Then** files and folder listings are read in parallel, with never more than 6 read requests in progress at once.
2. **Given** a new session, **When** the inventory starts, **Then** the initial sign-in exchange completes before any parallel reads begin.
3. **Given** the parallel inventory, **When** it finishes, **Then** the reported plan (new, changed, conflicting, kept files) is identical to the plan a sequential inventory would produce.

---

### User Story 2 - Deployment safety is unchanged (Priority: P2)

The speed-up must not weaken what makes a deployment trustworthy: uploads happen one at a time in a fixed order, and every uploaded file is read back in full.

**Why this priority**: A faster tool that verifies less would be a regression. This story is the guard for stories 1 and 3 and must be delivered with the first of them.

**Independent Test**: Deploy against a test server that records request order and headers, and check the upload order and the final read-back requests.

**Acceptance Scenarios**:

1. **Given** a deployment with several files, **When** it uploads, **Then** folder creation, file uploads and the final preload upload happen strictly one at a time, with the preload last.
2. **Given** a file was just uploaded, **When** it is verified, **Then** it is read back in full without a version-tag check, even if a remembered entry exists.
3. **Given** a deployment is interrupted, **When** the history is read, **Then** the record of completed and uncertain files is as exact as it is today.

---

### User Story 3 - Unchanged files are not downloaded again (Priority: P3)

After the first inventory, the extension remembers a version tag (ETag) and a content hash for each file on SAP. On the next inventory it asks SAP whether each file still has that version. For unchanged files SAP answers without sending the file.

**Why this priority**: It removes most of the remaining transfer for repeated previews, but it depends on the SAP system honouring the check, so it comes after parallel reads.

**Independent Test**: Run Preview twice against a test server that supports the check and count the file bodies transferred in the second run.

**Acceptance Scenarios**:

1. **Given** a file was read before and SAP reports it as not modified, **When** the inventory runs, **Then** the remembered hash is used and no file content is transferred.
2. **Given** a file was read before and SAP returns its content (because it changed, or because the system ignores the check), **When** the inventory runs, **Then** the content is hashed as today and the remembered entry is replaced when SAP supplies a valid, strong version tag.
3. **Given** SAP returns no valid, strong version tag for a file, **When** the inventory runs, **Then** nothing is remembered for that file and it is read in full next time.

---

### User Story 4 - Importing an application is faster (Priority: P4)

A developer imports an existing BSP application into a new local project. Files are downloaded several at a time and the progress display stays correct.

**Why this priority**: Import is used less often than Preview, but has the same sequential bottleneck.

**Independent Test**: Import a 200-file application from a test server and check the number of simultaneous requests and the progress count.

**Acceptance Scenarios**:

1. **Given** an import of an application with many files, **When** it downloads, **Then** at most 6 files are read at once.
2. **Given** files finish in a different order than they started, **When** progress is shown, **Then** the count of completed files is correct at every step and reaches the total exactly once.

---

### Edge Cases

- An older Gateway patch ignores the version-tag check and always returns the file: the inventory is still correct, only without the saving.
- A file was replaced on SAP by another user between two previews: SAP returns the new content, the new hash is used, and the file is reported as changed or conflicting as today.
- One of several parallel reads fails or the session expires mid-inventory: the inventory fails with the normal error; no partial inventory is used for planning.
- The same BSP name exists on two systems or clients: remembered entries of one are never used for the other.
- A connection is removed or the workspace state is cleared: the next inventory reads every file in full.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST read files and folder listings from SAP in parallel during inventory, with a default limit of 6 simultaneous read requests.
- **FR-002**: The number of read requests in progress MUST never exceed the limit.
- **FR-003**: Parallel reads MUST start only after the initial sign-in exchange for the session has completed.
- **FR-004**: All requests that change SAP (folder creation, file creation and update, the final preload upload) MUST remain strictly sequential, with the preload uploaded last.
- **FR-005**: The system MUST remember, per system, client and BSP application, the version tag and content hash of each file read from SAP. Only tags and hashes are remembered, never file content or credentials.
- **FR-006**: When a remembered entry exists for a file, the inventory MUST ask SAP whether the file still has that version.
- **FR-007**: When SAP answers "not modified", the system MUST use the remembered hash without transferring the file.
- **FR-008**: When SAP returns the file content, the system MUST hash that content and MUST update the remembered entry only if SAP supplied a valid, strong version tag.
- **FR-009**: The read-back verification of newly uploaded files MUST always fetch the full content and MUST NOT use a version-tag check.
- **FR-010**: Importing a BSP application MUST use the same bounded parallel reads (limit 6) and MUST report progress correctly when files complete out of order.
- **FR-011**: The plan produced from a parallel or tag-checked inventory MUST equal the plan produced by a full sequential read of the same remote state.
- **FR-012**: The behaviour MUST be verifiable by automated tests without VS Code against a local test server: the concurrency bound, "not modified" hits, fallback when content is returned, and full read-back after an upload.
- **FR-013**: The feature MUST add no runtime dependencies.

### Key Entities

- **Remembered file version**: For one file of one BSP application on one system and client: the version tag SAP reported and the hash of the content that had that tag.
- **Inventory**: The list of files in the BSP application on SAP with a content hash for each, used to plan and verify deployments.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In automated tests, the highest number of simultaneous read requests during inventory and import is 6 or fewer.
- **SC-002**: On a system that honours the check, a second inventory of an unchanged application transfers zero file bodies.
- **SC-003**: On a system that ignores the check, the inventory result is identical to that of the current release.
- **SC-004**: In automated tests, 100% of uploaded files are read back in full after upload.
- **SC-005**: The elapsed time of Preview for a large application (about 200 files) is measured before and after and recorded; the time after is lower.
- **SC-006**: Upload order and history content for a deployment are identical to the current release for the same input.

## Assumptions

- The target system returns a version tag for each file read; this was observed on the reference system. Whether it also answers conditional reads with "not modified" is not recorded and may differ by Gateway patch. The feature must work either way.
- The limit of 6 is the default named in the plan. The plan does not ask for a user setting to change it.
- The plan gives no target time. It asks to measure with a large application before doing more for large projects.
- A Preview followed by a Deploy still reads the inventory three times; this feature makes each pass cheaper and does not remove a pass.
- The plan defines no "Additional Requirements" or "Done When" list for this feature. The acceptance scenarios are derived from its technical design and verification section.

## Implementation Notes

Technical design: see FEATURE-PLAN.md, "Feature 8: Fast ETag-First Inventory & Bounded Parallel HTTP Reads".
