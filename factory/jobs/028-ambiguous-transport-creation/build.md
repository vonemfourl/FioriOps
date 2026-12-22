## Red run on 027
- `test/cts.test.cjs` 6, `test/session.test.cjs` 1 (changed expectation), `test/live.test.cjs` 8. The cases for a refused and a cancelled creation passed already and stay as guards.

## Changed expectations
- A sign-in page answered to the creation is "not confirmed" instead of "not created": SAP's answer does not say either way.

## SAP changes
- One creation request per confirmed attempt, none repeated: counted in every live test (mocks).

## Gate and probes
- `bash factory/checks.sh`: passed. `review-cts-and-preload.cjs`: the three checks of 035-F PASS (the command-level one with the "New BSP application" answer added, because it predates that question).

## Not run
- `npm run host` (needs a desktop VS Code), any real SAP system. No unclear answer of a real system has been recorded.
