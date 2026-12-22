## Red run on 026
- `test/core.test.cjs` 18 (the matrix, `approvals()`, the changed `confirmed()` case), `test/flow.test.cjs` 1, `test/commands.test.cjs` 6, `test/live.test.cjs` 4.

## Changed expectations
- "live: a cancelled Full that overwrites conflicts can be continued; a newer change on SAP blocks": the warning names the confirmed file. The intent is the same.

## Owner's probe
- `review-retry-pinning.cjs`: its `035-C` part calls `unchangedSince()`, which is gone, so it stops there (open decision OD-3 of the spec). Its seven cases are rows 1 to 7 of the "retry consent" matrix, plus nine more.

## Gate
- `bash factory/checks.sh`: passed.

## Not run
- `npm run host` (needs a desktop VS Code), any real SAP system.
