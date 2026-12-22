DECISION: ACCEPT
RISK: medium
SURFACES: code
RESCOPED: no

## Summary
- Build `specs/031-projected-capacity/spec.md` (review of 0.3.4, finding R7, job 036-B). The defaults of its open decisions apply.

## Differences from the spec
- Since 0.3.6 an application can be in `webapp/` or `WebContent/` inside the BSP. SAP's listing counts the files and folders beside it too, so the projection does (`beyond`).
- Start Fresh with Simulation also forgets the simulated sizes, a new workspace state key.
- The closed-gate patch no longer applies (see job 028), so it is not edited.
