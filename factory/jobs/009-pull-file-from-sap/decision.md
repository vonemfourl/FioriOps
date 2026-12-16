DECISION: APPROVE

## Summary
- The branch adds "Pull File from SAP" and "Pull All Conflicting Files from SAP": a headless engine `src/pull.ts`, a handler in `src/extension.ts`, 17 tests and the docs.
- Gate passed on 8d27db5 (137 pass, 0 fail, 1 skipped: the Windows junction test); code review is PASS with no findings.
- I re-ran `test/pull.test.cjs` (16 pass, 1 skipped) and the builder's Simulation harness ("SMOKE OK"), and read the whole source diff.
- Line endings, which intake does not name: files are written byte for byte as SAP returns them. Accepted, reasons under Why.
- Not executed anywhere: Windows (junctions), a live SAP system, a desktop editor, and "Pull All" with three conflicts through the handler. The docs say so and `TEST-RESULTS.md` is untouched.

## Why
Every acceptance criterion has evidence I could reproduce or read in the code. The change stays in intake's Scope, reads from SAP with GET only, adds no dependency and writes local files only below `webapp/` after a modal confirmation. No reviewer note describes a real problem.

Line endings: the spec marks this as open and intake's Scope does not list it by name. Its last bullet says the content written is the content read from SAP. The whole-application import already writes the bytes unchanged (`src/importer.ts:92`), `digest()` ignores LF/CRLF, so either choice meets SC-002, and USER-GUIDE states the effect (Git may show every line as changed in an LF project). It is the same behaviour the product already has for import, and it is documented, so I do not see a decision for a human here.

## Acceptance criteria
Story 1
1. Confirmation lists the exact path to be overwritten: met. `listing()` test; harness step 3.
2. Local file has the SAP content and is no longer a conflict: met, mocks and Simulation only. Test "after a pull the file is no conflict…", harness step 4. Not shown in the browser editor (the simulated SAP cannot be changed from outside).
3. Other local edits keep their content and state: met. Same test compares every other file before and after.
4. Cancel changes nothing: met. `confirm` throws before `write` and before any state update; harness step 3; ui-smoke step 3 for a Kept on SAP row.

Story 2
1. Confirmation lists the path to be created: met. ui-smoke step 3 in the browser editor.
2. File exists with the SAP content, folders created: met. Test "a file is overwritten or created"; ui-smoke step 4.

Story 3
1. One confirmation for all conflicts: met by code and test (`pullRows(…, true)`, one `collect`, one `confirm`). Three at once through the handler was not run.
2. All pulled, group empty: met for one remaining conflict in the harness (step 6, then "Up to date").

Requirements
- FR-001, FR-002: met. Menu scoping is tested in `test/package.test.cjs`, which was extended, not weakened.
- FR-003: met. Past 20 paths per group the dialog ends "and N more" and the full list is in the output channel before the dialog opens; a reasonable reading.
- FR-004: met. 37 unsafe names in the test, tree identical afterwards; the reviewer probed 44 more.
- FR-005: met on Linux with real symbolic links. The junction test has a real body and is skipped by platform only; it has never run.
- FR-006: met. Temporary file plus rename; failure injected through `io`.
- FR-007, FR-008, SC-004: met. `patched()` replaces only the written entries; no baseline is created when none exists, as intake decided.
- FR-009: met. The old plan is dropped before the new preview runs.
- FR-010, SC-005: met. Real `SapSession` against the loopback mock, every request is a GET.
- FR-011: met. `src/pull.ts` does not import `vscode`.

Reviewer notes, each weighed
- `%` and `#` pass `localSafe`: acceptable, not reachable because the filestore listing and `readFile` call `safe()` first.
- Bidi and zero-width characters in names: acceptable, the file still lands in `webapp/`; the later security audit covers this path.
- Windows 8.3 short names, `realpath` on Windows and macOS NFD: acceptable, fail-closed or inside `webapp/`, and Windows is stated as unverified.
- Names over 255 bytes give "Could not read…": acceptable, fail-closed.
- Residual race between the last check and the rename: acceptable, it needs write access to the project folder.
- Mode bits minus umask, hard links broken: acceptable and tested.
- Upload row invoked directly: acceptable, same file and same confirmation.
- Swallowed snapshot error: acceptable, only existing entries are patched and the next preview reports the error.
- No preload hint in the single-file success message: acceptable, USER-GUIDE explains it.
- Handler has no repo test: acceptable, its decisions are tested headless, the harness and the browser smoke exercised it, and `npm run host` cannot run here.
- CHANGELOG "so they have CRLF line endings": acceptable, a wording nit; README and USER-GUIDE already state that SAP stores text with CRLF, with the recorded probe as evidence.
- Stricter `localSafe` also for the import: acceptable, documented, and `test/importer.test.cjs` passes unchanged.
