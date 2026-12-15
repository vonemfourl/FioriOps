DECISION: ACCEPT
RISK: medium
SURFACES: ui, filesystem
RESCOPED: no

## Summary
- Build `specs/009-pull-file-from-sap/spec.md` in full: pull one file listed under Conflicts or Kept on SAP into the project, and pull all conflicting files at once.
- The two points the spec leaves open are decided here (see Scope).
- Nothing on SAP changes; the risk is on the local disk, so the path checks carry the weight.

## Scope
All requirements FR-001 to FR-011. Decisions for the open points:
- Several files: every path is checked before anything is written. If one is rejected, nothing is written and the message names it. If a write fails after others succeeded, the action stops, the files already written stay, and the message says how many were pulled; the baseline is updated only for those.
- No baseline yet for the target: the file is still pulled; no baseline is invented. The refreshed preview shows the true state.
- Files are replaced as a whole (write a temporary file next to the target, then rename), not written in place.
- Pull is offered only when the preview was made from source files. With build files the local files are generated output, so the action is not offered there, and generated files (`Component-preload.js`) cannot be pulled in either mode.
- The rows acted on must be rows of the current preview (same rule as the compare commands of job 003), and the content written is the content read from SAP at the moment of the pull, compared against what the preview saw; if SAP changed since the preview, the confirmation or the result says so.

## Why
A developer with an existing project cannot take over one remote change today; the only choices are overwriting SAP or copying text by hand.
