DECISION: ACCEPT
RISK: high
SURFACES: ui
RESCOPED: no

## Summary
- Build the whole spec: a Cancel button on the deployment that stops between files, never during a write.
- The problem is real: the deployment progress has no cancel, so the only way out is closing the window, which can interrupt a write.
- Fully provable with the simulator and the mock SAP server.

## Scope
All user stories and requirements of `specs/004-safe-cancel/spec.md`: cancel only between files, the file in progress finishes and is read back, a separate "Cancelled" result in the journal and history, Retry resumes a cancelled run and uploads only what is left, building and reading from SAP before any write can be cancelled at once, no cancel during the final verification, and a message that says how many files were uploaded and that they are not undone. Not in scope: undoing uploaded files.

## Why
`deploy()` in the engine loops over the uploads with no stop condition, and the progress notification in the UI is not cancellable.
