# Feature Specification: Replace only the generated preload

**Feature Branch**: `051-replace-only-the-preload`
**Created**: 2026-12-22
**Status**: Implemented on 0.5.0, tested with mocks and Simulation only
**Input**: Fix list of 2026-12-22, finding F06: every source is the same here and on SAP, only `Component-preload.js` differs there. Incremental calls it a conflict and offers no way out but Full, which writes every file.

## Problem Statement

The preload is generated. When it is the only file SAP changed, nothing in the comparison tells what it holds, so the planner keeps it a conflict (`docs/adr/2026-12-17-preload-replacement-needs-every-bundle-input.md`). The developer cannot merge or keep it, and Full rewrites the whole application to replace one generated file.

## Goals & Non-Goals

**Goals**

- One explicit row command that builds the preload again and writes that file only.
- The proof is made from the reads of the run that writes, never from the row.
- Refused with the reason, and with no write, whenever the proof is incomplete.

**Non-Goals**

- The planner's rule for Incremental, Full and a retry. The preload stays a conflict there.
- Any automatic choice of Full, any deletion, any change to a source file.

## User Scenarios & Testing

### User Story 1 - Only the preload differs (Priority: P1)

**Acceptance Scenarios**:

1. **Given** a preview in which `Component-preload.js` is the only conflict and every other file equals SAP's, **When** the user runs **Regenerate and Replace Preload on SAP…** and confirms, **Then** the confirmation names system, client, BSP application, package, request and file, and SAP receives exactly one PUT, of `Component-preload.js`, with the ETag just read, followed by the readback and the final check.
2. **Given** the confirmation is dismissed, **Then** nothing is written.
3. **Given** SAP already holds the file built now, **Then** nothing is written and nothing is asked.
4. **Given** the run is verified, **Then** only the preload's entry of the deployment record moves; no source's entry does.

### User Story 2 - The proof is incomplete (Priority: P1)

**Acceptance Scenarios**:

1. **Given** SAP's preload changed again since the comparison, **Then** nothing is written and the message asks for a new preview.
2. **Given** SAP has a module the project lacks or excludes, however old, or a file differs in either direction, **Then** the command is not offered; if that came up after the preview, it is refused with the file names.
3. **Given** a build with inputs FioriOps cannot list, build files as the source, a preview of selected files, no deployment record, or an unfinished deployment, **Then** the command is not offered and is refused.
4. **Given** SAP changes between the plan and the write, **Then** the existing check before the first write stops the run.

## Requirements

- **FR-001**: `whyNot()` in `src/artifact.ts` is pure and is the only place that decides.
- **FR-002**: The write set is checked to be exactly `Component-preload.js` before the first write.
- **FR-003**: Journal, transport choice, `If-Match`, readback, final check, cancel and Continue Deployment are those of every deployment.
