## Red run at `dfa45ba`
- `test/commands.test.cjs`: 11 failures, the 8 new cases and the 3 updated ones, for the reasons in the Test Plan. The row of another application failed with the generic error (the fixture scripts no answers), as the wizard ran.
- `test/live.test.cjs`: the pinned retry with a removed, edited, renamed or later completed connection or run (4 sub-tests), and the moved package.
- `test/flow.test.cjs` 2, `test/package.test.cjs` 1, `test/retry.test.cjs` (module missing).
- Guards green at base: a changed `fdm.config.json`, a released request.

## Not run
- `npm run host` (needs a desktop VS Code).
- Any real SAP system.

## After the change
- `bash factory/checks.sh` passes. `node factory/lengths.cjs 115` lists no function this job edits.
- Owner's probes: `035-B.1`, `035-B.2` and `035-B.3` PASS; `review-zero-rework-gate.cjs` 0 failures. The `035-C` checks belong to spec 025.
