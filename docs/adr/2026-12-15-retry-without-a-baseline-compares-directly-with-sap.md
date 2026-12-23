# Retry without a baseline compares directly with SAP

## Decision

- **Retry Interrupted Deployment** (and **Continue Deployment** after a cancel) with no deployment baseline for the target plans in direct mode: the project files are compared with the files on SAP, and every file that differs is uploaded.
- This replaces the empty baseline that a retry of a Full run used to be given. It applies to cancelled and to interrupted runs.
- Files that differ are listed under Upload, not under Conflicts, and are overwritten after the confirmation, which says "Compared directly with the files on SAP (continuing the last deployment). Files that differ are overwritten." This includes a file someone else changed on SAP, and a file the unfinished run uploaded that was changed on SAP afterwards.
- A retry with a baseline is unchanged (amended for confirmed overwrites by `2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md`): a file that differs from both the baseline and the project is a conflict and blocks the retry. `docs/DECISION-LOG.md` ("Explicit full is the only overwrite choice for a detected conflict") keeps holding there. Without a baseline no conflict can be detected, for a retry as for a first Incremental deployment.
- A retry whose source (source files or build files) differs from the unfinished run always shows a preview first.

## Why

- With the empty baseline, every file not yet uploaded that existed on SAP with other content came back as a conflict, including the previous Component-preload.js, which is never uploaded before a cancel. Continuing a Full deployment to an existing BSP always ended in "N files changed on SAP … Nothing was uploaded", so the run could not be finished as spec 004 requires.
- The empty baseline could not tell a change by someone else from the user's own pending change, so it protected nothing it blocked.
- The protection is the same as for a first Incremental deployment from a workspace, which already compares directly. A change on SAP after the retry's own read is still caught: the inventory is compared again before the first write, and every write is conditional on the content that was read.

## Rejected

- **Keep the empty baseline.** Continue Deployment would not work for a Full run on an existing BSP without a baseline.
- **Store the remote index the unfinished run saw in the history entry and use it as the baseline.** It would detect changes made on SAP between the cancel and the retry, but it puts an index of every remote file into the workspace history. It can be added later if the direct comparison proves too permissive.

Amended by `2026-12-17-retry-consent-per-file.md`: files the user confirmed to overwrite are checked against that approval, also without a baseline.
