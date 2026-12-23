# The generated preload, confirmed overwrites and mixed line ends

Date: 2026-12-16. Found in a live run on a development system and checked there again after the fix, in a local package: updating a mixed file, Incremental after pulling a teammate's change, and continuing a cancelled Full. Tested with SAP service mocks only: creating a mixed file, a teammate's change that arrived through Git, the interrupted-upload message, and a retry after a further change on SAP.

## Decision

- **Preload.** A `Component-preload.js` that changed on SAP is no conflict when it is the only one left and SAP holds another source that equals the project's and differs from the baseline. The plan lists it as replaced, and the confirmation asks "Overwrite 1 file that changed on SAP?". The same holds after the last conflicting source was pulled, for exactly the preload that preview saw. A preload that changed alone still blocks Incremental.
- **Continue a confirmed overwrite.** The history entry keeps, for each file the user confirmed to overwrite, the SHA-256 SAP had then (no content). A retry does not stop at such a file while SAP still holds exactly that version; it asks "Overwrite … that changed on SAP?" again. A file changed again since is a conflict and blocks the retry. (Amended by `2026-12-17-retry-consent-per-file.md`.)
- **Mixed line ends.** SAP refuses text whose lines end in both LF and CRLF. Such a file is sent with CRLF throughout, which is how SAP stores text anyway. The local file is not changed, and every other file is sent as it is.

This amends `2026-12-15-retry-without-a-baseline-compares-directly-with-sap.md` ("a retry with a baseline is unchanged") and, for the two cases above, "Explicit full is the only overwrite choice" in `docs/DECISION-LOG.md`. Retries without a baseline work as before.

## Why

- The preload is generated and cannot be pulled, so after a teammate's deployment only Full passed, even with all their sources in the project.
- Continue Deployment stopped at the conflict the user had just confirmed, so a cancelled Full run could only be started again.
- A mixed file failed in the middle of the upload and left the application partly updated.

## Rejected

- **Never treat the preload as a conflict.** A preload that changed alone can be the only sign of someone else's deployment.
- **Retry a Full run as Full.** It would overwrite changes made on SAP after the confirmation.
- **Refuse mixed files before the upload.** Safe, but it makes the user repair a difference that FioriOps ignores everywhere else.
