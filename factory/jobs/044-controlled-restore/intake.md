DECISION: ACCEPT
RISK: high
SURFACES: code
RESCOPED: no

## Summary

- Build `specs/044-controlled-restore/spec.md`; Open Decision 2 (a): stopped runs can be restored per file. ADR `a-restore-is-a-new-deployment-of-earlier-content`.

## Differences from the spec

- The coherence rule blocks only through a changed or missing preload. A preload that SAP already holds in its earlier version is no reason to stop: every other file goes back to the same moment. The rule as written would have refused every restore of a run that stopped before its preload.
- `next.index` holds only the restored files, not all of SAP's: otherwise a colleague's change to another file would fail the final check. It is reported as in any deployment.
- Show Differences ends the question, because a modal dialog would cover the comparison; the notification offers the restore again. One file at a time.
- The baseline also takes the files that were already restored, so a restore done in two attempts ends in the right state; the stopped attempt is marked resolved.
- Without a connection of the same user, one to the same system and client is used.
