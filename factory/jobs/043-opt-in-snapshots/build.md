## Red run

- New: `test/snapshots.test.cjs` (12), `test/snapshotflow.test.cjs` (8), 3 in live, 1 in preflight.
- Found by them: a History row's command lost its row, because the generic handler passes only rows with a project.

## Traces

- The recovery line's text only, and the repeat question's last line.

## SAP changes

- None by default. With snapshots on: one more read per overwritten file, after the confirmation.
