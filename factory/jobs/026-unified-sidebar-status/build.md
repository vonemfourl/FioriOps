## Red run on 024
- `test/commands.test.cjs`: every new "status: …" case except the guard "dismissed at the confirmation", and the changed text of the 024 preview case.
- `test/live.test.cjs`: the save after a cancel, and the choices after a failed plan.
- `test/flow.test.cjs`, `test/package.test.cjs`, `test/retry.test.cjs` (settled), `test/status.test.cjs` (module missing).

## Found by the tests during the build
- A dismissed dialog throws `cancel` (`src/ui.ts`), not `Cancelled`; both mean "keep the previous target".

## Also
- `test/flows.test.cjs`: the upgrade sequence the owner ran live (deployed at the root of the BSP, app moved to `WebContent/`, deploy, a teammate's change pulled, deploy), on the mock.
- Trace `sim-cancel.json`: one tree description.

## Not run
- `npm run host` (needs a desktop VS Code), any real SAP system.
