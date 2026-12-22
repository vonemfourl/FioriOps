## Built

- `OPERATIONS.md`, the capability matrix and the 1.0 measures in `TEST-RESULTS.md`, and `test/qualification.test.cjs`, which checks both against the source.
- `test/upgrade.test.cjs` with the state that 0.2.0, 0.3.3 and 0.3.4 really store.
- The host test also runs on VS Code 1.96.4, and on Windows and macOS.
- Recovery guide, password life cycle, storage and trust boundaries, recovery drills, release checklist.

## Differences from the spec

- The fixtures are recorded by running the old releases against the mock and Simulation, not built from their source by hand. They hold a `sap` part (the files SAP had) in place of secrets.
- Creating a transport request keeps the mock label: the owner's live report of 2026-12-21 does not name it.
- Three of the seven review probes stop in their own set-up on this version: they answer 0.3.4's questions, look for a group that is now called "Remote changes", or call a function that was replaced (`unchangedSince`). With only that set-up adapted, every rule of all seven passes. The probes stay outside the repository; the same rules are held by `test/pull.test.cjs`, `test/live.test.cjs`, `test/retry.test.cjs` and `test/core.test.cjs`.
- The transport gate patch of spec 020 is not refreshed: transport deployment has shipped.

## Reviews

- Two separate automated sessions reviewed `2ea8e28`: security (no high, 3 medium, 8 low) and use (4 high, 13 medium, 12 low). `docs/reviews/1.0-security.md` and `1.0-ux.md` hold each finding and what became of it. No high or medium finding is open. A third session scored the commit; its documentation errors are corrected.

## Not done, needs people or an SAP system

- The SAP administrator's review, live qualification, sessions with users, a review by a person, the owner's decision.
