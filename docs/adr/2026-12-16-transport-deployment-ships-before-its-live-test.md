# Transport deployment ships before its live test

Date: 2026-12-16. Status: accepted (owner decision).

## Context

Deployment to a transportable package (asking for or creating a transport request, `corrNr` on every write) was built in spec 002 and held back by a build-time constant, `TRANSPORT_DEPLOY` in `src/cts.ts`, until the live test of `docs/SAP-UAT-GUIDE.md` section D was recorded. Version 0.3.0 was published with the constant off. The owner needs deployment into a real package with a transport request and decided not to wait for the test.

## Decision

From 0.3.1 the constant is `true`. The mechanism stays: setting it to `false` refuses every change that needs a request, and the tests run that refusal with the gate closed by argument. There is still no setting.

## Consequences

- The first transport deployments on real systems are made by users. README, user guide, change log and listing description say that this path was tested against mocks and in Simulation only; `docs/TEST-RESULTS.md` records the missing evidence (constitution principle on live claims: nothing is claimed as verified).
- Nothing releases a request, nothing deletes on SAP; confirmation, real `If-Match` and readback are unchanged.
- The live test is still owed. If it fails, the constant goes back to `false` in the next release.

## Amendment, 2026-12-16 (0.3.3, spec 020)

The 0.3.2 rewrite of the listing dropped the "tested against mocks and in Simulation only" statements, and `test/package.test.cjs` then forbade them, against the first consequence above and constitution principle VI. An external review of 0.3.2 rated this critical. 0.3.3 restores the statements, labels the clips as Simulation, and the test now asserts them. The gate stays open: this decision stands. The review recommends closing it until the live test passes; that change is prepared as `specs/020-reliability-0.3.3/close-transport-gate.patch`. The owner decided on 2026-12-16 to keep the gate open; the patch stays ready for the case that the live test fails.

## Amendment, 2026-12-21

The owner reports transport deployments run end to end on an SAP development system (recorded in `docs/TEST-RESULTS.md`, "Real SAP systems", without system details). The live test this decision waited for is taken as done: the "experimental" note in the transport request question and in the deployment confirmation is replaced by the advice to check the request in SE09 or SE10, which stays because FioriOps never releases a request. The gate stays open; the prepared patch is no longer needed.
