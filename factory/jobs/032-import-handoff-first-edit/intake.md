DECISION: ACCEPT
RISK: medium
SURFACES: code
RESCOPED: no

## Summary
- Build `specs/032-import-handoff-first-edit/spec.md` (review of 0.3.4, finding R11, job 036-C). The defaults of its open decisions apply.

## Differences from the spec
- The import also records the application's folder in the BSP (0.3.6): it is checked and taken over with the baseline, otherwise the next deployment would see a moved application.
- Spec 026 landed in another shape than the draft assumed: the fallback target is `targetOf()` in `src/status.ts`, used by both views. It applies only before any deployment from this workspace.
