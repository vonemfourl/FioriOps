## Red run on 028
- `test/core.test.cjs` 7, `test/flow.test.cjs` 1, `test/live.test.cjs` 2. Two live cases passed already and guard against a rule that blocks too much: a file that is never bundled, and a module SAP already had.

## Owner's probe
- `review-cts-and-preload.cjs`: the six checks of 035-G PASS; those of 036-A belong to spec 030.

## SAP changes
- None on a blocked plan: the live tests assert that no PUT is sent (mocks).

## Gate
- `bash factory/checks.sh`: passed.

## Not run
- `npm run host` (needs a desktop VS Code), any real SAP system.
