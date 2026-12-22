DECISION: ACCEPT
RISK: medium
SURFACES: code
RESCOPED: no

## Summary
- Build `specs/030-skip-unchanged-preload/spec.md` (review of 0.3.4, finding R6, job 036-A). The defaults of its open decisions apply.

## Differences from the spec
- Spec 029 added SAP's files outside the project (`kept`) to the baseline. A run with nothing to upload records them too; otherwise a baseline of an earlier version would never gain them.
- The baseline also holds the application's folder in the BSP (0.3.6). It is kept.
- The spec's list of 16 changed traces is from an earlier version. The trace changes are judged by the kinds of change the spec allows.
