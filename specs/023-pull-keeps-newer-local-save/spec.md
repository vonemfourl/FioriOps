# Feature Specification: Pull never replaces a newer local save

**Feature Branch**: `023-pull-keeps-newer-local-save`
**Created**: 2026-12-17
**Status**: Built
**Input**: Review of 0.3.4 (finding R1, job 035-A): a save made while the Pull confirmation is open is overwritten by the pulled bytes. `src/rowcommands.ts` checked unsaved editors only before the question; `replace()` in `src/pull.ts` checked only that the file still existed before the rename.

## User Scenarios & Testing

### User Story 1 - A save during the confirmation survives (Priority: P1)

A developer pulls `Component.js` from SAP. While the confirmation is open, the editor (or auto-save, a formatter, `git checkout`) saves a newer `Component.js`. The developer then clicks Continue. The newer local file stays as it is, its baseline entry is unchanged, and a warning names the file and offers **Preview Again**.

**Acceptance Scenarios**:

1. **Given** a save with different content, the same byte length, or only CRLF instead of LF line endings, **When** Continue is clicked, **Then** the file is not written and its baseline entry is unchanged.
2. **Given** an editor that gets unsaved changes of the file during the question, or edits it at all (its document version changes), **Then** the file is not written.
3. **Given** Pull All Conflicting Files and a save of the second file during the question, **Then** the first file is pulled and its baseline entry advances; the second and every later file stay as they are on disk and in the baseline; the warning says "Pulled 1 of N files" and names the second file.
4. **Given** a symbolic link put in place of the file during the question, **Then** nothing is written through it (as before).
5. **Given** SAP changed again since the preview, **Then** the confirmation says so and the current SAP version is written (as before).

### Edge Cases

- A save between the last check and the rename itself: the remaining window is the time between reading the file once more and `rename()`, microseconds on a local disk. A save in that window is overwritten. No portable file API closes it.
- On Windows `O_NOFOLLOW` does not exist; the check that the file is no link rests on `lstat` there, as for every other pull check.
- A clean open document whose edit was undone during the question also stops the pull (its version changed), reported as changed since the confirmation. Safe, and the next pull works.
- Each listed local file is read whole to hash it, before the question and before its rename; a very large local file at a pulled path costs that memory.

## Requirements

- **FR-001**: Before the question, every listed local file MUST be recorded as absent, or by SHA-256 and length of its raw bytes (never the CRLF-normalised digest), together with the version of an open editor document.
- **FR-002**: After the question, the pull MUST stop when the preview it was made from is no longer the current one.
- **FR-003**: Immediately before each file is written, and again immediately before its rename, the file MUST be checked against FR-001 and for unsaved or newer editor content; on any difference that file and every later one are not written.
- **FR-004**: Files written before the refusal keep their pull; only their baseline entries advance.
- **FR-005**: The refusal MUST be a warning that names the file, says how many files were pulled, and offers Preview Again for the same project.
- **FR-006**: Every existing guarantee stays: paths only below `webapp/`, no write through a link or junction, case collisions refused, exclusive temporary file, file mode kept, cleanup on failure, tool files skipped.
- **FR-007**: Engine files do not import `vscode`; the editor state is asked through `Ui.document()`.

## Success Criteria

- The `node:test` cases named "pull …" in `test/commands.test.cjs` and the local-save cases in `test/pull.test.cjs` pass; they fail at 0.3.4. (The review's external probe `review-pull-matrix.cjs --assert` also passes; it is not kept in the repository.)
- `bash factory/checks.sh` passes.
