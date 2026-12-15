DECISION: ACCEPT
RISK: medium
SURFACES: ui
RESCOPED: no

## Summary
- Build the whole spec: compare a local file with the copy on SAP in one click from Changes to Deploy.
- The problem is real: clicking a conflicting file only opens the local file, and a Full deployment overwrites SAP files the user never saw.
- Works in Simulation only as far as content exists: the simulator stores digests, not file content, so the diff is offered for live targets and the comparison logic is unit-tested.

## Scope
All user stories and requirements of `specs/003-sap-diff-viewer/spec.md`: read-only SAP side, line-ending differences not shown, out-of-date preview notice, one-sided files with an empty side, binary files not opened as text, "Review Conflicts" on the overwrite confirmation, SAP content kept in memory only and cleared when a connection is removed. In build-files mode (job 014) the local side is the staged build file, not a file under `webapp/`. Not in scope: any live SAP claim.

## Why
`src/extension.ts` attaches `vscode.open` to every file row, including rows under Conflicts. Reading a remote file already exists in the filestore client, so no new SAP request type is needed.
