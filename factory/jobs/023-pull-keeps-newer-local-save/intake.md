DECISION: ACCEPT
RISK: medium
SURFACES: code, security, ui
RESCOPED: no

## Summary
- Build `specs/023-pull-keeps-newer-local-save/spec.md` (review of 0.3.4, finding R1, job 035-A): a local save made while the Pull confirmation is open must survive.

## Scope
- `src/pull.ts`: record each listed local file's raw SHA-256 and length in `collect()`; check it, existence and the editor state in `replace()` before the temporary file and again just before the rename. A refusal is `LocalChanged` (a `Shown`).
- `src/rowcommands.ts`: editor versions recorded before the question; preview identity checked after it; a `LocalChanged` refusal is a warning with Preview Again. `pull()` was 133 lines: first a behaviour-preserving extraction of the confirmation text and the baseline update.
- `src/ui.ts`, `src/extension.ts`: `Ui.unsaved()` becomes `Ui.document()` (dirty and version). No `vscode` import outside `extension.ts`.
- Docs: CHANGELOG (Unreleased), USER-GUIDE, TROUBLESHOOTING, SECURITY (residual window), ARCHITECTURE, specs/README.

## Out of scope
- Closing the window between the last read and `rename()` (no portable API); jobs 035-B onwards.

## Acceptance
- Spec scenarios 1 to 5 and FR-001 to FR-007 as `node:test` cases, red at the base commit.
- The review probe `review-pull-matrix.cjs --assert` passes; `bash factory/checks.sh` passes.
