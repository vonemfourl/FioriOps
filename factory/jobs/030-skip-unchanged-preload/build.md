## Red run on 029
- `test/core.test.cjs` 6, `test/flow.test.cjs` and `test/dist.test.cjs` 3, `test/live.test.cjs` 4.

## Existing tests
- Expectations changed as the spec lists them: three planner tests, two `dist` tests, one live test.
- Eight tests edited only a comment and relied on the preload going up. Their edit now changes the code, or SAP starts without a preload; their assertions are unchanged.
- 16 traces changed, only in the ways the spec allows: the preload's lines and requests gone, counts and bytes lower, one empty log line gone. Every distinct changed line was read.

## Gate and probes
- `bash factory/checks.sh`: passed. `review-cts-and-preload.cjs`: all checks of 036-A PASS.

## Not run
- `npm run host` (needs a desktop VS Code), any real SAP system.
