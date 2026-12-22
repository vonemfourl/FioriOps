## Red run on 031
- `test/live.test.cjs` 5, `test/flows.test.cjs` 1. Two live cases passed already and guard against guessing: a bad import record, and a cancelled deployment.

## Probes
- `review-status-handoff.cjs`: 036-C.1, 036-C.2, 035-D.1 and 035-D.2 PASS.

## SAP changes
- None. The tests assert that the edit sends no request at all (mocks).

## Gate
- `bash factory/checks.sh`: passed.

## Not run
- `npm run host` (needs a desktop VS Code), any real SAP system, two real VS Code windows.
