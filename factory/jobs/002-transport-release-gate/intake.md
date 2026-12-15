DECISION: ACCEPT
RISK: high
SURFACES: security
RESCOPED: yes

## Summary
- Build the release gate only: live deployment to a transportable package is refused until the live transport test is recorded.
- `$TMP` deployment, Preview and baseline adoption keep working, including for transportable packages.
- The 11 live scenarios are left out: they need SAP approval and a system.

## Scope
User stories and requirements of `specs/002-transport-release-gate/spec.md` that concern the gate, its message, the controlled override for a test build, and the unit test. The README and the SAP UAT guide say that transportable deployment is switched off in this build and how the test build differs. Not in scope: running or recording the live scenarios, `TEST-RESULTS.md`, removing the gate.

## Why
`TEST-RESULTS.md` says transport creation, selection and recording were never exercised live, and both reviews of 0.2.0 rated that as blocking. The gate is small and makes later builds safe to share. It switches off something that works against mocks today, so the owner is told and can turn it back on by building with the override.
