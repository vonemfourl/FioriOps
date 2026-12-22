# A restore is a new deployment of earlier content

Date: 2026-12-22. Status: accepted as the recommended default. The owner asked for all versions up to 1.0.0 to be built and will review each branch; merging this branch confirms the decision.

**Context.** With recovery snapshots FioriOps holds SAP's previous files of a run. Writing them back blindly would destroy a colleague's later work; deleting the files that run created would break constitution IV.

**Decision.** **Restore Previous Version** writes a run's previous versions as a new, confirmed deployment through the same loop: real `If-Match`, `corrNr`, readback, own history entry and own snapshot.

- Decided per file from SAP's content now. One file that is neither the version of that run nor the earlier one stops the whole restore; nothing is written.
- Files that the run created stay on SAP and are named for a decision in SE80. If the restored preload does not contain them, that is said too.
- The project is never written. The baseline moves to the restored versions, so the project's newer files are local changes again.
- An interrupted or cancelled run can be restored too, for the files it completed (Open Decision 2 (a)).
- A restore that stopped is finished only by Restore Previous Version, never by Continue Deployment, which would write the project's files.
- No text calls it a rollback.

**Consequences.** No transaction: a restore that stops half way leaves some files restored, and says which. Covered by tests against Simulation and the mock only.
