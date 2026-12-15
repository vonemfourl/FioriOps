DECISION: ACCEPT
RISK: low
SURFACES: packaging, docs, ui
RESCOPED: yes

## Summary
- Build the mechanical part of `specs/001-marketplace-readiness/spec.md`: everything that needs no owner decision.
- Left to the owner, and not changed: the publisher ID, the licence, the `private` flag, the final display name and where to publish (FR-001, FR-002, FR-003, FR-015, and the name part of FR-007).
- Nothing is published by this job.

## Scope
- FR-004: a PNG listing icon (256x256) made from the existing SVG, set as `icon`; the SVG stays the activity bar icon.
- FR-005/FR-006: `repository`, `homepage` and `bugs` pointing at the GitHub repository this code lives in (`git remote get-url origin`, as a plain https URL). Whether that repository becomes public is the owner's decision; say so where the open decisions are listed.
- FR-007 (note only): the README states that the extension is not affiliated with or endorsed by SAP SE. The display name is not changed.
- FR-008/FR-009: README written for a new user (features, requirements, setup, where credentials are stored, known limits, current command names); description says what the extension does today. While the release gate of job 002 is on, both say that live deployment is limited to `$TMP`. No screenshots yet: spec 007 adds the media.
- FR-010: one category and the keywords sap, fiori, ui5, abap, bsp, deploy, adt.
- FR-011: a `vscode:prepublish` script that builds; no bundling.
- FR-012: the VSIX holds only compiled code, README, CHANGELOG, LICENSE, the icons and the user guides the README links to. Extend the `vsce ls` check idea in `factory/checks.sh` only through a note to the orchestrator in build.md (that file is protected).
- FR-013: remove the legacy "(Simulation)" commands for package, application and transport selection and transport creation from `package.json` and the code, and any message saying live transport creation is disabled. The Simulation deployment target itself stays.
- FR-014: correct the "Package guard" entry of 0.2.0 in CHANGELOG.md.
- A short `PUBLISHING.md` kept out of the VSIX: the steps and the open owner decisions (SC-006).

## Why
These items block or blemish a public listing and need no decision. The owner decisions stay open and are listed in the run summary.
