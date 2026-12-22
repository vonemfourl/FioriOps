## Red run on 030
- `test/core.test.cjs` 6, `test/sap.test.cjs`, `test/filestore.test.cjs` and `test/flow.test.cjs` 3, `test/commands.test.cjs` 2, `test/flows.test.cjs` 1.

## Evidence
- Sizes in the tests are given, not allocated: no application of hundreds of MiB was deployed, neither to the mock nor to SAP.

## Gate and probes
- `bash factory/checks.sh`: passed. `review-capacity-and-protocol.cjs`: 036-B.1 and 036-B.2 PASS.

## Not run
- `npm run host` (needs a desktop VS Code), any real SAP system.
